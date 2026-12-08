import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { DEFAULT_MAX_BYTES, imageSource, loadImages, type LoadedImage } from "./images.js";
import { nodeIdArg } from "./snippets.js";
import type { WorkspaceRegistry } from "./workspaces.js";

// Images into frames: each image becomes its own layer (a rectangle with an
// image fill named after the source), stacked, filling the frame or in a grid.
// Google Flow images come from the `flow` workspace (the google-flow skill
// downloads generated images into <Flow repo>/projects/<name>/...).

const scaleMode = z.enum(["FILL", "FIT", "CROP", "TILE"]);
export const FLOW_WORKSPACE = "flow";
const FLOW_SKIP = new Set(["edit", "node_modules", ".git", "flow_export"]);
const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;

export function registerImageTools(server: McpServer, bridge: PluginBridge, workspaces: WorkspaceRegistry): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);

  // Creates one image in the plugin and returns its hash and natural size.
  const createImage = async (img: LoadedImage) =>
    (await exec(
      `const image = figma.createImage(figma.base64Decode(${J(img.bytes.toString("base64"))}));
       const size = await image.getSizeAsync();
       return { hash: image.hash, width: size.width, height: size.height };`,
      120_000,
    )) as { hash: string; width: number; height: number };

  server.registerTool(
    "place_images",
    {
      title: "Place images into a frame as layers",
      description:
        "Put images (URLs, workspace files, or a workspace folder + pattern; e.g. Google Flow output from the flow workspace) into a frame, one layer per image named after the source. layout: stack (same spot, first at the bottom), fill (frame size), grid (columns + gap).",
      inputSchema: {
        sources: z.array(imageSource).min(1).max(60),
        frame_id: nodeIdArg.optional().describe("Target frame; omitted = current page."),
        layout: z.enum(["stack", "fill", "grid"]).optional().default("stack"),
        x: z.number().optional().default(0).describe("stack/grid origin inside the frame."),
        y: z.number().optional().default(0),
        width: z.number().positive().optional().describe("stack: layer width (height keeps the aspect ratio); grid: cell width (default: frame width / columns, or 300)."),
        columns: z.number().int().min(1).optional().default(3).describe("grid only."),
        gap: z.number().min(0).optional().default(16).describe("grid only."),
        scale_mode: scaleMode.optional().default("FILL"),
        max_bytes: z.number().int().positive().max(50_000_000).optional().default(DEFAULT_MAX_BYTES),
      },
    },
    async ({ sources, frame_id, layout, x, y, width, columns, gap, scale_mode, max_bytes }) => {
      try {
        const frame = (await exec(
          frame_id
            ? `const f = await figma.getNodeByIdAsync(${J(frame_id)});
               if (!f) throw new Error('Frame not found: ' + ${J(frame_id)});
               if (!('appendChild' in f)) throw new Error(f.name + ' (' + f.type + ') cannot hold layers; give a frame.');
               return { id: f.id, name: f.name, width: 'width' in f ? f.width : null, height: 'height' in f ? f.height : null };`
            : `return { id: null, name: figma.currentPage.name, width: null, height: null };`,
        )) as { id: string | null; name: string; width: number | null; height: number | null };
        if (layout === "fill" && (frame.width === null || frame.height === null)) {
          throw new Error("layout fill needs frame_id of a frame with a size.");
        }
        const { images, errors } = await loadImages(sources, workspaces, max_bytes);
        const cellW = width ?? (frame.width ? (frame.width - x - gap * (columns - 1)) / columns : 300);
        const placed: { id: string; name: string; source_size: string }[] = [];
        let rowTop = y;
        let rowH = 0;
        for (let i = 0; i < images.length; i++) {
          const img = images[i]!;
          try {
            const im = await createImage(img);
            let w: number, h: number, px: number, py: number;
            if (layout === "fill") {
              [w, h, px, py] = [frame.width!, frame.height!, 0, 0];
            } else if (layout === "grid") {
              const col = i % columns;
              if (col === 0 && i > 0) {
                rowTop += rowH + gap;
                rowH = 0;
              }
              w = cellW;
              h = (cellW * im.height) / im.width;
              rowH = Math.max(rowH, h);
              px = x + col * (cellW + gap);
              py = rowTop;
            } else {
              w = width ?? im.width;
              h = width ? (width * im.height) / im.width : im.height;
              px = x;
              py = y;
            }
            const res = (await exec(`
              const r = figma.createRectangle();
              r.name = ${J(img.name)};
              r.resize(${Math.max(1, w)}, ${Math.max(1, h)});
              r.x = ${px}; r.y = ${py};
              r.fills = [{ type: 'IMAGE', imageHash: ${J(im.hash)}, scaleMode: ${J(scale_mode)} }];
              ${frame.id ? `const f = await figma.getNodeByIdAsync(${J(frame.id)}); f.appendChild(r);` : "figma.currentPage.appendChild(r);"}
              return { id: r.id, name: r.name };
            `)) as { id: string; name: string };
            placed.push({ ...res, source_size: `${im.width}x${im.height}` });
          } catch (err) {
            errors.push({ source: img.name, error: (err as Error).message });
          }
        }
        return ok({ frame: frame.name, layout, placed, errors: errors.length ? errors : undefined });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_image_fill",
    {
      title: "Set an image as a node's fill",
      description: "Fill an existing node (e.g. a placeholder rectangle or frame) with one image from a URL or workspace file.",
      inputSchema: {
        node_id: nodeIdArg,
        source: imageSource,
        scale_mode: scaleMode.optional().default("FILL"),
        mode: z.enum(["replace", "add"]).optional().default("replace").describe("add puts the image on top of the existing fills."),
        max_bytes: z.number().int().positive().max(50_000_000).optional().default(DEFAULT_MAX_BYTES),
      },
    },
    async ({ node_id, source, scale_mode, mode, max_bytes }) => {
      try {
        if (source.folder !== undefined) throw new Error("set_image_fill takes one image: url or workspace + path.");
        const { images, errors } = await loadImages([source], workspaces, max_bytes);
        if (!images.length) throw new Error(`${errors[0]?.source}: ${errors[0]?.error}`);
        const im = await createImage(images[0]!);
        return ok(
          await exec(`
            const n = await figma.getNodeByIdAsync(${J(node_id)});
            if (!n) throw new Error('Node not found: ' + ${J(node_id)});
            if (!('fills' in n)) throw new Error('A ' + n.type + ' has no fills.');
            const paint = { type: 'IMAGE', imageHash: ${J(im.hash)}, scaleMode: ${J(scale_mode)} };
            n.fills = ${J(mode)} === 'add' && Array.isArray(n.fills) ? [...n.fills, paint] : [paint];
            return { id: n.id, name: n.name, image: ${J(images[0]!.name)}, source_size: ${J(`${im.width}x${im.height}`)} };
          `),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "list_flow_images",
    {
      title: "List images of a Google Flow project",
      description:
        "Images the google-flow skill downloaded for a Flow project (frames, bible, icons, ...), newest first, as flow-workspace paths for place_images. Without project: the project names.",
      inputSchema: {
        project: z.string().optional(),
        limit: z.number().int().min(1).max(500).optional().default(60),
      },
    },
    async ({ project, limit }) => {
      try {
        let root: string;
        try {
          root = workspaces.resolveInside(FLOW_WORKSPACE, ".");
        } catch {
          throw new Error(
            "No flow workspace is registered. Run gemma-figma-mcp setup (it registers the Google Flow projects folder when it exists), or register_workspace name flow.",
          );
        }
        if (!project) {
          const names = readdirSync(root).filter((n) => statSync(path.join(root, n)).isDirectory());
          return ok({ projects: names });
        }
        const base = workspaces.resolveInside(FLOW_WORKSPACE, project);
        const found: { path: string; bytes: number; modified: string; t: number }[] = [];
        const walk = (dir: string, depth: number) => {
          if (depth > 4) return;
          for (const n of readdirSync(dir)) {
            const full = path.join(dir, n);
            const st = statSync(full);
            if (st.isDirectory()) {
              if (!FLOW_SKIP.has(n)) walk(full, depth + 1);
            } else if (IMAGE_EXT.test(n)) {
              found.push({
                path: path.relative(root, full).split(path.sep).join("/"),
                bytes: st.size,
                modified: st.mtime.toISOString().slice(0, 16).replace("T", " "),
                t: st.mtimeMs,
              });
            }
          }
        };
        walk(base, 0);
        found.sort((a, b) => b.t - a.t);
        return ok({
          workspace: FLOW_WORKSPACE,
          project,
          count: found.length,
          images: found.slice(0, limit).map(({ t: _t, ...rest }) => rest),
        });
      } catch (err) {
        return fail(err);
      }
    },
  );
}
