import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { PRELUDE, nodeIdArg } from "./snippets.js";

// Analysis and architecture boards (architecture profile): sections, native
// FigJam tables and site-map trees.

const FIGJAM_ONLY = (what: string) => `
  if (figma.editorType !== 'figjam') throw new Error(${J(what)} + ' exist only in FigJam boards; the selected file "' + figma.root.name + '" is ' + figma.editorType + '. Call select_file with the board (see list_files).');
`;

const rowsArg = z.array(z.array(z.string())).min(1).describe('Rows of cell texts, e.g. [["Source","Visits"],["Google","1 204"]].');

// ---- site map layout (pure, tested server-side) --------------------------

export interface SitemapPage {
  title: string;
  count?: number | string;
  children?: SitemapPage[];
}

// Fixed depth (root + 3 levels) instead of a recursive schema: Gemini-based
// clients reject self-referencing schemas.
const countArg = z.union([z.number(), z.string()]).optional().describe("Shown after the title, e.g. views.");
const level3 = z.object({ title: z.string().min(1), count: countArg });
const level2 = z.object({ title: z.string().min(1), count: countArg, children: z.array(level3).optional() });
const level1 = z.object({ title: z.string().min(1), count: countArg, children: z.array(level2).optional() });
export const sitemapPage = z.object({ title: z.string().min(1), count: countArg, children: z.array(level1).min(1) });

export interface SitemapLayout {
  root: { x: number; y: number; w: number; h: number; text: string };
  columns: {
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
    lines: { x: number; y: number; text: string; depth: number }[];
  }[];
  width: number;
  height: number;
}

export const SITEMAP = {
  rootW: 640,
  rootH: 160,
  colW: 440,
  colH: 100,
  gap: 40,
  rowGap: 120,
  lineH: 36,
  indent: 24,
  font: 20,
};

const label = (p: SitemapPage) => (p.count !== undefined && p.count !== "" ? `${p.title} · ${p.count}` : p.title);

export function layoutSitemap(root: SitemapPage, x = 0, y = 0, colW = SITEMAP.colW): SitemapLayout {
  const top = root.children ?? [];
  const n = Math.max(top.length, 1);
  const width = Math.max(SITEMAP.rootW, n * colW + (n - 1) * SITEMAP.gap);
  const rootBox = { x: x + (width - SITEMAP.rootW) / 2, y, w: SITEMAP.rootW, h: SITEMAP.rootH, text: label(root) };
  const colY = y + SITEMAP.rootH + SITEMAP.rowGap;
  const startX = x + (width - (top.length * colW + Math.max(top.length - 1, 0) * SITEMAP.gap)) / 2;
  let height = SITEMAP.rootH;
  const columns = top.map((page, i) => {
    const cx = startX + i * (colW + SITEMAP.gap);
    const lines: SitemapLayout["columns"][number]["lines"] = [];
    let ly = colY + SITEMAP.colH + 24;
    const walk = (pages: SitemapPage[] | undefined, depth: number) => {
      for (const p of pages ?? []) {
        lines.push({ x: cx + 16 + depth * SITEMAP.indent, y: ly, text: label(p), depth });
        ly += SITEMAP.lineH;
        walk(p.children, depth + 1);
      }
    };
    walk(page.children, 0);
    height = Math.max(height, ly - y);
    return { x: cx, y: colY, w: colW, h: SITEMAP.colH, text: label(page), lines };
  });
  if (!top.length) height = SITEMAP.rootH;
  return { root: rootBox, columns, width, height };
}

// ---- tools ----------------------------------------------------------------

