import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { PRELUDE, nodeIdArg, nodeIdsArg } from "./snippets.js";
import { GRID_BUILDER, gridSpec } from "./tools-styles.js";

// Layout grids, constraints, boolean operations, flatten and outline stroke.
// Grid auto layout lives in set_auto_layout (direction GRID).

const constraint = z.enum(["MIN", "MAX", "CENTER", "STRETCH", "SCALE"]);

export function registerLayoutTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);
  const run = async (body: string) => ok(await exec(`${PRELUDE}\n${body}`));

  server.registerTool(
    "set_layout_grids",
    {
      title: "Set layout grids on frames",
      description:
        "Replace a frame's layout grids (columns, rows, square grid), or apply a grid style by name with style. Empty grids clears.",
      inputSchema: {
        node_ids: nodeIdsArg,
        grids: z.array(gridSpec).optional().describe("[] clears."),
        style: z.string().optional().describe("Grid style id or exact name instead of grids."),
      },
    },
    async ({ node_ids, grids, style }) => {
      try {
        if ((grids === undefined) === (style === undefined)) throw new Error("Give exactly one of grids or style.");
        return await run(`
          ${GRID_BUILDER}
          let styleId = null;
          if (${J(style ?? null)}) {
            const all = await figma.getLocalGridStylesAsync();
            const s = all.find(x => x.id === ${J(style ?? "")} || x.name === ${J(style ?? "")});
            if (!s) throw new Error('Grid style not found: ' + ${J(style ?? "")} + '. Grid styles: ' + all.map(x => x.name).join(', '));
            styleId = s.id;
          }
          const grids = ${J(grids ?? [])}.map(__grid);
          const done = [], skipped = [];
          for (const n of await __nodes(${J(node_ids)})) {
            if (!('layoutGrids' in n)) { skipped.push({ id: n.id, type: n.type, reason: 'layout grids need a frame, component or instance' }); continue; }
            if (styleId) await n.setGridStyleIdAsync(styleId); else n.layoutGrids = grids;
            done.push(n.id);
          }
          return { nodes: done, grids: styleId ? 'style' : grids.length, skipped: skipped.length ? skipped : undefined };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_constraints",
    {
      title: "Set resizing constraints",
      description:
        "Horizontal/vertical constraints (MIN = left/top, MAX = right/bottom, CENTER, STRETCH, SCALE) for nodes in plain frames; nodes inside auto layout are skipped (use auto-layout sizing).",
      inputSchema: {
        node_ids: nodeIdsArg,
        horizontal: constraint.optional(),
        vertical: constraint.optional(),
      },
    },
    async ({ node_ids, horizontal, vertical }) => {
      try {
        if (!horizontal && !vertical) throw new Error("Give horizontal and/or vertical.");
        return await run(`
          const done = [], skipped = [];
          for (const n of await __nodes(${J(node_ids)})) {
            if (!('constraints' in n)) { skipped.push({ id: n.id, type: n.type, reason: 'no constraints on this node type' }); continue; }
            const p = n.parent;
            if (p && 'layoutMode' in p && p.layoutMode !== 'NONE' && n.layoutPositioning !== 'ABSOLUTE') {
              skipped.push({ id: n.id, name: n.name, reason: 'parent uses auto layout; constraints apply to absolutely positioned children only' });
              continue;
            }
            n.constraints = { horizontal: ${J(horizontal ?? null)} ?? n.constraints.horizontal, vertical: ${J(vertical ?? null)} ?? n.constraints.vertical };
            done.push({ id: n.id, constraints: n.constraints });
          }
          return { nodes: done, skipped: skipped.length ? skipped : undefined };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "boolean_operation",
    {
      title: "Boolean operation",
      description:
        "Combine nodes into one boolean node: UNION, SUBTRACT (first node is the base, the rest are cut out), INTERSECT, EXCLUDE.",
      inputSchema: {
        operation: z.enum(["UNION", "SUBTRACT", "INTERSECT", "EXCLUDE"]),
        node_ids: z.array(z.string().min(1)).min(2).describe("Two or more nodes with the same parent; order matters for SUBTRACT."),
        name: z.string().optional(),
      },
    },
    async ({ operation, node_ids, name }) => {
      try {
        return await run(`
          const nodes = await __nodes(${J(node_ids)});
          const parent = nodes[0].parent;
          if (nodes.some(n => n.parent !== parent)) throw new Error('All nodes need the same parent; move them first (move_node).');
          const fn = { UNION: 'union', SUBTRACT: 'subtract', INTERSECT: 'intersect', EXCLUDE: 'exclude' }[${J(operation)}];
          // Figma takes the bottom-most node as the base for subtract.
          const ordered = [...nodes].sort((a, b) => parent.children.indexOf(a) - parent.children.indexOf(b));
          if (${J(operation)} === 'SUBTRACT' && ordered[0] !== nodes[0]) parent.insertChild(parent.children.indexOf(ordered[0]), nodes[0]);
          const b = figma[fn](nodes, parent);
          ${name ? `b.name = ${J(name)};` : ""}
          return { id: b.id, name: b.name, type: b.type, operation: b.booleanOperation };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "flatten_nodes",
    {
      title: "Flatten into one vector",
      description: "Flatten one or more nodes (same parent) into a single vector; the originals are replaced.",
      inputSchema: {
        node_ids: nodeIdsArg,
        name: z.string().optional(),
      },
    },
    async ({ node_ids, name }) => {
      try {
        return await run(`
          const nodes = await __nodes(${J(node_ids)});
          const parent = nodes[0].parent;
          if (nodes.some(n => n.parent !== parent)) throw new Error('All nodes need the same parent.');
          const v = figma.flatten(nodes, parent);
          ${name ? `v.name = ${J(name)};` : ""}
          return { id: v.id, name: v.name, type: v.type };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "outline_stroke",
    {
      title: "Outline a stroke",
      description:
        "Turn a node's stroke into a filled vector (as Figma's Outline stroke). Returns the new node id; keep_original false removes the source.",
      inputSchema: {
        node_id: nodeIdArg,
        keep_original: z.boolean().optional().default(false),
      },
    },
    async ({ node_id, keep_original }) => {
      try {
        return await run(`
          const [n] = await __nodes([${J(node_id)}]);
          if (!('outlineStroke' in n)) throw new Error('Cannot outline the stroke of a ' + n.type + '.');
          const v = n.outlineStroke();
          if (!v) throw new Error(n.name + ' has no visible stroke to outline.');
          // Figma puts the outline on the page; move it next to the source,
          // keeping its place on the canvas.
          const parent = n.parent;
          if (parent && v.parent !== parent) {
            const ax = v.absoluteTransform[0][2], ay = v.absoluteTransform[1][2];
            parent.insertChild(parent.children.indexOf(n) + 1, v);
            const pt = 'absoluteTransform' in parent ? parent.absoluteTransform : [[1, 0, 0], [0, 1, 0]];
            v.x = ax - pt[0][2]; v.y = ay - pt[1][2];
          }
          if (!${J(keep_original)}) n.remove();
          return { id: v.id, name: v.name, type: v.type, original_removed: !${J(keep_original)} };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
