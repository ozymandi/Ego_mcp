import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { PRELUDE, nodeIdArg } from "./snippets.js";

// Prototype interactions in a compact form that local models can write, and
// flow starting points. Converted to Figma Reaction objects here (pure and
// testable); destinations are resolved in the plugin.

export const compactReaction = z.object({
  trigger: z.enum(["click", "hover", "press", "drag", "after_delay"]),
  delay_ms: z.number().min(0).optional().describe("after_delay only."),
  action: z.enum(["navigate", "overlay", "swap_overlay", "close_overlay", "back", "scroll_to", "url"]),
  destination: z.string().optional().describe("Node id or exact name of a top-level frame (scroll_to: any layer in the frame)."),
  url: z.string().optional().describe("url action only."),
  transition: z
    .enum(["instant", "dissolve", "smart_animate", "move_in", "move_out", "push", "slide_in", "slide_out"])
    .optional()
    .describe("Default instant."),
  direction: z.enum(["LEFT", "RIGHT", "TOP", "BOTTOM"]).optional().describe("move/push/slide transitions (default LEFT)."),
  duration_ms: z.number().min(0).max(10000).optional().describe("Default 300."),
  easing: z.enum(["EASE_IN", "EASE_OUT", "EASE_IN_AND_OUT", "LINEAR", "GENTLE", "QUICK", "BOUNCY", "SLOW"]).optional(),
});
export type CompactReaction = z.infer<typeof compactReaction>;

const TRIGGER: Record<string, string> = { click: "ON_CLICK", hover: "ON_HOVER", press: "ON_PRESS", drag: "ON_DRAG" };
const NAVIGATION: Record<string, string> = { navigate: "NAVIGATE", overlay: "OVERLAY", swap_overlay: "SWAP", scroll_to: "SCROLL_TO" };
const DIRECTIONAL = new Set(["move_in", "move_out", "push", "slide_in", "slide_out"]);

/** Compact form -> Figma Reaction; destinationId is filled in by the plugin. */
export function toReaction(c: CompactReaction): Record<string, unknown> {
  const trigger =
    c.trigger === "after_delay"
      ? { type: "AFTER_TIMEOUT", timeout: (c.delay_ms ?? 800) / 1000 }
      : { type: TRIGGER[c.trigger] };
  let action: Record<string, unknown>;
  if (c.action === "back") action = { type: "BACK" };
  else if (c.action === "close_overlay") action = { type: "CLOSE" };
  else if (c.action === "url") {
    if (!c.url) throw new Error("The url action needs url.");
    action = { type: "URL", url: c.url };
  } else {
    if (!c.destination) throw new Error(`The ${c.action} action needs destination.`);
    const t = c.transition ?? "instant";
    let transition: Record<string, unknown> | null = null;
    if (t !== "instant") {
      const easing = { type: c.easing ?? "EASE_OUT" };
      const duration = (c.duration_ms ?? 300) / 1000;
      transition = DIRECTIONAL.has(t)
        ? { type: t.toUpperCase(), direction: c.direction ?? "LEFT", matchLayers: false, easing, duration }
        : { type: t.toUpperCase(), easing, duration };
    }
    action = { type: "NODE", destinationId: c.destination, navigation: NAVIGATION[c.action], transition };
  }
  return { trigger, actions: [action] };
}

/** Figma Reaction -> compact form, or null when it does not fit the compact form. */
export function fromReaction(r: Record<string, any>, nameOf: (id: string) => string | undefined = () => undefined): CompactReaction | null {
  const actions = r.actions ?? (r.action ? [r.action] : []);
  if (actions.length !== 1 || !r.trigger) return null;
  const a = actions[0];
  const t = r.trigger;
  const trig = Object.entries(TRIGGER).find(([, v]) => v === t.type)?.[0];
  const out: Record<string, unknown> = {};
  if (t.type === "AFTER_TIMEOUT") {
    out.trigger = "after_delay";
    out.delay_ms = Math.round(t.timeout * 1000);
  } else if (trig) out.trigger = trig;
  else return null;
  if (a.type === "BACK") out.action = "back";
  else if (a.type === "CLOSE") out.action = "close_overlay";
  else if (a.type === "URL") {
    out.action = "url";
    out.url = a.url;
  } else if (a.type === "NODE") {
    const act = Object.entries(NAVIGATION).find(([, v]) => v === a.navigation)?.[0];
    if (!act || !a.destinationId) return null;
    out.action = act;
    out.destination = nameOf(a.destinationId) ?? a.destinationId;
    const tr = a.transition;
    if (!tr) out.transition = "instant";
    else {
      out.transition = String(tr.type).toLowerCase();
      if (tr.direction) out.direction = tr.direction;
      out.duration_ms = Math.round(tr.duration * 1000);
      if (tr.easing?.type && tr.easing.type !== "EASE_OUT") out.easing = tr.easing.type;
    }
  } else return null;
  return compactReaction.parse(out);
}

