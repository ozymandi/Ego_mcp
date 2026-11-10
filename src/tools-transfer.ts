import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";

// Cross-file transfer. The Plugin API cannot copy nodes between files, but
// the bridge can talk to two files at once: export SVG in the source file
// (e.g. a FigJam board) and rebuild it with createNodeFromSvg in the target
// (e.g. the design file).

interface Exported {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  svg: string;
}

export function registerTransferTools(server: McpServer, bridge: PluginBridge): void {
  server.registerTool(
    "transfer_nodes",
    {
      title: "Copy nodes from one open file to another (via SVG)",
      description:
        "Copy nodes from one connected file to another, e.g. a FigJam diagram into the design file: exports SVG in from_file and rebuilds it with createNodeFromSvg in to_file. text 'outline' keeps the exact look with text as vectors; 'editable' keeps text as TEXT nodes, and text_style then restyles all of them (e.g. 'Report/Caption'). The result is a vector frame per node, not live FigJam objects.",
      inputSchema: {
        from_file: z.string().min(1).describe("Source file: a `target` from list_files (e.g. 'lenekob [figjam]'), a unique file name, or 'figjam'."),
        node_ids: z.array(z.string().min(1)).min(1).max(50).describe("Node ids in the source file."),
        to_file: z.string().min(1).describe("Target file: a `target` from list_files (e.g. 'lenekob [figma]'), a unique file name, or 'figma'."),
        parent_id: z.string().optional().describe("Frame in the target file; default: its current page."),
        x: z.number().optional().describe("Top-left of the copied group in the target; default 0,0 of the parent."),
        y: z.number().optional(),
        text: z.enum(["outline", "editable"]).optional().default("editable"),
        text_style: z
          .string()
          .optional()
          .describe("editable only: local text style (name or id) in the target file applied to every copied TEXT."),
        scale: z.number().positive().max(10).optional().describe("Resize factor applied after import. Default 1."),
      },
    },
    async ({ from_file, node_ids, to_file, parent_id, x, y, text, text_style, scale }) => {
      try {
        const outline = text === "outline";
        if (outline && text_style) throw new Error("text_style needs text: 'editable'.");

        const exported = (await bridge.send(
          "exec",
          {
            code: `
              const out = [], missing = [];
              const decode = (bytes) => {
                let s = '';
                for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
                try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
              };
              for (const id of ${J(node_ids)}) {
                const n = await figma.getNodeByIdAsync(id);
                if (!n || !('exportAsync' in n)) { missing.push(id); continue; }
                const opts = { svgOutlineText: ${J(outline)}, svgIdAttribute: false, svgSimplifyStroke: true };
                let svg;
                try { svg = await n.exportAsync(Object.assign({ format: 'SVG_STRING' }, opts)); }
                catch (e) { svg = decode(await n.exportAsync(Object.assign({ format: 'SVG' }, opts))); }
                const b = n.absoluteRenderBounds || n.absoluteBoundingBox || { x: 0, y: 0 };
                out.push({ id: n.id, name: n.name, type: n.type, x: b.x, y: b.y, svg });
              }
              if (missing.length) throw new Error('Not found or not exportable in the source file: ' + missing.join(', '));
              return { editor: figma.editorType, file: figma.root.name, nodes: out };
            `,
          },
          120_000,
          from_file,
        )) as { editor: string; file: string; nodes: Exported[] };

        const items = exported.nodes.map((n) => ({ name: n.name, type: n.type, x: n.x, y: n.y, svg: n.svg }));
        const svgBytes = items.reduce((a, n) => a + n.svg.length, 0);

        const placed = (await bridge.send(
          "exec",
          {
            code: `
              const items = ${J(items)};
              const parentId = ${J(parent_id ?? null)};
              let parent = figma.currentPage;
              if (parentId) {
                parent = await figma.getNodeByIdAsync(parentId);
                if (!parent || !('appendChild' in parent)) throw new Error('Parent not found or cannot hold children: ' + parentId);
              }
              const k = ${scale ?? 1};
              const minX = Math.min(...items.map(i => i.x)), minY = Math.min(...items.map(i => i.y));
              const ox = ${J(x ?? 0)}, oy = ${J(y ?? 0)};
              const created = [], texts = [];
              try {
                for (const it of items) {
                  const f = figma.createNodeFromSvg(it.svg);
                  f.name = it.name;
                  parent.appendChild(f);
                  if (k !== 1) f.rescale(k);
                  f.x = ox + (it.x - minX) * k;
                  f.y = oy + (it.y - minY) * k;
                  created.push(f);
                  texts.push(...f.findAllWithCriteria({ types: ['TEXT'] }));
                }
                const styleRef = ${J(text_style ?? null)};
                let styled = 0;
                if (styleRef) {
                  const styles = await figma.getLocalTextStylesAsync();
                  const st = styles.find(s => s.id === styleRef || s.name === styleRef);
                  if (!st) throw new Error('Text style not found in the target file: ' + styleRef + '. Local text styles: ' + styles.map(s => s.name).join(', '));
                  await figma.loadFontAsync(st.fontName);
                  for (const t of texts) {
                    const len = t.characters.length;
                    const fonts = len ? t.getRangeAllFontNames(0, len) : [];
                    for (const fn of fonts) { try { await figma.loadFontAsync(fn); } catch (e) {} }
                    await t.setTextStyleIdAsync(st.id);
                    styled++;
                  }
                }
                const fonts = {};
                for (const t of texts) {
                  const len = t.characters.length;
                  for (const fn of (len ? t.getRangeAllFontNames(0, len) : [])) fonts[fn.family + ' ' + fn.style] = true;
                }
                return {
                  file: figma.root.name,
                  created: created.map(n => ({ id: n.id, name: n.name, width: Math.round(n.width), height: Math.round(n.height) })),
                  text_nodes: texts.length,
                  text_styled: styled || undefined,
                  fonts: Object.keys(fonts),
                };
              } catch (e) {
                for (const n of created) { try { n.remove(); } catch (_) {} }
                throw e;
              }
            `,
          },
          120_000,
          to_file,
        )) as Record<string, unknown>;

        return ok({
          from: { file: exported.file, editor: exported.editor, nodes: exported.nodes.map((n) => n.id) },
          to: placed,
          text,
          svg_chars: svgBytes,
        });
      } catch (err) {
        return fail(err);
      }
    },
  );
}
