import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { PRELUDE, nodeIdArg } from "./snippets.js";

// Instance overrides: read what an instance changes against its main
// component, and copy those changes onto other instances. Layers are matched
// by their path inside the instance ("Row/Label#2" = second "Label" in "Row").

const HELPERS = `
  const __path = (root, node) => {
    const parts = [];
    let n = node;
    while (n && n.id !== root.id) {
      const p = n.parent;
      const same = p && 'children' in p ? p.children.filter(c => c.name === n.name) : [n];
      const i = same.indexOf(n);
      parts.unshift(i > 0 ? n.name + '#' + (i + 1) : n.name);
      n = p;
    }
    return parts.join('/');
  };
  const __byPath = (root, path) => {
    if (!path) return root;
    let n = root;
    for (const part of path.split('/')) {
      const m = part.match(/^(.*)#(\\d+)$/);
      const name = m ? m[1] : part, idx = m ? Number(m[2]) - 1 : 0;
      if (!n || !('children' in n)) return null;
      n = n.children.filter(c => c.name === name)[idx] || null;
    }
    return n;
  };
  const __hex = (paints) => Array.isArray(paints) ? paints.map(p => p.type === 'SOLID' ? __toHex({ ...p.color, a: p.opacity ?? 1 }) : p.type.toLowerCase()) : 'mixed';
  const __instance = async (id) => {
    const n = await figma.getNodeByIdAsync(id);
    if (!n) throw new Error('Node not found: ' + id);
    if (n.type !== 'INSTANCE') throw new Error(n.name + ' is a ' + n.type + ', not an instance.');
    return n;
  };
  // Sublayers of an instance ("I12:3;4:5") are not found by getNodeByIdAsync.
  const __sub = async (inst, id) => {
    if (id === inst.id) return inst;
    const hit = inst.findOne(x => x.id === id);
    if (hit) return hit;
    try { return await figma.getNodeByIdAsync(id); } catch (e) { return null; }
  };
  const __props = (inst) => {
    const out = {};
    for (const [k, v] of Object.entries(inst.componentProperties || {})) out[k.split('#')[0]] = v.value;
    return out;
  };
`;

// Fields copied layer by layer; the rest are reported as skipped.
const COPYABLE = ["characters", "fills", "strokes", "effects", "visible", "opacity", "fontName", "fontSize", "cornerRadius", "textStyleId", "fillStyleId", "strokeStyleId", "effectStyleId", "mainComponent"];