// Plugin-side: resolve destination ids/names; run per node.
const RESOLVE = `
  const __page = (n) => { let p = n; while (p && p.type !== 'PAGE') p = p.parent; return p; };
  const __topFrame = (n) => { let p = n; while (p && p.parent && p.parent.type !== 'PAGE') p = p.parent; return p; };
  const __dest = async (ref, page, kind, src) => {
    let d = await figma.getNodeByIdAsync(ref).catch(() => null);
    if (!d) d = page.children.find(c => c.name === ref) || null;
    if (!d && kind === 'SCROLL_TO') d = __topFrame(src).findOne(c => c.name === ref);
    if (!d) throw new Error('Destination not found: ' + ref + '. Top-level frames on this page: ' + page.children.filter(c => c.type === 'FRAME').map(c => c.name).slice(0, 30).join(', '));
    if (__page(d) !== page) throw new Error('Destination ' + d.name + ' is on another page; prototypes link within one page.');
    if (kind === 'SCROLL_TO') { if (__topFrame(d) !== __topFrame(src)) throw new Error('scroll_to needs a layer inside the same top-level frame.'); }
    else if (d.parent !== page) throw new Error('Destination ' + d.name + ' is a nested layer; destinations must be top-level frames on the same page.');
    return d.id;
  };
`;

export function registerPrototypeTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);
  const run = async (body: string) => ok(await exec(`${PRELUDE}\n${body}`));

  server.registerTool(
    "set_reactions",
    {
      title: "Set prototype interactions",
      description:
        "Interactions on a node: trigger (click, hover, press, drag, after_delay) -> action (navigate, overlay, swap_overlay, close_overlay, back, scroll_to, url) with a transition. mode replace (default) or add.",
      inputSchema: {
        node_id: nodeIdArg,
        reactions: z.array(compactReaction).describe("[] with mode replace removes all."),
        mode: z.enum(["replace", "add"]).optional().default("replace"),
      },
    },
    async ({ node_id, reactions, mode }) => {
      try {
        const built = reactions.map(toReaction);
        return await run(`
          ${RESOLVE}
          const [n] = await __nodes([${J(node_id)}]);
          if (!('setReactionsAsync' in n)) throw new Error('A ' + n.type + ' cannot have interactions.');
          const page = __page(n);
          const list = ${J(built)};
          for (const r of list) for (const a of r.actions) if (a.type === 'NODE') a.destinationId = await __dest(a.destinationId, page, a.navigation, n);
          const next = ${J(mode)} === 'add' ? [...n.reactions, ...list] : list;
          await n.setReactionsAsync(next);
          return { node: n.name, reactions: n.reactions.length };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "get_reactions",
    {
      title: "Read prototype interactions",
      description:
        "Interactions of a node, or of every node under a frame (scope children), in the compact form set_reactions accepts; ones it cannot express are returned raw.",
      inputSchema: {
        node_id: nodeIdArg,
        scope: z.enum(["node", "children"]).optional().default("node"),
      },
    },
    async ({ node_id, scope }) => {
      try {
        const data = (await exec(`${PRELUDE}
          const [root] = await __nodes([${J(node_id)}]);
          const nodes = ${J(scope)} === 'children' && 'findAll' in root ? [root, ...root.findAll(x => 'reactions' in x && x.reactions.length > 0)] : [root];
          const names = {};
          const out = [];
          for (const n of nodes) {
            if (!('reactions' in n) || !n.reactions.length) continue;
            for (const r of n.reactions) for (const a of (r.actions || (r.action ? [r.action] : []))) {
              if (a && a.destinationId && !names[a.destinationId]) { const d = await figma.getNodeByIdAsync(a.destinationId); names[a.destinationId] = d ? d.name : undefined; }
            }
            out.push({ id: n.id, name: n.name, reactions: n.reactions });
          }
          return { nodes: out, names };
        `)) as { nodes: { id: string; name: string; reactions: Record<string, unknown>[] }[]; names: Record<string, string> };
        const nameOf = (id: string) => data.names[id];
        return ok({
          nodes: data.nodes.map((n) => ({
            id: n.id,
            name: n.name,
            reactions: n.reactions.map((r) => fromReaction(r, nameOf) ?? { raw: r }),
          })),
        });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_flow_starting_points",
    {
      title: "Set prototype flows",
      description: "Named prototype flows of the current page (name + starting top-level frame), replacing the existing list.",
      inputSchema: {
        flows: z
          .array(z.object({ name: z.string().min(1), frame: z.string().min(1).describe("Frame id or exact name.") }))
          .describe("[] removes all flows."),
      },
    },
    async ({ flows }) => {
      try {
        return await run(`
          const page = figma.currentPage;
          const out = [];
          for (const f of ${J(flows)}) {
            let d = await figma.getNodeByIdAsync(f.frame).catch(() => null);
            if (!d) d = page.children.find(c => c.name === f.frame) || null;
            if (!d || d.parent !== page) throw new Error('Flow start must be a top-level frame on the current page: ' + f.frame);
            out.push({ nodeId: d.id, name: f.name });
          }
          page.flowStartingPoints = out;
          return { page: page.name, flows: out.map(f => f.name) };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
