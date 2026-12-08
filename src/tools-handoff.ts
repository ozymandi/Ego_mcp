import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { PRELUDE, nodeIdArg, nodeIdsArg } from "./snippets.js";
import type { WorkspaceRegistry } from "./workspaces.js";

// Hand-off to developers: Dev Mode annotations, measurements, exports into a
// workspace folder, and the CSS Figma generates for a node.

const PINNABLE = [
  "width", "height", "maxWidth", "minWidth", "maxHeight", "minHeight", "fills", "strokes", "effects", "strokeWeight",
  "cornerRadius", "textStyleId", "textAlignHorizontal", "fontFamily", "fontStyle", "fontSize", "fontWeight",
  "lineHeight", "letterSpacing", "itemSpacing", "padding", "layoutMode", "alignItems", "opacity", "mainComponent",
] as const;

const annotationSchema = z.object({
  label: z.string().min(1).describe("Markdown text of the note."),
  category: z.string().optional().describe("Category label from list_annotation_categories."),
  properties: z.array(z.enum(PINNABLE)).optional().describe("Properties Dev Mode shows with the note."),
});

const side = z.enum(["TOP", "BOTTOM", "LEFT", "RIGHT"]);

const MAX_EXPORT_BYTES = 50 * 1024 * 1024;

/** File-name-safe version of a node name. */
export function safeName(name: string): string {
  const s = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "");
  return s.slice(0, 120) || "node";
}

