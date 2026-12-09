import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";

// Read and replace many texts at once: copy edits, translations, tables.

export function registerBulkTextTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);

  server.registerTool(
    "scan_texts",
    {
      title: "List text layers",
      description: "Visible text layers under a node (or the current page): id, path, text, font, size. Feed the ids to set_texts.",
      inputSchema: {
        node_id: z.string().min(1).optional().describe("Default: current page."),
        limit: z.number().int().min(1).max(2000).optional().default(500),
        max_chars: z.number().int().min(10).max(2000).optional().default(200).describe("Longer texts are cut in the result."),
      },
    },
    async ({ node_id, limit, max_chars }) => {
      try {
        return ok(
          await exec(`
            const root = ${node_id ? `await figma.getNodeByIdAsync(${J(node_id)})` : "figma.currentPage"};
            if (!root) throw new Error('Node not found: ' + ${J(node_id ?? "")});
            if (!('findAllWithCriteria' in root)) throw new Error(root.name + ' has no children to scan.');
            const all = root.findAllWithCriteria({ types: ['TEXT'] }).filter(t => t.visible);
            const path = (n) => { const p = []; let x = n.parent; while (x && x.id !== root.id && x.type !== 'PAGE') { p.unshift(x.name); x = x.parent; } return p.join('/'); };
            const out = all.slice(0, ${limit}).map(t => {
              const f = t.fontName === figma.mixed ? 'mixed' : t.fontName.family + ' ' + t.fontName.style;
              const s = t.fontSize === figma.mixed ? 'mixed' : t.fontSize;
              const text = t.characters.length > ${max_chars} ? t.characters.slice(0, ${max_chars}) + '…' : t.characters;
              return { id: t.id, path: path(t), name: t.name, text, font: f, size: s };
            });
            return { total: all.length, shown: out.length, texts: out };
          `, 60_000),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_texts",
    {
      title: "Replace many texts",
      description: "Set the text of up to 500 layers in one call; fonts are loaded for you. A failing layer is reported and the rest still change.",
      inputSchema: {
        items: z.array(z.object({ node_id: z.string().min(1), text: z.string() })).min(1).max(500),
      },
    },
    async ({ items }) => {
      try {
        return ok(
          await exec(`
            const items = ${J(items)};
            const nodes = [];
            const failed = [];
            for (const it of items) {
              // An unknown id makes Figma try to fetch it and time out: catch per layer.
              let n = null;
              try { n = await figma.getNodeByIdAsync(it.node_id); } catch (e) { n = null; }
              if (!n) { failed.push({ node_id: it.node_id, reason: 'not found' }); continue; }
              if (n.type !== 'TEXT') { failed.push({ node_id: it.node_id, reason: n.name + ' is a ' + n.type + ', not text' }); continue; }
              nodes.push([n, it.text]);
            }
            const fonts = new Map();
            for (const [n] of nodes) {
              const fs = n.characters.length ? n.getRangeAllFontNames(0, n.characters.length) : (n.fontName !== figma.mixed ? [n.fontName] : []);
              for (const f of fs) fonts.set(f.family + '|' + f.style, f);
            }
            for (const f of fonts.values()) {
              try { await figma.loadFontAsync(f); } catch (e) { /* reported per layer below */ }
            }
            let changed = 0;
            for (const [n, text] of nodes) {
              try { n.characters = text; changed++; }
              catch (e) { failed.push({ node_id: n.id, reason: String(e && e.message || e).slice(0, 120) }); }
            }
            return { changed, failed: failed.length ? failed : undefined };
          `, 120_000),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
