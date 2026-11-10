import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";

// Fonts and local text styles. These run in the Figma desktop plugin, so
// fonts installed on the machine (Adobe Fonts included) are available,
// unlike the hosted Figma MCP.

/** "140%" -> percent, "auto" -> AUTO, 18 -> px. */
function lineHeightExpr(v: number | string): string {
  if (typeof v === "number") return J({ unit: "PIXELS", value: v });
  const t = v.trim().toLowerCase();
  if (t === "auto") return J({ unit: "AUTO" });
  const pct = t.match(/^(-?\d+(?:\.\d+)?)\s*%$/);
  if (pct) return J({ unit: "PERCENT", value: Number(pct[1]) });
  const px = t.match(/^(-?\d+(?:\.\d+)?)\s*(px)?$/);
  if (px) return J({ unit: "PIXELS", value: Number(px[1]) });
  throw new Error(`Bad line_height '${v}'. Use a px number, "140%" or "auto".`);
}

/** "2%" -> percent, 0.5 / "0.5px" -> px. */
function letterSpacingExpr(v: number | string): string {
  if (typeof v === "number") return J({ unit: "PIXELS", value: v });
  const t = v.trim().toLowerCase();
  const pct = t.match(/^(-?\d+(?:\.\d+)?)\s*%$/);
  if (pct) return J({ unit: "PERCENT", value: Number(pct[1]) });
  const px = t.match(/^(-?\d+(?:\.\d+)?)\s*(px)?$/);
  if (px) return J({ unit: "PIXELS", value: Number(px[1]) });
  throw new Error(`Bad letter_spacing '${v}'. Use a px number or "2%".`);
}

// Text styles exist only in design files; FigJam has no getLocalTextStylesAsync.
const DESIGN_ONLY = `
  if (figma.editorType !== 'figma') throw new Error('Text styles exist only in Figma design files; the selected file "' + figma.root.name + '" is ' + figma.editorType + '. Call select_file with the design file (see list_files).');
`;

// Snippet: find a local text style by id or exact name into `style`.
const findStyle = (ref: string) => `
  ${DESIGN_ONLY}
  const __styles = await figma.getLocalTextStylesAsync();
  const style = __styles.find(s => s.id === ${J(ref)} || s.name === ${J(ref)});
  if (!style) throw new Error('Text style not found: ' + ${J(ref)} + '. Local text styles: ' + __styles.map(s => s.name).join(', '));
`;

// Snippet: describe a text style compactly.
const STYLE_SUMMARY = `
  const r = (v) => Math.round(v * 1000) / 1000;
  const lh = s.lineHeight.unit === 'AUTO' ? 'auto' : s.lineHeight.unit === 'PERCENT' ? r(s.lineHeight.value) + '%' : r(s.lineHeight.value);
  const ls = s.letterSpacing.unit === 'PERCENT' ? r(s.letterSpacing.value) + '%' : r(s.letterSpacing.value);
  const bound = s.boundVariables ? Object.keys(s.boundVariables) : [];
  return {
    id: s.id, name: s.name,
    font: s.fontName.family + ' ' + s.fontName.style, size: r(s.fontSize),
    line_height: lh, letter_spacing: ls,
    paragraph_spacing: s.paragraphSpacing ? r(s.paragraphSpacing) : undefined,
    text_case: s.textCase !== 'ORIGINAL' ? s.textCase : undefined,
    decoration: s.textDecoration !== 'NONE' ? s.textDecoration : undefined,
    bound_variables: bound.length ? bound : undefined,
  };
`;

