import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { PRELUDE, colorArg, effectSchema, nodeIdsArg } from "./snippets.js";

// Local paint, effect and grid styles, and node effects. Styles are upserted
// by exact name, like create_text_style.

const gradientStop = z.object({
  position: z.number().min(0).max(1),
  color: z.string().min(1).describe("Hex colour."),
});

const paintSpec = z
  .object({
    color: colorArg.optional().describe("Solid colour: hex or {variable}."),
    gradient: z
      .object({
        type: z.enum(["LINEAR", "RADIAL"]),
        stops: z.array(gradientStop).min(2),
        angle: z.number().optional().describe("LINEAR only, degrees; 0 = left to right, 90 = top to bottom (default 90)."),
      })
      .optional(),
  })
  .describe("Exactly one of color or gradient.");

export const gridSpec = z.object({
  pattern: z.enum(["COLUMNS", "ROWS", "GRID"]),
  count: z.number().int().min(1).optional().describe("COLUMNS/ROWS: number of tracks (default 12 / 4)."),
  gutter: z.number().min(0).optional().describe("COLUMNS/ROWS gutter (default 20)."),
  margin: z.number().min(0).optional().describe("COLUMNS/ROWS offset from the edges for STRETCH (default 0)."),
  alignment: z.enum(["MIN", "MAX", "CENTER", "STRETCH"]).optional().describe("COLUMNS/ROWS (default STRETCH)."),
  section_size: z.number().min(1).optional().describe("Track size for MIN/MAX/CENTER, or cell size for GRID (default 10)."),
  color: z.string().optional().describe('Hex with alpha (default "#ff00001a").'),
  visible: z.boolean().optional(),
});

/** JS expression building one LayoutGrid from a gridSpec literal named g. */
export const GRID_BUILDER = `
  const __grid = (g) => {
    const c = __fromHex(g.color ?? '#ff00001a');
    const color = { r: c.r, g: c.g, b: c.b, a: c.a };
    if (g.pattern === 'GRID') return { pattern: 'GRID', sectionSize: g.section_size ?? 10, visible: g.visible !== false, color };
    const alignment = g.alignment ?? 'STRETCH';
    const base = { pattern: g.pattern, alignment, gutterSize: g.gutter ?? 20, count: g.count ?? (g.pattern === 'COLUMNS' ? 12 : 4), visible: g.visible !== false, color };
    if (alignment === 'STRETCH') return { ...base, offset: g.margin ?? 0 };
    return { ...base, offset: g.margin ?? 0, sectionSize: g.section_size ?? 10 };
  };
`;

const PAINT_BUILDER = `
  const __paint = async (p) => {
    if (p.gradient) {
      const stops = p.gradient.stops.map(s => { const c = __fromHex(s.color); return { position: s.position, color: { r: c.r, g: c.g, b: c.b, a: c.a } }; });
      let t;
      if (p.gradient.type === 'RADIAL') t = [[1, 0, 0], [0, 1, 0]];
      else {
        const a = ((p.gradient.angle ?? 90) * Math.PI) / 180;
        const cos = Math.cos(a), sin = Math.sin(a);
        t = [[cos, sin, 0.5 - (cos + sin) / 2], [-sin, cos, 0.5 + (sin - cos) / 2]];
      }
      return { type: p.gradient.type === 'RADIAL' ? 'GRADIENT_RADIAL' : 'GRADIENT_LINEAR', gradientStops: stops, gradientTransform: t };
    }
    if (p.color === undefined) throw new Error('Give color or gradient.');
    return __solid(p.color);
  };
`;

// Find or create a local style of a kind by exact name.
const upsert = (kind: "Paint" | "Effect" | "Grid", name: string) => `
  const __all = await figma.getLocal${kind}StylesAsync();
  let style = __all.find(s => s.name === ${J(name)});
  const created = !style;
  if (!style) { style = figma.create${kind}Style(); style.name = ${J(name)}; }
`;

