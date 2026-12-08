import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { PRELUDE, nodeIdArg } from "./snippets.js";

// Component property definitions (TEXT, BOOLEAN, INSTANCE_SWAP) and binding
// layers to them. Variant properties come from combine_as_variants.

// Resolve `owner` (component or component set; a variant resolves to its
// set) and helpers to find a property by key or name.
const OWNER = (id: string) => `
  let owner = await figma.getNodeByIdAsync(${J(id)});
  if (!owner) throw new Error('Node not found: ' + ${J(id)});
  if (owner.type === 'COMPONENT' && owner.parent && owner.parent.type === 'COMPONENT_SET') owner = owner.parent;
  if (owner.type !== 'COMPONENT' && owner.type !== 'COMPONENT_SET') throw new Error('Not a component or component set: ' + owner.type + '. Turn it into one with create_component.');
  const __defs = () => owner.componentPropertyDefinitions;
  const __findProp = (ref) => {
    const defs = __defs();
    if (defs[ref]) return ref;
    const hit = Object.keys(defs).find(k => k.split('#')[0] === ref);
    if (!hit) throw new Error('Property not found: ' + ref + '. Properties: ' + Object.keys(defs).map(k => k.split('#')[0] + ' (' + defs[k].type + ')').join(', '));
    return hit;
  };
  const __summary = () => Object.entries(__defs()).map(([k, v]) => ({ key: k, name: k.split('#')[0], type: v.type, default: v.defaultValue }));
`;

export function registerComponentPropertyTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);
  const run = async (body: string) => ok(await exec(`${PRELUDE}\n${body}`));

  server.registerTool(
    "add_component_property",
    {
      title: "Add a component property",
      description:
        "Add a TEXT, BOOLEAN or INSTANCE_SWAP property to a component or component set; returns the property key. Then bind layers with bind_component_property.",
      inputSchema: {
        component_id: nodeIdArg.describe("Component or component set id."),
        name: z.string().min(1),
        type: z.enum(["TEXT", "BOOLEAN", "INSTANCE_SWAP"]),
        default: z
          .union([z.string(), z.boolean()])
          .describe("TEXT: string; BOOLEAN: true/false; INSTANCE_SWAP: component id."),
        preferred_component_ids: z
          .array(z.string().min(1))
          .optional()
          .describe("INSTANCE_SWAP only: components offered in the swap menu."),
      },
    },
    async ({ component_id, name, type, default: def, preferred_component_ids }) => {
      try {
        return await run(`
          ${OWNER(component_id)}
          const type = ${J(type)};
          let def = ${J(def)};
          const opts = {};
          if (type === 'BOOLEAN') def = def === true || def === 'true';
          if (type === 'TEXT') def = String(def);
          if (type === 'INSTANCE_SWAP') {
            const c = await figma.getNodeByIdAsync(String(def));
            if (!c || c.type !== 'COMPONENT') throw new Error('INSTANCE_SWAP default must be a component id, got ' + (c ? c.type : 'nothing') + ' for ' + def);
            def = c.id;
            const pref = ${J(preferred_component_ids ?? [])};
            if (pref.length) {
              opts.preferredValues = [];
              for (const id of pref) {
                const p = await figma.getNodeByIdAsync(id);
                if (!p || (p.type !== 'COMPONENT' && p.type !== 'COMPONENT_SET')) throw new Error('Preferred value is not a component: ' + id);
                opts.preferredValues.push({ type: p.type, key: p.key });
              }
            }
          }
          const key = Object.keys(opts).length ? owner.addComponentProperty(${J(name)}, type, def, opts) : owner.addComponentProperty(${J(name)}, type, def);
          return { component: owner.name, key, properties: __summary() };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "edit_component_property",
    {
      title: "Edit a component property",
      description: "Rename a component property and/or change its default. Property by key or by name; bindings keep working.",
      inputSchema: {
        component_id: nodeIdArg,
        property: z.string().min(1).describe("Property key (Name#1:2) or name."),
        new_name: z.string().min(1).optional(),
        default: z.union([z.string(), z.boolean()]).optional(),
      },
    },
    async ({ component_id, property, new_name, default: def }) => {
      try {
        if (new_name === undefined && def === undefined) throw new Error("Give new_name and/or default.");
        return await run(`
          ${OWNER(component_id)}
          const key = __findProp(${J(property)});
          const type = __defs()[key].type;
          const patch = {};
          if (${J(new_name ?? null)} !== null) patch.name = ${J(new_name ?? "")};
          let def = ${J(def ?? null)};
          if (def !== null) patch.defaultValue = type === 'BOOLEAN' ? (def === true || def === 'true') : String(def);
          const newKey = owner.editComponentProperty(key, patch);
          return { component: owner.name, key: newKey, properties: __summary() };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "delete_component_property",
    {
      title: "Delete a component property",
      description: "Remove a TEXT, BOOLEAN or INSTANCE_SWAP property (by key or name) from a component or component set.",
      inputSchema: {
        component_id: nodeIdArg,
        property: z.string().min(1),
      },
    },
    async ({ component_id, property }) => {
      try {
        return await run(`
          ${OWNER(component_id)}
          const key = __findProp(${J(property)});
          if (__defs()[key].type === 'VARIANT') throw new Error('Variant properties come from the variants themselves; rename or remove variants instead.');
          owner.deleteComponentProperty(key);
          return { component: owner.name, deleted: key, properties: __summary() };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "bind_component_property",
    {
      title: "Bind a layer to a component property",
      description:
        "Wire a layer inside the component to a property: TEXT -> a text layer's characters, BOOLEAN -> any layer's visibility, INSTANCE_SWAP -> a nested instance.",
      inputSchema: {
        component_id: nodeIdArg,
        property: z.string().min(1).describe("Property key or name."),
        layer_id: nodeIdArg.describe("Layer inside the component (or inside a variant of the set)."),
      },
    },
    async ({ component_id, property, layer_id }) => {
      try {
        return await run(`
          ${OWNER(component_id)}
          const key = __findProp(${J(property)});
          const type = __defs()[key].type;
          const layer = await figma.getNodeByIdAsync(${J(layer_id)});
          if (!layer) throw new Error('Layer not found: ' + ${J(layer_id)});
          let p = layer.parent, inside = false;
          while (p) { if (p.id === owner.id) { inside = true; break; } p = p.parent; }
          if (!inside) throw new Error('Layer ' + layer.name + ' is not inside ' + owner.name + '.');
          const field = { TEXT: 'characters', BOOLEAN: 'visible', INSTANCE_SWAP: 'mainComponent' }[type];
          if (!field) throw new Error('Cannot bind a ' + type + ' property; TEXT, BOOLEAN and INSTANCE_SWAP can be bound.');
          if (type === 'TEXT' && layer.type !== 'TEXT') throw new Error('TEXT properties bind to text layers; ' + layer.name + ' is ' + layer.type + '. BOOLEAN binds any layer, INSTANCE_SWAP binds instances.');
          if (type === 'INSTANCE_SWAP' && layer.type !== 'INSTANCE') throw new Error('INSTANCE_SWAP properties bind to instances; ' + layer.name + ' is ' + layer.type + '.');
          if (type === 'TEXT') await figma.loadFontAsync(layer.fontName === figma.mixed ? layer.getRangeFontName(0, 1) : layer.fontName);
          layer.componentPropertyReferences = { ...(layer.componentPropertyReferences || {}), [field]: key };
          return { layer: layer.name, bound: { [field]: key } };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