export function registerTextTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);

  server.registerTool(
    "list_fonts",
    {
      title: "List installed fonts",
      description:
        "Fonts Figma desktop can use on this machine (local and Adobe Fonts), grouped by family. Filter with a case-insensitive substring of the family name.",
      inputSchema: {
        family: z.string().optional().describe("Substring of the family name, e.g. 'futura'."),
        limit: z.number().int().min(1).max(500).optional().describe("Max families returned. Default 50."),
      },
    },
    async ({ family, limit }) => {
      try {
        return ok(
          await exec(
            `
            const q = ${J((family ?? "").toLowerCase())};
            const all = await figma.listAvailableFontsAsync();
            const fams = {};
            for (const f of all) {
              const name = f.fontName.family;
              if (q && name.toLowerCase().indexOf(q) < 0) continue;
              (fams[name] = fams[name] || []).push(f.fontName.style);
            }
            const names = Object.keys(fams).sort();
            const max = ${limit ?? 50};
            return {
              families_total: names.length,
              families: names.slice(0, max).map(n => ({ family: n, styles: fams[n] })),
              truncated: names.length > max || undefined,
            };
          `,
            60_000,
          ),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "list_text_styles",
    {
      title: "List local text styles",
      description:
        "Local text styles of the target file with font, size, line height, letter spacing and bound variables. Filter by name prefix, e.g. 'Report/'.",
      inputSchema: {
        prefix: z.string().optional(),
      },
    },
    async ({ prefix }) => {
      try {
        return ok(
          await exec(`
            ${DESIGN_ONLY}
            const p = ${J(prefix ?? "")};
            const styles = (await figma.getLocalTextStylesAsync()).filter(s => !p || s.name.indexOf(p) === 0);
            const describe = (s) => { ${STYLE_SUMMARY} };
            return styles.map(describe);
          `),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_text_style",
    {
      title: "Create or update a text style",
      description:
        "Create a local text style, or update the one with the same name (only the fields passed change). The font must be installed; a missing one is an error listing the installed styles of that family.",
      inputSchema: {
        name: z.string().min(1).describe("Style name; '/' makes groups, e.g. 'Report/Body'."),
        font_family: z.string().optional().describe("Required when creating."),
        font_style: z.string().optional().describe("e.g. Book, Demi, Bold. Required when creating."),
        font_size: z.number().positive().optional().describe("Required when creating."),
        line_height: z.union([z.number(), z.string()]).optional().describe('px number, "140%" or "auto".'),
        letter_spacing: z.union([z.number(), z.string()]).optional().describe('px number or "2%".'),
        paragraph_spacing: z.number().min(0).optional(),
        paragraph_indent: z.number().min(0).optional(),
        text_case: z.enum(["ORIGINAL", "UPPER", "LOWER", "TITLE", "SMALL_CAPS", "SMALL_CAPS_FORCED"]).optional(),
        text_decoration: z.enum(["NONE", "UNDERLINE", "STRIKETHROUGH"]).optional(),
        description: z.string().optional(),
      },
    },
    async (a) => {
      try {
        const sets: string[] = [];
        if (a.font_size !== undefined) sets.push(`s.fontSize = ${a.font_size};`);
        if (a.line_height !== undefined) sets.push(`s.lineHeight = ${lineHeightExpr(a.line_height)};`);
        if (a.letter_spacing !== undefined) sets.push(`s.letterSpacing = ${letterSpacingExpr(a.letter_spacing)};`);
        if (a.paragraph_spacing !== undefined) sets.push(`s.paragraphSpacing = ${a.paragraph_spacing};`);
        if (a.paragraph_indent !== undefined) sets.push(`s.paragraphIndent = ${a.paragraph_indent};`);
        if (a.text_case !== undefined) sets.push(`s.textCase = ${J(a.text_case)};`);
        if (a.text_decoration !== undefined) sets.push(`s.textDecoration = ${J(a.text_decoration)};`);
        if (a.description !== undefined) sets.push(`s.description = ${J(a.description)};`);
        return ok(
          await exec(`
            ${DESIGN_ONLY}
            const name = ${J(a.name)};
            let s = (await figma.getLocalTextStylesAsync()).find(x => x.name === name);
            const created = !s;
            const fam = ${J(a.font_family ?? null)}, sty = ${J(a.font_style ?? null)};
            if (created && (!fam || !sty || ${a.font_size === undefined})) {
              throw new Error('Creating a text style needs font_family, font_style and font_size.');
            }
            if (created) { s = figma.createTextStyle(); s.name = name; }
            const font = { family: fam || s.fontName.family, style: sty || s.fontName.style };
            try { await figma.loadFontAsync(font); }
            catch (e) {
              if (created) s.remove();
              const all = await figma.listAvailableFontsAsync();
              const same = all.filter(f => f.fontName.family === font.family).map(f => f.fontName.style);
              throw new Error('Font not available: ' + font.family + ' ' + font.style + '. ' +
                (same.length ? 'Installed styles of ' + font.family + ': ' + same.join(', ') : 'Family ' + font.family + ' is not installed; see list_fonts.'));
            }
            if (fam || sty) s.fontName = font;
            ${sets.join("\n            ")}
            const describe = (s) => { ${STYLE_SUMMARY} };
            return Object.assign({ created }, describe(s));
          `),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "apply_text_style",
    {
      title: "Apply a text style to text nodes",
      description:
        "Apply a local text style (name or id) to TEXT nodes; loads the fonts itself. descendants: true also applies it to every TEXT inside the given frames/groups. range applies it to part of one node's characters.",
      inputSchema: {
        node_ids: z.array(z.string().min(1)).min(1),
        style: z.string().min(1).describe("Text style name like 'Report/Body', or its id."),
        descendants: z.boolean().optional().describe("Also apply to TEXT nodes inside containers. Default false."),
        range: z
          .object({ start: z.number().int().min(0), end: z.number().int().min(1) })
          .optional()
          .describe("Character range [start, end) inside a single TEXT node."),
      },
    },
    async ({ node_ids, style, descendants, range }) => {
      try {
        return ok(
          await exec(
            `
            ${findStyle(style)}
            await figma.loadFontAsync(style.fontName);
            const ids = ${J(node_ids)}, deep = ${J(Boolean(descendants))}, range = ${J(range ?? null)};
            const targets = [], skipped = [];
            for (const id of ids) {
              const n = await figma.getNodeByIdAsync(id);
              if (!n) { skipped.push({ id, reason: 'not found' }); continue; }
              if (n.type === 'TEXT') targets.push(n);
              else if (deep && 'findAllWithCriteria' in n) targets.push(...n.findAllWithCriteria({ types: ['TEXT'] }));
              else skipped.push({ id, reason: n.type + ' is not TEXT (pass descendants: true for containers)' });
            }
            if (range && (targets.length !== 1)) throw new Error('range needs exactly one TEXT node, got ' + targets.length);
            const applied = [];
            for (const t of targets) {
              const len = t.characters.length;
              const fonts = len ? t.getRangeAllFontNames(0, len) : [t.fontName];
              for (const f of fonts) { if (f && typeof f === 'object') await figma.loadFontAsync(f); }
              if (range) await t.setRangeTextStyleIdAsync(range.start, Math.min(range.end, len), style.id);
              else await t.setTextStyleIdAsync(style.id);
              applied.push(t.id);
            }
            return { style: style.name, applied_count: applied.length, applied: applied.slice(0, 200), skipped: skipped.length ? skipped : undefined };
          `,
            60_000,
          ),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