export function registerBoardTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);
  const run = async (body: string, timeoutMs?: number) => ok(await exec(`${PRELUDE}\n${body}`, timeoutMs));

  server.registerTool(
    "create_section",
    {
      title: "Create a section",
      description: 'Section (titled area) at x, y with a size and fill, on the page or inside a parent section; FigJam and design files. Use it for board blocks like "2. Analytics".',
      inputSchema: {
        name: z.string().min(1),
        x: z.number(),
        y: z.number(),
        width: z.number().positive(),
        height: z.number().positive(),
        color: z.string().optional().describe('Hex fill (default "#ffffff").'),
        parent_id: nodeIdArg.optional().describe("Parent section; omitted = current page."),
      },
    },
    async ({ name, x, y, width, height, color, parent_id }) => {
      try {
        return await run(`
          const s = figma.createSection();
          s.name = ${J(name)};
          s.resizeWithoutConstraints(${width}, ${height});
          const c = __fromHex(${J(color ?? "#ffffff")});
          s.fills = [{ type: 'SOLID', color: { r: c.r, g: c.g, b: c.b }, opacity: c.a }];
          ${parent_id ? `const [p] = await __nodes([${J(parent_id)}]); if (p.type !== 'SECTION' && p.type !== 'PAGE') throw new Error('Sections can only sit in a section or on the page; ' + p.name + ' is ' + p.type + '.'); p.appendChild(s);` : "figma.currentPage.appendChild(s);"}
          s.x = ${x}; s.y = ${y};
          return { id: s.id, name: s.name };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  // Writes rows into table `t` from (r0, c0), growing it when needed.
  const FILL = `
    // size: font size for the written cells (null = keep the table's size,
    // taken from the top-left cell, so new rows match the old ones).
    const __fillTable = async (t, rows, r0, c0, header, size) => {
      const fsz = size ?? (typeof t.cellAt(0, 0).text.fontSize === 'number' ? t.cellAt(0, 0).text.fontSize : null);
      const needR = r0 + rows.length, needC = c0 + Math.max(...rows.map(r => r.length));
      while (t.numRows < needR) t.insertRow(t.numRows);
      while (t.numColumns < needC) t.insertColumn(t.numColumns);
      const fonts = new Set();
      for (let r = 0; r < t.numRows; r++) for (let c = 0; c < t.numColumns; c++) {
        const f = t.cellAt(r, c).text.fontName;
        if (f !== figma.mixed) fonts.add(JSON.stringify(f));
      }
      for (const f of fonts) await figma.loadFontAsync(JSON.parse(f));
      if (header) await figma.loadFontAsync({ family: 'Inter', style: 'Bold' });
      for (let i = 0; i < rows.length; i++) for (let j = 0; j < rows[i].length; j++) {
        const cell = t.cellAt(r0 + i, c0 + j);
        cell.text.characters = String(rows[i][j] ?? '');
        if (fsz) cell.text.fontSize = fsz;
      }
      // Cells the data did not reach (e.g. a new column above the written row) get the size too.
      if (fsz) for (let r = 0; r < t.numRows; r++) for (let c = 0; c < t.numColumns; c++) {
        const tx = t.cellAt(r, c).text;
        if (tx.fontSize !== fsz) tx.fontSize = fsz;
      }
      if (header) {
        for (let c = 0; c < t.numColumns; c++) {
          const cell = t.cellAt(0, c);
          if (cell.text.characters.length) cell.text.fontName = { family: 'Inter', style: 'Bold' };
          cell.fills = [{ type: 'SOLID', color: { r: 0.96, g: 0.96, b: 0.96 } }];
        }
      }
    };
  `;

  server.registerTool(
    "create_table",
    {
      title: "Create a FigJam table",
      description:
        "Native FigJam table from rows of cell texts; header true makes the first row bold on a light fill. FigJam boards only.",
      inputSchema: {
        rows: rowsArg,
        x: z.number(),
        y: z.number(),
        header: z.boolean().optional().default(true),
        column_widths: z.array(z.number().positive()).optional().describe("Width per column in px."),
        font_size: z.number().min(6).max(96).optional().default(16).describe("Cell text size in px (default 16)."),
        parent_id: nodeIdArg.optional().describe("Section to put the table in; omitted = current page."),
        name: z.string().optional(),
      },
    },
    async ({ rows, x, y, header, column_widths, font_size, parent_id, name }) => {
      try {
        const cols = Math.max(...rows.map((r) => r.length));
        if (cols < 1) throw new Error("Rows need at least one cell.");
        return await run(`
          ${FIGJAM_ONLY("Tables")}
          ${FILL}
          const t = figma.createTable(${rows.length}, ${cols});
          ${name ? `t.name = ${J(name)};` : ""}
          await __fillTable(t, ${J(rows)}, 0, 0, ${J(header)}, ${font_size});
          const widths = ${J(column_widths ?? [])};
          widths.forEach((w, i) => { if (i < t.numColumns) t.resizeColumn(i, w); });
          ${parent_id ? `const [p] = await __nodes([${J(parent_id)}]); if (!('appendChild' in p)) throw new Error(p.name + ' cannot hold a table.'); p.appendChild(t);` : "figma.currentPage.appendChild(t);"}
          t.x = ${x}; t.y = ${y};
          return { id: t.id, rows: t.numRows, columns: t.numColumns, width: Math.round(t.width), height: Math.round(t.height) };
        `, 60_000);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "fill_table",
    {
      title: "Write into a FigJam table",
      description: "Write rows of cell texts into an existing table from start_row/start_column (0-based); adds rows and columns when the data is larger.",
      inputSchema: {
        table_id: nodeIdArg,
        rows: rowsArg,
        start_row: z.number().int().min(0).optional().default(0),
        start_column: z.number().int().min(0).optional().default(0),
        font_size: z.number().min(6).max(96).optional().describe("Default: the table's current size."),
      },
    },
    async ({ table_id, rows, start_row, start_column, font_size }) => {
      try {
        return await run(`
          ${FIGJAM_ONLY("Tables")}
          ${FILL}
          const [t] = await __nodes([${J(table_id)}]);
          if (t.type !== 'TABLE') throw new Error(t.name + ' is a ' + t.type + ', not a table.');
          await __fillTable(t, ${J(rows)}, ${start_row}, ${start_column}, false, ${J(font_size ?? null)});
          return { id: t.id, rows: t.numRows, columns: t.numColumns };
        `, 60_000);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "get_table",
    {
      title: "Read a FigJam table",
      description: "Content of a table as rows of cell texts.",
      inputSchema: { table_id: nodeIdArg },
    },
    async ({ table_id }) => {
      try {
        return await run(`
          const [t] = await __nodes([${J(table_id)}]);
          if (t.type !== 'TABLE') throw new Error(t.name + ' is a ' + t.type + ', not a table.');
          const rows = [];
          for (let r = 0; r < t.numRows; r++) {
            const row = [];
            for (let c = 0; c < t.numColumns; c++) row.push(t.cellAt(r, c).text.characters);
            rows.push(row);
          }
          return { id: t.id, name: t.name, rows };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_sitemap",
    {
      title: "Draw a site map tree",
      description:
        "Site map from nested pages: a root box, one column per top-level page joined to the root, deeper pages listed under their column with counts (e.g. views). FigJam boards only.",
      inputSchema: {
        root: sitemapPage.describe('{title, count?, children: [{title, count?, children?}]} — root is the site, e.g. "lenekob.com".'),
        x: z.number(),
        y: z.number(),
        column_width: z.number().min(160).max(1200).optional().default(SITEMAP.colW),
        parent_id: nodeIdArg.optional().describe("Section to draw into; omitted = current page."),
      },
    },
    async ({ root, x, y, column_width, parent_id }) => {
      try {
        const l = layoutSitemap(root, x, y, column_width);
        return await run(
          `
          ${FIGJAM_ONLY("Site maps (shapes and connectors)")}
          const L = ${J(l)};
          const host = ${parent_id ? `(await __nodes([${J(parent_id)}]))[0]` : "figma.currentPage"};
          if (!('appendChild' in host)) throw new Error(host.name + ' cannot hold nodes.');
          await figma.loadFontAsync({ family: 'Inter', style: 'Medium' });
          await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
          const box = async (b, dark, size) => {
            const s = figma.createShapeWithText();
            s.shapeType = 'ROUNDED_RECTANGLE';
            host.appendChild(s);
            s.resize(b.w, b.h);
            s.x = b.x; s.y = b.y;
            s.fills = [{ type: 'SOLID', color: dark ? { r: 0.12, g: 0.12, b: 0.12 } : { r: 1, g: 1, b: 1 } }];
            s.strokes = [{ type: 'SOLID', color: { r: 0.7, g: 0.7, b: 0.7 } }];
            await figma.loadFontAsync(s.text.fontName);
            s.text.characters = b.text;
            s.text.fontSize = size;
            s.text.fills = [{ type: 'SOLID', color: dark ? { r: 1, g: 1, b: 1 } : { r: 0.12, g: 0.12, b: 0.12 } }];
            return s;
          };
          // Box text sizes against the 20 px list lines: root 32, columns 24.
          const rootNode = await box(L.root, true, 32);
          const cols = [], links = [], lines = [];
          for (const c of L.columns) {
            const h = await box(c, false, 24);
            cols.push(h.id);
            const k = figma.createConnector();
            host.appendChild(k);
            k.connectorStart = { endpointNodeId: rootNode.id, magnet: 'BOTTOM' };
            k.connectorEnd = { endpointNodeId: h.id, magnet: 'TOP' };
            k.connectorLineType = 'ELBOWED';
            links.push(k.id);
            for (const ln of c.lines) {
              const t = figma.createText();
              host.appendChild(t);
              t.fontName = { family: 'Inter', style: ln.depth === 0 ? 'Medium' : 'Regular' };
              t.fontSize = ${SITEMAP.font};
              t.characters = ln.text;
              t.x = ln.x; t.y = ln.y;
              lines.push(t.id);
            }
          }
          return { root: rootNode.id, columns: cols, connectors: links, lines: lines.length, width: L.width, height: L.height };
        `,
          120_000,
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