export function registerOverrideTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);

  server.registerTool(
    "get_instance_overrides",
    {
      title: "Read an instance's overrides",
      description:
        "What an instance changes against its main component: component property values and each overridden layer (path inside the instance, fields, current text/visibility/fills/nested component).",
      inputSchema: { node_id: nodeIdArg },
    },
    async ({ node_id }) => {
      try {
        return ok(
          await exec(`${PRELUDE}${HELPERS}
            const inst = await __instance(${J(node_id)});
            const main = await inst.getMainComponentAsync();
            const layers = [];
            for (const o of inst.overrides) {
              const n = await __sub(inst, o.id);
              if (!n) continue;
              const v = {};
              if (o.overriddenFields.includes('characters') && n.type === 'TEXT') v.characters = n.characters;
              if (o.overriddenFields.includes('visible')) v.visible = n.visible;
              if (o.overriddenFields.includes('fills') && 'fills' in n) v.fills = __hex(n.fills);
              if (n.type === 'INSTANCE' && o.overriddenFields.includes('mainComponent')) { const mc = await n.getMainComponentAsync(); v.component = mc ? mc.name : null; }
              layers.push({ path: __path(inst, n) || '(instance)', type: n.type, fields: o.overriddenFields, values: Object.keys(v).length ? v : undefined });
            }
            return { instance: inst.name, component: main ? main.name : null, properties: __props(inst), overridden_layers: layers };
          `),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "copy_instance_overrides",
    {
      title: "Copy overrides to other instances",
      description:
        "Apply one instance's component properties and layer overrides to target instances, matching layers by path. Targets of another component are skipped unless swap is true.",
      inputSchema: {
        source_id: nodeIdArg.describe("Instance to copy from."),
        target_ids: z.array(z.string().min(1)).min(1).max(200),
        swap: z.boolean().optional().default(false).describe("Swap targets of another component to the source's component first."),
      },
    },
    async ({ source_id, target_ids, swap }) => {
      try {
        return ok(
          await exec(
            `${PRELUDE}${HELPERS}
            const src = await __instance(${J(source_id)});
            const main = await src.getMainComponentAsync();
            const COPY = ${J(COPYABLE)};
            const results = [];
            for (const tid of ${J(target_ids)}) {
              const r = { target: tid, applied: [], skipped: [] };
              try {
                const t = await __instance(tid);
                r.target = t.name + ' ' + t.id;
                const tm = await t.getMainComponentAsync();
                if (main && tm && tm.id !== main.id) {
                  if (!${J(swap)}) { r.skipped.push({ layer: '(instance)', reason: 'instance of ' + tm.name + ', source is ' + main.name + ' (swap: true to swap)' }); results.push(r); continue; }
                  t.swapComponent(main);
                  r.applied.push('(instance): swapped to ' + main.name);
                }
                // component properties by name
                const want = src.componentProperties || {};
                const have = t.componentProperties || {};
                const props = {};
                for (const [k, v] of Object.entries(want)) {
                  const name = k.split('#')[0];
                  const key = Object.keys(have).find(h => h.split('#')[0] === name);
                  if (key) props[key] = v.value; else r.skipped.push({ layer: '(properties)', reason: 'no property ' + name });
                }
                if (Object.keys(props).length) { t.setProperties(props); r.applied.push('(properties): ' + Object.keys(props).map(k => k.split('#')[0]).join(', ')); }
                // layer overrides
                for (const o of src.overrides) {
                  const sn = await __sub(src, o.id);
                  if (!sn) continue;
                  const path = __path(src, sn);
                  const tn = __byPath(t, path);
                  if (!tn) { r.skipped.push({ layer: path, reason: 'no matching layer' }); continue; }
                  const done = [];
                  for (const f of o.overriddenFields) {
                    if (!COPY.includes(f)) continue;
                    try {
                      if (f === 'characters' && sn.type === 'TEXT' && tn.type === 'TEXT') {
                        const fonts = sn.characters.length ? sn.getRangeAllFontNames(0, sn.characters.length) : [];
                        for (const fn of [...fonts, ...(tn.characters.length ? tn.getRangeAllFontNames(0, tn.characters.length) : [])]) await figma.loadFontAsync(fn);
                        tn.characters = sn.characters;
                      } else if (f === 'fontName' && sn.fontName !== figma.mixed) { await figma.loadFontAsync(sn.fontName); tn.fontName = sn.fontName; }
                      else if (f === 'textStyleId') await tn.setTextStyleIdAsync(sn.textStyleId);
                      else if (f === 'fillStyleId') await tn.setFillStyleIdAsync(sn.fillStyleId);
                      else if (f === 'strokeStyleId') await tn.setStrokeStyleIdAsync(sn.strokeStyleId);
                      else if (f === 'effectStyleId') await tn.setEffectStyleIdAsync(sn.effectStyleId);
                      else if (f === 'mainComponent' && sn.type === 'INSTANCE' && tn.type === 'INSTANCE') { const mc = await sn.getMainComponentAsync(); if (mc) tn.swapComponent(mc); }
                      else if (f in sn && sn[f] !== figma.mixed) tn[f] = sn[f];
                      else continue;
                      done.push(f);
                    } catch (e) { r.skipped.push({ layer: path, reason: f + ': ' + String(e && e.message || e).slice(0, 100) }); }
                  }
                  // styledTextSegments always rides along with characters.
                  const rest = o.overriddenFields.filter(f => !COPY.includes(f) && !(f === 'styledTextSegments' && done.includes('characters')));
                  if (done.length) r.applied.push((path || '(instance)') + ': ' + done.join(', '));
                  if (rest.length) r.skipped.push({ layer: path || '(instance)', reason: 'not copied: ' + rest.join(', ') });
                }
              } catch (e) {
                r.skipped.push({ layer: '(instance)', reason: String(e && e.message || e) });
              }
              if (!r.skipped.length) delete r.skipped;
              results.push(r);
            }
            return { source: src.name, targets: results };
          `,
            120_000,
          ),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
