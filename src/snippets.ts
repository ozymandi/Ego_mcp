// JS prelude shared by the tool modules added in phase 12 (styles, layout,
// hand-off, prototype, images). Interpolated at the top of exec snippets.
import { z } from "zod";

export const PRELUDE = `
  const __fromHex = (s) => {
    const m = String(s).trim().match(/^#?([0-9a-f]{3,8})$/i);
    if (!m) throw new Error('Invalid color ' + s + ' (use #rrggbb or #rrggbbaa)');
    let x = m[1]; if (x.length === 3 || x.length === 4) x = x.split('').map(ch => ch + ch).join('');
    if (x.length !== 6 && x.length !== 8) throw new Error('Invalid color ' + s);
    const n = (i) => parseInt(x.slice(i, i + 2), 16) / 255;
    return { r: n(0), g: n(2), b: n(4), a: x.length === 8 ? n(6) : 1 };
  };
  const __toHex = (c) => {
    const h = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
    return '#' + h(c.r) + h(c.g) + h(c.b) + (c.a !== undefined && c.a < 1 ? h(c.a) : '');
  };
  let __varsCache = null;
  // Local variable by id or exact name (optionally of a type).
  const __findVar = async (ref, type) => {
    if (String(ref).startsWith('VariableID:')) {
      const v = await figma.variables.getVariableByIdAsync(ref);
      if (!v) throw new Error('Variable not found: ' + ref);
      return v;
    }
    if (!__varsCache) __varsCache = await figma.variables.getLocalVariablesAsync();
    const hits = __varsCache.filter(v => v.name === ref && (!type || v.resolvedType === type));
    if (!hits.length) throw new Error('Variable not found: ' + ref + (type ? ' (' + type + ')' : '') + '. Use list_variables for names.');
    return hits[0];
  };
  // Solid paint from "#hex" or {variable: name}.
  const __solid = async (spec) => {
    if (spec && typeof spec === 'object' && spec.variable) {
      const v = await __findVar(spec.variable, 'COLOR');
      const base = { type: 'SOLID', color: { r: 0, g: 0, b: 0 } };
      return figma.variables.setBoundVariableForPaint(base, 'color', v);
    }
    const c = __fromHex(spec);
    return { type: 'SOLID', color: { r: c.r, g: c.g, b: c.b }, opacity: c.a };
  };
  // Effect from the shared effect schema.
  const __effect = async (e) => {
    if (e.type === 'LAYER_BLUR' || e.type === 'BACKGROUND_BLUR') {
      return { type: e.type, radius: e.radius ?? 4, visible: e.visible !== false, blurType: 'NORMAL' };
    }
    let color = { r: 0, g: 0, b: 0, a: 0.25 };
    let bindTo = null;
    if (e.color && typeof e.color === 'object' && e.color.variable) bindTo = await __findVar(e.color.variable, 'COLOR');
    else if (e.color) color = __fromHex(e.color);
    let fx = {
      type: e.type, color, offset: { x: e.x ?? 0, y: e.y ?? 4 }, radius: e.blur ?? 8,
      spread: e.spread ?? 0, visible: e.visible !== false, blendMode: 'NORMAL',
    };
    if (e.type === 'DROP_SHADOW') fx.showShadowBehindNode = false;
    if (bindTo) fx = figma.variables.setBoundVariableForEffect(fx, 'color', bindTo);
    return fx;
  };
  // Nodes by id; throws with the missing ids.
  const __nodes = async (ids) => {
    const out = [];
    const missing = [];
    for (const id of ids) {
      const n = await figma.getNodeByIdAsync(id);
      if (n) out.push(n); else missing.push(id);
    }
    if (missing.length) throw new Error('Node(s) not found: ' + missing.join(', '));
    return out;
  };
  const __designOnly = (what) => {
    if (figma.editorType !== 'figma') throw new Error(what + ' exist only in Figma design files; the selected file "' + figma.root.name + '" is ' + figma.editorType + '. Call select_file with the design file (see list_files).');
  };
`;

export const nodeIdArg = z.string().min(1).describe("Node id, e.g. 12:345.");
export const nodeIdsArg = z.array(z.string().min(1)).min(1).describe("Node ids.");

/** Colour as hex, or a colour variable by name or id. */
export const colorArg = z
  .union([z.string().min(1), z.object({ variable: z.string().min(1) })])
  .describe('Hex like "#0d99ff" / "#00000026", or {variable: "color/name"} to bind a colour variable.');

export const effectSchema = z.object({
  type: z.enum(["DROP_SHADOW", "INNER_SHADOW", "LAYER_BLUR", "BACKGROUND_BLUR"]),
  x: z.number().optional().describe("Shadow offset x (default 0)."),
  y: z.number().optional().describe("Shadow offset y (default 4)."),
  blur: z.number().min(0).optional().describe("Shadow blur radius (default 8)."),
  spread: z.number().optional().describe("Shadow spread (default 0)."),
  color: colorArg.optional().describe('Shadow colour (default "#00000040"), hex or {variable}.'),
  radius: z.number().min(0).optional().describe("Blur radius for LAYER_BLUR / BACKGROUND_BLUR (default 4)."),
  visible: z.boolean().optional(),
});
