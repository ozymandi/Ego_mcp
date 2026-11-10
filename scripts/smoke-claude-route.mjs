#!/usr/bin/env node
// Live check of the Claude Code route: local fonts, text styles, variables,
// move_to_page, several connected files and FigJam -> design transfer,
// through the real MCP server (in-memory transport) -> daemon -> plugin(s).
//
// Needs the daemon running and the plugin open in the design file (and, for
// the transfer part, in a FigJam board too). Writes only throwaway nodes
// named "smoke-cc-*" (far off-canvas at -20000,-20000) and a text style
// "Smoke/CC temp"; removes all of them at the end, also on failure.
//
// Usage: node scripts/smoke-claude-route.mjs [--design <file name>] [--figjam <file name>]
//        [--family "Futura PT"] [--styles Report/] [--read-only]

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { writeFileSync, mkdirSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const argv = process.argv.slice(2);
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : d;
};
const READ_ONLY = argv.includes("--read-only");
const FAMILY = opt("family", "Futura PT");
const STYLE_PREFIX = opt("styles", "Report/");
const shotsDir = path.join(root, "screenshots", "smoke-claude-route");
mkdirSync(shotsDir, { recursive: true });

let captured = null;
const origConnect = McpServer.prototype.connect;
McpServer.prototype.connect = async function () {
  captured = this;
};
StdioServerTransport.prototype.start = async function () {};
await import(pathToFileURL(path.join(root, "dist", "server.js")).href);
const [ct, st] = InMemoryTransport.createLinkedPair();
await origConnect.call(captured, st);
const client = new Client({ name: "smoke-claude-route", version: "0" });
await client.connect(ct);

