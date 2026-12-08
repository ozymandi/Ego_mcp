import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import {
  J,
  appendToParent,
  parseColor,
  resolveNode,
  solidFillExpr,
  summaryReturn,
} from "./canvas-helpers.js";

import { ok, fail } from "./result.js";

const colorArg = z
  .string()
  .describe("Hex, e.g. #0d99ff or #0d99ffcc (alpha).");

const parentArg = z
  .string()
  .min(1)
  .optional()
  .describe("Parent node id; default: current page.");

const nodeIdArg = z.string().min(1).describe("Node id, e.g. 12:345.");

const direction = z.enum(["HORIZONTAL", "VERTICAL", "GRID", "NONE"]);

export function registerCanvasTools(
  server: McpServer,
  bridge: PluginBridge,
): void {
  const exec = async (code: string, timeoutMs?: number): Promise<unknown> =>
    bridge.send("exec", { code }, timeoutMs);

  // ---- Create -------------------------------------------------------------

  server.registerTool(
    "create_frame",
    {
      title: "Create a frame",
      description:
      "Empty frame at x,y with width/height.",
      inputSchema: {
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
        name: z.string().optional(),
        parent_id: parentArg,
      },
    },
    async ({ x, y, width, height, name, parent_id }) => {
      try {
        const code = `
          const f = figma.createFrame();
          f.x = ${x}; f.y = ${y};
          f.resize(${width}, ${height});
          f.name = ${J(name ?? "Frame")};
          ${appendToParent("f", parent_id)}
          ${summaryReturn("f")}
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_rectangle",
    {
      title: "Create a rectangle",
      description:
      "Rectangle with optional solid fill.",
      inputSchema: {
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
        fill: colorArg.optional(),
        name: z.string().optional(),
        parent_id: parentArg,
      },
    },
    async ({ x, y, width, height, fill, name, parent_id }) => {
      try {
        const fillCode = fill
          ? `r.fills = ${solidFillExpr(parseColor(fill))};`
          : "";
        const code = `
          const r = figma.createRectangle();
          r.x = ${x}; r.y = ${y};
          r.resize(${width}, ${height});
          r.name = ${J(name ?? "Rectangle")};
          ${fillCode}
          ${appendToParent("r", parent_id)}
          ${summaryReturn("r")}
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_ellipse",
    {
      title: "Create an ellipse",
      description:
      "Ellipse/circle with optional solid fill.",
      inputSchema: {
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
        fill: colorArg.optional(),
        name: z.string().optional(),
        parent_id: parentArg,
      },
    },
    async ({ x, y, width, height, fill, name, parent_id }) => {
      try {
        const fillCode = fill
          ? `e.fills = ${solidFillExpr(parseColor(fill))};`
          : "";
        const code = `
          const e = figma.createEllipse();
          e.x = ${x}; e.y = ${y};
          e.resize(${width}, ${height});
          e.name = ${J(name ?? "Ellipse")};
          ${fillCode}
          ${appendToParent("e", parent_id)}
          ${summaryReturn("e")}
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_text",
    {
      title: "Create a text node",
      description:
      "Text node. With text_style (name like 'Report/Body' or style id) the style sets font, size and spacing. Otherwise loads font_family/font_style (default Inter Regular); a font that is not installed is an error listing the styles that are, never a silent fallback.",
      inputSchema: {
        x: z.number(),
        y: z.number(),
        content: z.string().min(1),
        font_size: z.number().positive().optional(),
        font_family: z.string().optional(),
        font_style: z
          .string()
          .optional()
          .describe("Regular | Bold | Medium | ... Default Regular."),
        text_style: z
          .string()
          .optional()
          .describe("Local text style name or id; overrides font_family/font_style/font_size."),
        color: colorArg.optional(),
        name: z.string().optional(),
        parent_id: parentArg,
      },
    },
    async ({
      x,
      y,
      content,
      font_size,
      font_family,
      font_style,
      text_style,
      color,
      name,
      parent_id,
    }) => {
      try {
        const family = font_family ?? "Inter";
        const style = font_style ?? "Regular";
        const colorCode = color
          ? `t.fills = ${solidFillExpr(parseColor(color))};`
          : "";
        const sizeCode =
          font_size !== undefined ? `t.fontSize = ${font_size};` : "";
        const code = `
          const styleRef = ${J(text_style ?? null)};
          let style = null;
          if (styleRef) {
            if (figma.editorType !== 'figma') throw new Error('text_style needs a Figma design file; the selected file is ' + figma.editorType + '. Use font_family/font_style here, or select_file the design file.');
            const styles = await figma.getLocalTextStylesAsync();
            style = styles.find(s => s.id === styleRef || s.name === styleRef);
            if (!style) throw new Error('Text style not found: ' + styleRef + '. Local text styles: ' + styles.map(s => s.name).join(', '));
          }
          const font = style ? style.fontName : { family: ${J(family)}, style: ${J(style)} };
          try { await figma.loadFontAsync(font); }
          catch (e) {
            const all = await figma.listAvailableFontsAsync();
            const same = all.filter(f => f.fontName.family === font.family).map(f => f.fontName.style);
            throw new Error('Font not available: ' + font.family + ' ' + font.style + '. ' +
              (same.length ? 'Installed styles of ' + font.family + ': ' + same.join(', ') : 'Family ' + font.family + ' is not installed; see list_fonts.'));
          }
          const t = figma.createText();
          t.fontName = font;
          t.x = ${x}; t.y = ${y};
          t.characters = ${J(content)};
          t.name = ${J(name ?? content.slice(0, 40))};
          if (style) { await t.setTextStyleIdAsync(style.id); }
          else { ${sizeCode} }
          ${colorCode}
          ${appendToParent("t", parent_id)}
          return { id: t.id, name: t.name, type: t.type, font: t.fontName, size: t.fontSize, text_style: style ? style.name : undefined };
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_line",
    {
      title: "Create a line",
      description:
      "Line from (x1,y1) to (x2,y2).",
      inputSchema: {
        x1: z.number(),
        y1: z.number(),
        x2: z.number(),
        y2: z.number(),
        stroke: colorArg.optional(),
        stroke_weight: z.number().positive().optional(),
        name: z.string().optional(),
        parent_id: parentArg,
      },
    },
    async ({ x1, y1, x2, y2, stroke, stroke_weight, name, parent_id }) => {
      try {
        const dx = x2 - x1;
        const dy = y2 - y1;
        const length = Math.hypot(dx, dy);
        // Figma rotation: degrees, positive is counter-clockwise.
        // Y axis points down, so we negate the math angle.
        const angle = -((Math.atan2(dy, dx) * 180) / Math.PI);
        const strokeCode = stroke
          ? `l.strokes = ${solidFillExpr(parseColor(stroke))};`
          : "";
        const weightCode =
          stroke_weight !== undefined
            ? `l.strokeWeight = ${stroke_weight};`
            : "";
        const code = `
          const l = figma.createLine();
          l.x = ${x1}; l.y = ${y1};
          l.resize(${length}, 0);
          l.rotation = ${angle};
          l.name = ${J(name ?? "Line")};
          ${strokeCode}
          ${weightCode}
          ${appendToParent("l", parent_id)}
          ${summaryReturn("l")}
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "clone_node",
    {
      title: "Clone a node",
      description:
      "Duplicate a node, offset 20px.",
      inputSchema: { node_id: nodeIdArg },
    },
    async ({ node_id }) => {
      try {
        const code = `${resolveNode(node_id, "src")}
          if (!('clone' in src)) throw new Error('Node type cannot be cloned: ' + src.type);
          const c = src.clone();
          if ('x' in c && 'y' in c) { c.x = (src.x ?? 0) + 20; c.y = (src.y ?? 0) + 20; }
          (src.parent || figma.currentPage).appendChild(c);
          return { id: c.id, name: c.name, type: c.type, source_id: src.id };
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  // ---- Modify -------------------------------------------------------------

  server.registerTool(
    "move_node",
    {
      title: "Move a node",
      description:
      "Set absolute x/y.",
      inputSchema: { node_id: nodeIdArg, x: z.number(), y: z.number() },
    },
    async ({ node_id, x, y }) => {
      try {
        const code = `${resolveNode(node_id)} n.x = ${x}; n.y = ${y}; ${summaryReturn()}`;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "resize_node",
    {
      title: "Resize a node",
      description:
      "Set width/height.",
      inputSchema: {
        node_id: nodeIdArg,
        width: z.number().positive(),
        height: z.number().positive(),
      },
    },
    async ({ node_id, width, height }) => {
      try {
        const code = `${resolveNode(node_id)} n.resize(${width}, ${height}); ${summaryReturn()}`;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_fill",
    {
      title: "Set node fill",
      description:
      "Replace fills with one solid color.",
      inputSchema: {
        node_id: nodeIdArg,
        color: colorArg,
        opacity: z
          .number()
          .min(0)
          .max(1)
          .optional()
          .describe("0-1; overrides the hex alpha."),
      },
    },
    async ({ node_id, color, opacity }) => {
      try {
        const c = parseColor(color);
        if (opacity !== undefined) c.a = opacity;
        const code = `${resolveNode(node_id)}
          if (!('fills' in n)) throw new Error('Node has no fills: ' + n.type);
          n.fills = ${solidFillExpr(c)};
          ${summaryReturn()}`;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_stroke",
    {
      title: "Set node stroke",
      description:
      "Replace strokes with one solid color; optional weight.",
      inputSchema: {
        node_id: nodeIdArg,
        color: colorArg,
        weight: z.number().positive().optional(),
      },
    },
    async ({ node_id, color, weight }) => {
      try {
        const c = parseColor(color);
        const weightCode =
          weight !== undefined ? `n.strokeWeight = ${weight};` : "";
        const code = `${resolveNode(node_id)}
          if (!('strokes' in n)) throw new Error('Node has no strokes: ' + n.type);
          n.strokes = ${solidFillExpr(c)};
          ${weightCode}
          ${summaryReturn()}`;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_text",
    {
      title: "Set text content",
      description: "Replaces the characters of a text node, loading its current font first.",
      inputSchema: { node_id: nodeIdArg, content: z.string() },
    },
    async ({ node_id, content }) => {
      try {
        const code = `${resolveNode(node_id)}
          if (n.type !== 'TEXT') throw new Error('Not a text node: ' + n.type);
          const fn = n.fontName;
          if (fn === figma.mixed) throw new Error('Mixed fonts — split the runs manually before setting text.');
          await figma.loadFontAsync(fn);
          n.characters = ${J(content)};
          return { id: n.id, name: n.name, characters: n.characters };`;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "rename_node",
    {
      title: "Rename a node",
      description: "Sets the name of a node.",
      inputSchema: { node_id: nodeIdArg, name: z.string().min(1) },
    },
    async ({ node_id, name }) => {
      try {
        const code = `${resolveNode(node_id)} n.name = ${J(name)}; ${summaryReturn()}`;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  // ---- Tree / utility -----------------------------------------------------

  server.registerTool(
    "delete_nodes",
    {
      title: "Delete nodes",
      description: "Removes one or more nodes by id. Missing ids are reported in 'skipped'.",
      inputSchema: { node_ids: z.array(z.string().min(1)).min(1) },
    },
    async ({ node_ids }) => {
      try {
        const code = `
          const deleted = [], skipped = [];
          for (const id of ${J(node_ids)}) {
            const n = await figma.getNodeByIdAsync(id);
            if (!n) { skipped.push(id); continue; }
            try { n.remove(); deleted.push(id); }
            catch (e) { skipped.push(id); }
          }
          return { deleted, skipped };
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_selection",
    {
      title: "Set Figma selection",
      description: "Selects the given node ids on the current page.",
      inputSchema: { node_ids: z.array(z.string().min(1)) },
    },
    async ({ node_ids }) => {
      try {
        const code = `
          const ids = ${J(node_ids)};
          const nodes = [];
          for (const id of ids) {
            const n = await figma.getNodeByIdAsync(id);
            if (n && 'parent' in n) nodes.push(n);
          }
          figma.currentPage.selection = nodes;
          return { selected: nodes.map(n => ({ id: n.id, name: n.name, type: n.type })) };
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "find_nodes",
    {
      title: "Find nodes on the current page",
      description:
      "Find nodes on the current page. For 'all text layers' / 'all frames' pass only `type`; pass `name_pattern` only when a name is known. Returns id, name, type.",
      inputSchema: {
        name_pattern: z
          .string()
          .optional()
          .describe("Case-insensitive regex on the name. Omit to match any name (never pass '.*')."),
        type: z
          .enum([
            "TEXT", "FRAME", "RECTANGLE", "ELLIPSE", "LINE", "VECTOR", "INSTANCE", "COMPONENT",
            "COMPONENT_SET", "GROUP", "SECTION", "BOOLEAN_OPERATION", "POLYGON", "STAR", "SLICE",
          ])
          .optional()
          .describe("Node type filter."),
        limit: z.number().int().positive().max(500).optional().default(50),
      },
    },
    async ({ name_pattern, type, limit }) => {
      try {
        const code = `
          // ".*" / "" match everything; treat them as "no pattern" so the type filter does the work.
          const pattern = ${J(name_pattern && !/^(\.\*|\^?\.\*\$?|)$/.test(name_pattern.trim()) ? name_pattern : null)};
          const type = ${J(type ?? null)};
          const limit = ${limit};
          const re = pattern ? new RegExp(pattern, 'i') : null;
          const found = [];
          const walk = (node) => {
            if (found.length >= limit) return;
            if (node !== figma.currentPage) {
              const matchType = !type || node.type === type;
              const matchName = !re || re.test(node.name);
              if (matchType && matchName) {
                found.push({ id: node.id, name: node.name, type: node.type });
              }
            }
            if ('children' in node) for (const c of node.children) walk(c);
          };
          for (const c of figma.currentPage.children) walk(c);
          return { count: found.length, nodes: found };
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "group_nodes",
    {
      title: "Group nodes",
      description: "Wraps the given nodes into a Figma group inside their shared parent.",
      inputSchema: {
        node_ids: z.array(z.string().min(1)).min(1),
        name: z.string().optional(),
      },
    },
    async ({ node_ids, name }) => {
      try {
        const code = `
          const ids = ${J(node_ids)};
          const nodes = [];
          for (const id of ids) {
            const n = await figma.getNodeByIdAsync(id);
            if (n && 'parent' in n) nodes.push(n);
          }
          if (nodes.length === 0) throw new Error('No valid nodes to group');
          const parent = nodes[0].parent || figma.currentPage;
          const g = figma.group(nodes, parent);
          g.name = ${J(name ?? "Group")};
          ${summaryReturn("g")}
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_auto_layout",
    {
      title: "Set auto-layout on a frame",
      description:
      "Enable/update auto-layout on a frame; direction NONE disables. GRID lays children out in columns x rows (columns, rows, column_gap, row_gap).",
      inputSchema: {
        node_id: nodeIdArg,
        direction,
        item_spacing: z.number().min(0).optional(),
        padding: z
          .number()
          .min(0)
          .optional()
          .describe("Uniform padding."),
        columns: z.number().int().min(1).optional().describe("GRID only: column count."),
        rows: z.number().int().min(1).optional().describe("GRID only: row count; omitted = rows grow with the children."),
        column_gap: z.number().min(0).optional().describe("GRID only."),
        row_gap: z.number().min(0).optional().describe("GRID only."),
      },
    },
    async ({ node_id, direction, item_spacing, padding, columns, rows, column_gap, row_gap }) => {
      try {
        const spacingCode =
          item_spacing !== undefined
            ? `n.itemSpacing = ${item_spacing};`
            : "";
        const paddingCode =
          padding !== undefined
            ? `n.paddingLeft = ${padding}; n.paddingRight = ${padding}; n.paddingTop = ${padding}; n.paddingBottom = ${padding};`
            : "";
        const gridArgs = [columns, rows, column_gap, row_gap].some((v) => v !== undefined);
        if (gridArgs && direction !== "GRID") throw new Error("columns, rows, column_gap and row_gap apply to direction GRID only.");
        const gridCode =
          direction === "GRID"
            ? [
                // Children flow into the cells in layer order (left to right,
                // top to bottom); the default MANUAL mode stacks them in cell 0,0.
                `if ('gridItemsPositioning' in n) n.gridItemsPositioning = 'ROW_AUTO_FLOW';`,
                columns !== undefined ? `n.gridColumnCount = ${columns};` : "",
                rows !== undefined
                  ? `if (n.gridAutoTracks === 'ROWS') n.gridAutoTracks = 'NONE'; n.gridRowCount = ${rows};`
                  : `n.gridAutoTracks = 'ROWS';`,
                column_gap !== undefined ? `n.gridColumnGap = ${column_gap};` : "",
                row_gap !== undefined ? `n.gridRowGap = ${row_gap};` : "",
              ].join(" ")
            : "";
        const code = `${resolveNode(node_id)}
          if (!('layoutMode' in n)) throw new Error('Node does not support auto-layout: ' + n.type);
          n.layoutMode = ${J(direction)};
          ${spacingCode}
          ${paddingCode}
          ${gridCode}
          return { id: n.id, name: n.name, layoutMode: n.layoutMode, itemSpacing: n.itemSpacing, padding: { left: n.paddingLeft, right: n.paddingRight, top: n.paddingTop, bottom: n.paddingBottom }${direction === "GRID" ? ", grid: { columns: n.gridColumnCount, rows: n.gridRowCount, column_gap: n.gridColumnGap, row_gap: n.gridRowGap }" : ""} };
        `;
        return ok(await exec(code));
      } catch (err) {
        return fail(err);
      }
    },
  );

}