export function registerStyleTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);
  const run = async (body: string) => ok(await exec(`${PRELUDE}\n${body}`));

  server.registerTool(
    "create_paint_style",
    {
      title: "Create or update a paint style",
      description:
        "Local colour style by exact name (updated if it exists): solid hex, colour variable, or linear/radial gradient. Design files only.",
      inputSchema: {
        name: z.string().min(1).describe('Style name; "/" makes folders, e.g. "Brand/Primary".'),
        color: paintSpec.shape.color,
        gradient: paintSpec.shape.gradient,
        description: z.string().optional(),
      },
    },
    async ({ name, color, gradient, description }) => {
      try {
        if ((color === undefined) === (gradient === undefined)) throw new Error("Give exactly one of color or gradient.");
        return await run(`
          __designOnly('Paint styles');
          ${PAINT_BUILDER}
          ${upsert("Paint", name)}
          style.paints = [await __paint(${J({ color, gradient })})];
          ${description !== undefined ? `style.description = ${J(description)};` : ""}
          return { id: style.id, name: style.name, created };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_effect_style",
    {
      title: "Create or update an effect style",
      description: "Local effect style by exact name (updated if it exists): drop/inner shadows and layer/background blur. Design files only.",
      inputSchema: {
        name: z.string().min(1),
        effects: z.array(effectSchema).min(1),
        description: z.string().optional(),
      },
    },
    async ({ name, effects, description }) => {
      try {
        return await run(`
          __designOnly('Effect styles');
          ${upsert("Effect", name)}
          const fx = [];
          for (const e of ${J(effects)}) fx.push(await __effect(e));
          style.effects = fx;
          ${description !== undefined ? `style.description = ${J(description)};` : ""}
          return { id: style.id, name: style.name, created, effects: fx.length };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_grid_style",
    {
      title: "Create or update a grid style",
      description: "Local layout-grid style by exact name (updated if it exists): columns, rows and/or a square grid. Design files only.",
      inputSchema: {
        name: z.string().min(1),
        grids: z.array(gridSpec).min(1),
        description: z.string().optional(),
      },
    },
    async ({ name, grids, description }) => {
      try {
        return await run(`
          __designOnly('Grid styles');
          ${GRID_BUILDER}
          ${upsert("Grid", name)}
          style.layoutGrids = ${J(grids)}.map(__grid);
          ${description !== undefined ? `style.description = ${J(description)};` : ""}
          return { id: style.id, name: style.name, created, grids: style.layoutGrids.length };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "list_styles",
    {
      title: "List local paint, effect and grid styles",
      description: "Local styles with id, name and a short value summary. Text styles: list_text_styles.",
      inputSchema: {
        type: z.enum(["PAINT", "EFFECT", "GRID"]).optional(),
        name_pattern: z.string().optional().describe("Case-insensitive regex on the name."),
      },
    },
    async ({ type, name_pattern }) => {
      try {
        return await run(`
          const re = ${J(name_pattern ?? null)} ? new RegExp(${J(name_pattern ?? "")}, 'i') : null;
          const want = ${J(type ?? null)};
          const out = [];
          const paintSum = (p) => p.type === 'SOLID' ? (p.boundVariables && p.boundVariables.color ? 'var' : __toHex({ ...p.color, a: p.opacity ?? 1 })) : p.type.toLowerCase();
          if (!want || want === 'PAINT') for (const s of await figma.getLocalPaintStylesAsync()) out.push({ id: s.id, name: s.name, type: 'PAINT', value: s.paints.map(paintSum).join(', ') });
          if (!want || want === 'EFFECT') for (const s of await figma.getLocalEffectStylesAsync()) out.push({ id: s.id, name: s.name, type: 'EFFECT', value: s.effects.map(e => e.type.toLowerCase() + (e.radius !== undefined ? ' ' + e.radius : '')).join(', ') });
          if (!want || want === 'GRID') for (const s of await figma.getLocalGridStylesAsync()) out.push({ id: s.id, name: s.name, type: 'GRID', value: s.layoutGrids.map(g => g.pattern.toLowerCase() + (g.count ? ' ' + g.count : '')).join(', ') });
          const list = re ? out.filter(s => re.test(s.name)) : out;
          return { count: list.length, styles: list };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "apply_style",
    {
      title: "Apply a local style to nodes",
      description:
        "Apply a paint style as fill or stroke, an effect style as effect, or a grid style as grid, to nodes. Style by id or exact name. Text styles: apply_text_style.",
      inputSchema: {
        style: z.string().min(1).describe("Style id (S:...) or exact name."),
        target: z.enum(["fill", "stroke", "effect", "grid"]),
        node_ids: nodeIdsArg,
      },
    },
    async ({ style, target, node_ids }) => {
      try {
        return await run(`
          __designOnly('Styles');
          const ref = ${J(style)};
          const all = [...await figma.getLocalPaintStylesAsync(), ...await figma.getLocalEffectStylesAsync(), ...await figma.getLocalGridStylesAsync()];
          let s = all.find(x => x.id === ref || x.name === ref);
          if (!s && ref.startsWith('S:')) s = await figma.getStyleByIdAsync(ref);
          if (!s) throw new Error('Style not found: ' + ref + '. Use list_styles.');
          const target = ${J(target)};
          const need = { fill: 'PAINT', stroke: 'PAINT', effect: 'EFFECT', grid: 'GRID' }[target];
          if (s.type !== need) throw new Error('Style "' + s.name + '" is a ' + s.type + ' style; use target ' + (s.type === 'PAINT' ? '"fill" or "stroke"' : s.type === 'EFFECT' ? '"effect"' : '"grid"') + '.');
          const applied = [], skipped = [];
          for (const n of await __nodes(${J(node_ids)})) {
            try {
              if (target === 'fill') await n.setFillStyleIdAsync(s.id);
              else if (target === 'stroke') await n.setStrokeStyleIdAsync(s.id);
              else if (target === 'effect') await n.setEffectStyleIdAsync(s.id);
              else await n.setGridStyleIdAsync(s.id);
              applied.push(n.id);
            } catch (e) {
              skipped.push({ id: n.id, type: n.type, reason: String(e && e.message || e).slice(0, 120) });
            }
          }
          return { style: s.name, target, applied, skipped: skipped.length ? skipped : undefined };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_effects",
    {
      title: "Set effects on nodes",
      description:
        "Replace the effects of nodes: drop/inner shadows (colour hex or {variable}) and layer/background blur. Empty list clears. For a shared look use create_effect_style + apply_style.",
      inputSchema: {
        node_ids: nodeIdsArg,
        effects: z.array(effectSchema).describe("[] clears all effects."),
      },
    },
    async ({ node_ids, effects }) => {
      try {
        return await run(`
          const fx = [];
          for (const e of ${J(effects)}) fx.push(await __effect(e));
          const done = [], skipped = [];
          for (const n of await __nodes(${J(node_ids)})) {
            if (!('effects' in n)) { skipped.push({ id: n.id, type: n.type, reason: 'no effects on this node type' }); continue; }
            n.effects = fx;
            done.push(n.id);
          }
          return { effects: fx.length, nodes: done, skipped: skipped.length ? skipped : undefined };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