let failures = 0;
function check(name, cond, detail) {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? `  -- ${String(detail).slice(0, 400)}` : ""}`);
  if (!cond) failures++;
}
function info(name, detail) {
  console.log(`INFO  ${name}  -- ${String(detail).slice(0, 600)}`);
}

async function call(name, args = {}) {
  const res = await client.callTool({ name, arguments: args });
  const text = res.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (res.isError && (data === null || typeof data !== "object")) data = { error: text };
  const images = res.content.filter((c) => c.type === "image");
  return { ok: !res.isError, text, data, images };
}

function saveShot(label, res) {
  const img = res.images[0];
  if (!img) return null;
  const file = path.join(shotsDir, `${label}.png`);
  writeFileSync(file, Buffer.from(img.data, "base64"));
  return file;
}

// --- connection -----------------------------------------------------------
let status;
for (let i = 0; i < 25; i++) {
  status = await call("bridge_status");
  if (status.data?.plugin === "connected") break;
  await new Promise((r) => setTimeout(r, 200));
}
check("bridge_status: plugin connected", status.data?.plugin === "connected", status.text);
if (status.data?.plugin !== "connected") process.exit(1);

const lf = await call("list_files");
const files = lf.data?.files ?? [];
check("list_files", lf.ok && files.length >= 1, files.map((f) => `${f.file} [${f.editor_type}] build ${f.build}`).join("; "));
// `target` is "name [type]", unambiguous even when the board and the design file share a name
const designName = opt("design", files.find((f) => f.editor_type === "figma")?.target);
const figjamName = opt("figjam", files.find((f) => f.editor_type === "figjam")?.target);
const sameName = files.filter((f) => f.file === files.find((g) => g.editor_type === "figma")?.file).length > 1;
if (sameName) {
  const amb = await call("select_file", { file: files.find((f) => f.editor_type === "figma").file });
  check("ambiguous bare name -> error asking for the type", !amb.ok && /add the type/.test(amb.text), amb.text);
}
check("design file connected", Boolean(designName), designName);

if (files.length > 1) {
  const unsel = await call("list_pages");
  check("several files + no selection -> error naming the files", !unsel.ok && /Several Figma files/.test(unsel.text), unsel.text);
}
const sel = await call("select_file", { file: designName });
check("select_file design", sel.ok && sel.data?.editor_type === "figma", sel.text);

// --- fonts and styles (read-only) -------------------------------------------
const fonts = await call("list_fonts", { family: FAMILY });
const fam = fonts.data?.families?.find((f) => f.family === FAMILY);
const wanted = ["Light", "Book", "Medium", "Demi", "Bold"];
check(`list_fonts: ${FAMILY} ${wanted.join("/")}`, fam && wanted.every((w) => fam.styles.includes(w)), fam ? fam.styles.join(", ") : fonts.text);

const styles = await call("list_text_styles", { prefix: STYLE_PREFIX });
check(`list_text_styles ${STYLE_PREFIX}*`, styles.ok && styles.data.length > 0, Array.isArray(styles.data) ? styles.data.map((s) => `${s.name}=${s.font} ${s.size}`).join("; ") : styles.text);
const styleList = Array.isArray(styles.data) ? styles.data : [];
const h1 = styleList.find((s) => /H1$/.test(s.name)) ?? styleList[0];
const body = styleList.find((s) => /Body$/.test(s.name)) ?? styleList[0];

const cols = await call("list_variable_collections");
info("variable collections", cols.text.replace(/\s+/g, " "));
const pages = await call("list_pages");
const pageList = Array.isArray(pages.data) ? pages.data : [];
const current = pageList.find((p) => p.current);
check("list_pages", pageList.length > 0, pageList.map((p) => `${p.name}${p.current ? "*" : ""}`).join(", "));

if (READ_ONLY) {
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASS (read-only)");
  await client.close();
  process.exit(failures ? 1 : 0);
}

// --- writes on throwaway nodes ----------------------------------------------
const created = { design: [], figjam: [] };
let tempStyle = false;
try {
  const frame = await call("create_frame", { x: -20000, y: -20000, width: 595, height: 842, name: "smoke-cc-frame" });
  check("create_frame (A4 probe)", frame.ok, frame.text);
  const frameId = frame.data?.id;
  created.design.push(frameId);

  const t1 = await call("create_text", { x: 40, y: 40, content: "Futura through the bridge", text_style: h1.name, parent_id: frameId, name: "smoke-cc-h1" });
  check(`create_text with text_style ${h1.name}`, t1.ok && t1.data?.font?.family === FAMILY && t1.data?.text_style === h1.name, t1.text);

  const t2 = await call("create_text", { x: 40, y: 120, content: "Book 12 direct", font_family: FAMILY, font_style: "Book", font_size: 12, parent_id: frameId, name: "smoke-cc-book" });
  check("create_text Futura PT Book directly", t2.ok && t2.data?.font?.style === "Book", t2.text);

  const t3 = await call("create_text", { x: 40, y: 160, content: "x", font_family: FAMILY, font_style: "Regular", parent_id: frameId, name: "smoke-cc-bad" });
  check("missing style -> error, no Inter fallback", !t3.ok && /Installed styles of/.test(t3.text), t3.text);

  const cs = await call("create_text_style", { name: "Smoke/CC temp", font_family: FAMILY, font_style: "Light", font_size: 12, line_height: "140%", letter_spacing: "2%" });
  tempStyle = cs.ok;
  check("create_text_style (new)", cs.ok && cs.data?.created === true && cs.data?.font === `${FAMILY} Light` && cs.data?.line_height === "140%", cs.text);
  const cs2 = await call("create_text_style", { name: "Smoke/CC temp", font_style: "Medium", font_size: 14 });
  check("create_text_style (update)", cs2.ok && cs2.data?.created === false && cs2.data?.font === `${FAMILY} Medium` && cs2.data?.size === 14, cs2.text);

  const ap = await call("apply_text_style", { node_ids: [t2.data?.id], style: "Smoke/CC temp" });
  check("apply_text_style on TEXT", ap.ok && ap.data?.applied_count === 1, ap.text);
  const apd = await call("apply_text_style", { node_ids: [frameId], style: body.name, descendants: true });
  check(`apply_text_style ${body.name} to frame descendants`, apd.ok && apd.data?.applied_count === 2, apd.text);
  const apr = await call("apply_text_style", { node_ids: [t1.data?.id], style: h1.name, range: { start: 0, end: 6 } });
  check("apply_text_style range", apr.ok && apr.data?.applied_count === 1, apr.text);

  const verify = await call("use_figma", {
    code: `const t = await figma.getNodeByIdAsync(${JSON.stringify(t2.data?.id)});
      const s = await figma.getStyleByIdAsync(t.textStyleId);
      return { style: s && s.name, font: t.fontName };`,
  });
  check("text node carries the style", verify.ok && verify.data?.result?.style === body.name, verify.text);

  // variables: one COLOR from a semantic collection on the fill, one FLOAT on padding
  const vars = await call("list_variables", { limit: 200 });
  const vlist = Array.isArray(vars.data) ? vars.data : vars.data?.variables ?? [];
  const color = vlist.find((v) => v.type === "COLOR" && /semantic/i.test(v.collection ?? v.collection_name ?? "")) ?? vlist.find((v) => v.type === "COLOR");
  const space = vlist.find((v) => v.type === "FLOAT" && /spac/i.test((v.collection ?? v.collection_name ?? "") + v.name)) ?? vlist.find((v) => v.type === "FLOAT");
  info("variables picked", `${color?.name} (${color?.id}) / ${space?.name} (${space?.id})`);
  const al = await call("set_auto_layout", { node_id: frameId, direction: "VERTICAL", item_spacing: 8 });
  check("set_auto_layout on probe", al.ok, al.text);
  const b1 = await call("bind_variable", { node_id: frameId, field: "fills", variable_id: color?.id });
  check(`bind_variable fills <- ${color?.name}`, b1.ok, b1.text);
  const b2 = await call("bind_variable", { node_id: frameId, field: "padding", variable_id: space?.id });
  check(`bind_variable padding <- ${space?.name}`, b2.ok, b2.text);
  const defs = await call("get_variable_defs", { node_id: frameId });
  check("get_variable_defs sees both", defs.ok && defs.text.includes(color?.name ?? "§") && defs.text.includes(space?.name ?? "§"), defs.text);

  const shot = await call("get_screenshot", { node_ids: [frameId], scale: 1 });
  info("screenshot", saveShot("design-probe", shot) ?? shot.text);

  // move_to_page: to another page and back
  const other = pageList.find((p) => !p.current);
  if (other) {
    const mv = await call("move_to_page", { node_ids: [frameId], page_name: other.name });
    const where = await call("use_figma", { code: `const n = await figma.getNodeByIdAsync(${JSON.stringify(frameId)}); let p = n; while (p && p.type !== 'PAGE') p = p.parent; return { page: p && p.name, x: n.x, y: n.y, current: figma.currentPage.name };` });
    check(`move_to_page -> ${other.name}`, mv.ok && where.data?.result?.page === other.name && where.data?.result?.x === -20000 && where.data?.result?.current === current?.name, `${mv.text} | ${where.text}`);
    const back = await call("move_to_page", { node_ids: [frameId], page_name: current.name, x: -20000, y: -20000 });
    check("move_to_page back with x,y", back.ok, back.text);
  } else {
    info("move_to_page", "skipped: the file has one page");
  }

  // --- FigJam -> design --------------------------------------------------
  if (!figjamName) {
    info("FigJam transfer", "skipped: no FigJam board connected (open the plugin in a FigJam file)");
  } else {
    await call("select_file", { file: figjamName });
    const draw2 = await call("use_figma", {
      code: `
        const mk = async (txt, x) => {
          const s = figma.createShapeWithText();
          s.shapeType = 'ROUNDED_RECTANGLE';
          await figma.loadFontAsync(s.text.fontName);
          s.text.characters = txt;
          s.resize(200, 100);
          s.name = 'smoke-cc-shape';
          return s;
        };
        const sec = figma.createSection();
        sec.name = 'smoke-cc-section';
        sec.x = -20040; sec.y = -20040; sec.resizeWithoutConstraints(600, 460);
        const a = await mk('Brief', 0), b = await mk('Design', 320);
        const c = figma.createConnector();
        c.name = 'smoke-cc-connector';
        c.connectorStart = { endpointNodeId: a.id, magnet: 'AUTO' };
        c.connectorEnd = { endpointNodeId: b.id, magnet: 'AUTO' };
        const st = figma.createSticky();
        st.name = 'smoke-cc-sticky';
        await figma.loadFontAsync(st.text.fontName);
        st.text.characters = 'Left note';
        for (const n of [a, b, c, st]) sec.appendChild(n);
        // inside a section x/y are relative to it
        a.x = 40; a.y = 50; b.x = 360; b.y = 50; st.x = 40; st.y = 180;
        return { section: sec.id, editor: figma.editorType, fonts: a.text.fontName,
          section_size: [sec.width, sec.height] };
      `,
    });
    const fjs = await call("list_text_styles", {});
    check("text style tools in FigJam -> clear error", !fjs.ok && /only in Figma design files/.test(fjs.text), fjs.text);
    check("draw test diagram in FigJam", draw2.ok && draw2.data?.result?.editor === "figjam", draw2.text);
    const sectionId = draw2.data?.result?.section;
    if (sectionId) created.figjam.push(sectionId);
    info("FigJam text font", JSON.stringify(draw2.data?.result?.fonts));
    const jshot = await call("get_screenshot", { node_ids: [sectionId] });
    info("figjam screenshot", saveShot("figjam-source", jshot) ?? jshot.text);
    await call("select_file", { file: designName });

    const tr1 = await call("transfer_nodes", { from_file: figjamName, node_ids: [sectionId], to_file: designName, parent_id: frameId, text: "outline" });
    check("transfer_nodes outline", tr1.ok && tr1.data?.to?.created?.length === 1, tr1.text);
    const tr2 = await call("transfer_nodes", { from_file: figjamName, node_ids: [sectionId], to_file: designName, parent_id: frameId, text: "editable", text_style: body.name, scale: 0.5 });
    check(`transfer_nodes editable + ${body.name}, scale 0.5`, tr2.ok && tr2.data?.to?.text_nodes >= 2 && tr2.data?.to?.text_styled === tr2.data?.to?.text_nodes && Math.abs(tr2.data?.to?.created?.[0]?.width * 2 - tr1.data?.to?.created?.[0]?.width) <= 2, tr2.text);
    // anchors: the same labels without and with a smaller style must share
    // their centre (shape labels) or their top-left (sticky text)
    const tr3 = await call("transfer_nodes", { from_file: figjamName, node_ids: [sectionId], to_file: designName, parent_id: frameId, text: "editable" });
    const tr4 = await call("transfer_nodes", { from_file: figjamName, node_ids: [sectionId], to_file: designName, parent_id: frameId, text: "editable", text_style: body.name });
    info("text anchors", JSON.stringify(tr4.data?.to?.text_anchors));
    const boxes = await call("use_figma", {
      code: `
        const read = async (id) => {
          const f = await figma.getNodeByIdAsync(id);
          const fx = f.absoluteTransform[0][2], fy = f.absoluteTransform[1][2];
          const out = {};
          for (const t of f.findAllWithCriteria({ types: ['TEXT'] })) {
            out[t.characters.trim()] = { x: t.absoluteTransform[0][2] - fx, y: t.absoluteTransform[1][2] - fy, w: t.width, h: t.height, size: t.fontSize };
          }
          return out;
        };
        return { plain: await read(${JSON.stringify(tr3.data?.to?.created?.[0]?.id)}), styled: await read(${JSON.stringify(tr4.data?.to?.created?.[0]?.id)}) };
      `,
    });
    const P = boxes.data?.result?.plain ?? {}, S = boxes.data?.result?.styled ?? {};
    info("texts in the copy", Object.keys(S).map((k) => JSON.stringify(k)).join(", "));
    const near = (a, b) => Math.abs(a - b) <= 1.5;
    for (const label of ["Brief", "Design"]) {
      const p = P[label], q = S[label];
      check(`anchor: '${label}' stays centred after restyle`, p && q && q.size !== p.size && near(p.x + p.w / 2, q.x + q.w / 2) && near(p.y + p.h / 2, q.y + q.h / 2), JSON.stringify({ p, q }));
    }
    const sp = P["Left note"], sq = S["Left note"];
    check("anchor: sticky text keeps its top-left", sp && sq && near(sp.x, sq.x) && near(sp.y, sq.y), JSON.stringify({ sp, sq }));
    const tshot = await call("get_screenshot", { node_ids: [tr4.data?.to?.created?.[0]?.id], scale: 1 });
    info("design after transfer", saveShot("design-after-transfer", tshot) ?? tshot.text);
  }
} catch (err) {
  check("no exception", false, err?.stack ?? err);
} finally {
  // cleanup in both files, whatever happened above
  if (created.figjam.length && figjamName) {
    await call("select_file", { file: figjamName });
    const d = await call("delete_nodes", { node_ids: created.figjam });
    check("cleanup FigJam", d.ok, d.text);
  }
  await call("select_file", { file: designName });
  const sweep = await call("use_figma", {
    code: `
      const gone = [];
      for (const p of figma.root.children) {
        await p.loadAsync();
        for (const n of p.findAll(n => n.name.indexOf('smoke-cc-') === 0 && n.parent && n.parent.type === 'PAGE')) { gone.push(n.id); n.remove(); }
      }
      const st = (await figma.getLocalTextStylesAsync()).filter(s => s.name === 'Smoke/CC temp');
      for (const s of st) s.remove();
      return { removed_nodes: gone.length, removed_styles: st.length };
    `,
  });
  check("cleanup design file", sweep.ok, sweep.text);
  await call("select_file", { file: null });
}

console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
await client.close();
process.exit(failures ? 1 : 0);