export function registerHandoffTools(server: McpServer, bridge: PluginBridge, workspaces: WorkspaceRegistry): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);
  const run = async (body: string, timeoutMs?: number) => ok(await exec(`${PRELUDE}\n${body}`, timeoutMs));

  server.registerTool(
    "list_annotation_categories",
    {
      title: "List annotation categories",
      description: "Dev Mode annotation categories of the file (label, colour, id) for set_annotations.",
      inputSchema: {},
    },
    async () => {
      try {
        return await run(`
          const cats = await figma.annotations.getAnnotationCategoriesAsync();
          return { categories: cats.map(c => ({ id: c.id, label: c.label, color: c.color })) };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_annotations",
    {
      title: "Set Dev Mode annotations",
      description:
        "Add notes for developers to a node (mode add), replace its notes (replace) or remove them (clear). A note has a markdown label, an optional category and pinned properties.",
      inputSchema: {
        node_id: nodeIdArg,
        mode: z.enum(["add", "replace", "clear"]).optional().default("add"),
        annotations: z.array(annotationSchema).optional().describe("Required unless mode is clear."),
      },
    },
    async ({ node_id, mode, annotations }) => {
      try {
        if (mode !== "clear" && !annotations?.length) throw new Error("Give annotations, or use mode clear.");
        return await run(`
          __designOnly('Annotations');
          const [n] = await __nodes([${J(node_id)}]);
          if (!('annotations' in n)) throw new Error('A ' + n.type + ' cannot carry annotations.');
          const mode = ${J(mode)};
          const cats = await figma.annotations.getAnnotationCategoriesAsync();
          const list = [];
          for (const a of ${J(annotations ?? [])}) {
            const out = { labelMarkdown: a.label };
            if (a.category) {
              const c = cats.find(x => x.label.toLowerCase() === String(a.category).toLowerCase() || x.id === a.category);
              if (!c) throw new Error('Annotation category not found: ' + a.category + '. Categories: ' + cats.map(x => x.label).join(', '));
              out.categoryId = c.id;
            }
            if (a.properties && a.properties.length) out.properties = a.properties.map(t => ({ type: t }));
            list.push(out);
          }
          const before = n.annotations.length;
          n.annotations = mode === 'clear' ? [] : mode === 'replace' ? list : [...n.annotations, ...list];
          return { node: n.name, before, after: n.annotations.length };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "add_measurement",
    {
      title: "Add a measurement",
      description:
        "Dev Mode measurement on the current page between a side of one node and a side of another (e.g. RIGHT of card A to LEFT of card B), with an optional label.",
      inputSchema: {
        from_id: nodeIdArg,
        from_side: side,
        to_id: nodeIdArg,
        to_side: side,
        label: z.string().optional().describe("Free text shown instead of the measured value."),
        offset: z.number().optional().describe("Distance of the measurement line from the nodes in px."),
      },
    },
    async ({ from_id, from_side, to_id, to_side, label, offset }) => {
      try {
        return await run(`
          __designOnly('Measurements');
          const [a, b] = await __nodes([${J(from_id)}, ${J(to_id)}]);
          const opts = {};
          if (${J(offset ?? null)} !== null) opts.offset = { type: 'OUTER', fixed: ${J(offset ?? 0)} };
          if (${J(label ?? null)} !== null) opts.freeText = ${J(label ?? "")};
          const m = figma.currentPage.addMeasurement({ node: a, side: ${J(from_side)} }, { node: b, side: ${J(to_side)} }, opts);
          return { id: m.id, from: a.name, to: b.name };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "clear_measurements",
    {
      title: "Clear measurements",
      description: "Remove Dev Mode measurements on the current page, or only those touching the given nodes.",
      inputSchema: {
        node_ids: z.array(z.string().min(1)).optional(),
      },
    },
    async ({ node_ids }) => {
      try {
        return await run(`
          const ids = ${J(node_ids ?? null)};
          let removed = 0;
          for (const m of figma.currentPage.getMeasurements()) {
            if (ids && !ids.includes(m.start.node.id) && !ids.includes(m.end.node.id)) continue;
            figma.currentPage.deleteMeasurement(m.id);
            removed++;
          }
          return { removed };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "export_nodes",
    {
      title: "Export nodes to files",
      description:
        "Export nodes as PNG/JPG (at scales), SVG or PDF into a registered workspace folder; files are named after the nodes (@2x for scale 2). Existing files are skipped unless overwrite.",
      inputSchema: {
        node_ids: nodeIdsArg,
        format: z.enum(["PNG", "JPG", "SVG", "PDF"]),
        scales: z.array(z.number().min(0.1).max(4)).optional().describe("PNG/JPG only (default [1])."),
        workspace: z.string().min(1).describe("Registered workspace name (list_workspaces)."),
        folder: z.string().optional().default("").describe("Folder inside the workspace, created if missing."),
        overwrite: z.boolean().optional().default(false),
      },
    },
    async ({ node_ids, format, scales, workspace, folder, overwrite }) => {
      try {
        const raster = format === "PNG" || format === "JPG";
        if (scales && !raster) throw new Error("scales apply to PNG and JPG only.");
        const scaleList = raster ? (scales?.length ? scales : [1]) : [1];
        const dir = workspaces.resolveInside(workspace, folder || ".");
        const data = (await exec(
          `${PRELUDE}
          const out = [];
          let total = 0;
          for (const n of await __nodes(${J(node_ids)})) {
            if (!('exportAsync' in n)) { out.push({ id: n.id, name: n.name, error: 'cannot export a ' + n.type }); continue; }
            for (const s of ${J(scaleList)}) {
              const settings = ${raster} ? { format: ${J(format)}, constraint: { type: 'SCALE', value: s } } : { format: ${J(format)} };
              const bytes = await n.exportAsync(settings);
              total += bytes.length;
              if (total > ${MAX_EXPORT_BYTES}) throw new Error('Export larger than 50 MB in one call; export fewer nodes or scales at a time.');
              out.push({ id: n.id, name: n.name, scale: s, base64: figma.base64Encode(bytes) });
            }
          }
          return out;`,
          180_000,
        )) as { id: string; name: string; scale?: number; base64?: string; error?: string }[];
        mkdirSync(dir, { recursive: true });
        const ext = format.toLowerCase();
        const written: { node: string; file: string; bytes: number }[] = [];
        const skipped: { node: string; reason: string }[] = [];
        const used = new Set<string>();
        for (const item of data) {
          if (item.error || !item.base64) {
            skipped.push({ node: item.name, reason: item.error ?? "no data" });
            continue;
          }
          let base = safeName(item.name);
          if (raster && item.scale !== undefined && item.scale !== 1) base += `@${item.scale}x`;
          let file = `${base}.${ext}`;
          for (let i = 2; used.has(file.toLowerCase()); i++) file = `${base} ${i}.${ext}`;
          used.add(file.toLowerCase());
          const full = path.join(dir, file);
          if (existsSync(full) && !overwrite) {
            skipped.push({ node: item.name, reason: `${file} exists (overwrite: true to replace)` });
            continue;
          }
          const buf = Buffer.from(item.base64, "base64");
          writeFileSync(full, buf);
          written.push({ node: item.name, file: path.posix.join(folder || "", file), bytes: buf.length });
        }
        return ok({ workspace, written, skipped: skipped.length ? skipped : undefined });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "get_css",
    {
      title: "CSS of a node",
      description: "The CSS properties Figma generates for a node (as in Dev Mode).",
      inputSchema: { node_id: nodeIdArg },
    },
    async ({ node_id }) => {
      try {
        return await run(`
          const [n] = await __nodes([${J(node_id)}]);
          if (!('getCSSAsync' in n)) throw new Error('No CSS for a ' + n.type + '.');
          return { node: n.name, css: await n.getCSSAsync() };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
