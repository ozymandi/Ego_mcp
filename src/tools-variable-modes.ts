import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";
import { PRELUDE, nodeIdsArg } from "./snippets.js";

// Variable modes (themes), explicit modes on frames, and variables from team
// libraries. Library access needs "permissions": ["teamlibrary"] in the
// plugin manifest; a plugin started from an older manifest lacks it.

const COLLECTION = (ref: string) => `
  const __cols = await figma.variables.getLocalVariableCollectionsAsync();
  const col = __cols.find(c => c.id === ${J(ref)} || c.name === ${J(ref)});
  if (!col) throw new Error('Variable collection not found: ' + ${J(ref)} + '. Collections: ' + __cols.map(c => c.name).join(', '));
  const __mode = (m) => {
    const hit = col.modes.find(x => x.modeId === m || x.name === m);
    if (!hit) throw new Error('Mode not found in ' + col.name + ': ' + m + '. Modes: ' + col.modes.map(x => x.name).join(', '));
    return hit;
  };
`;

const LIBRARY_GUARD = `
  if (!figma.teamLibrary) throw new Error('The running plugin has no team library access. Re-run the plugin (Plugins > Development > Haron) from the current manifest; gemma-figma-mcp setup prints its path.');
`;

export function registerVariableModeTools(server: McpServer, bridge: PluginBridge): void {
  const exec = (code: string, timeoutMs?: number) => bridge.send("exec", { code }, timeoutMs);
  const run = async (body: string, timeoutMs?: number) => ok(await exec(`${PRELUDE}\n${body}`, timeoutMs));

  server.registerTool(
    "add_variable_mode",
    {
      title: "Add a variable mode",
      description: 'Add a mode (e.g. "Dark") to a local variable collection; new mode starts with the default mode\'s values.',
      inputSchema: {
        collection: z.string().min(1).describe("Collection id or name."),
        name: z.string().min(1),
      },
    },
    async ({ collection, name }) => {
      try {
        return await run(`
          ${COLLECTION(collection)}
          if (col.modes.some(m => m.name === ${J(name)})) throw new Error('Mode ' + ${J(name)} + ' already exists in ' + col.name + '.');
          let modeId;
          try { modeId = col.addMode(${J(name)}); }
          catch (e) {
            const msg = String(e && e.message || e);
            if (/limit|maximum|plan/i.test(msg)) throw new Error('Mode limit of this Figma plan reached for ' + col.name + ' (' + col.modes.length + ' modes). ' + msg);
            throw e;
          }
          return { collection: col.name, mode_id: modeId, modes: col.modes.map(m => m.name) };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "rename_variable_mode",
    {
      title: "Rename a variable mode",
      description: "Rename a mode of a local variable collection (mode by id or name).",
      inputSchema: {
        collection: z.string().min(1),
        mode: z.string().min(1).describe("Mode id or current name."),
        new_name: z.string().min(1),
      },
    },
    async ({ collection, mode, new_name }) => {
      try {
        return await run(`
          ${COLLECTION(collection)}
          const m = __mode(${J(mode)});
          col.renameMode(m.modeId, ${J(new_name)});
          return { collection: col.name, modes: col.modes.map(x => x.name) };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_explicit_mode",
    {
      title: "Show frames in a variable mode",
      description:
        'Set which mode of a collection frames show (e.g. preview a screen in "Dark"); mode "inherit" removes the explicit mode.',
      inputSchema: {
        node_ids: nodeIdsArg.describe("Frames, components, sections or instances."),
        collection: z.string().min(1).describe("Collection id or name."),
        mode: z.string().min(1).describe('Mode id or name, or "inherit".'),
      },
    },
    async ({ node_ids, collection, mode }) => {
      try {
        return await run(`
          ${COLLECTION(collection)}
          const inherit = ${J(mode)} === 'inherit';
          const m = inherit ? null : __mode(${J(mode)});
          const done = [], skipped = [];
          for (const n of await __nodes(${J(node_ids)})) {
            if (!('setExplicitVariableModeForCollection' in n)) { skipped.push({ id: n.id, type: n.type, reason: 'cannot hold an explicit mode' }); continue; }
            if (inherit) n.clearExplicitVariableModeForCollection(col);
            else n.setExplicitVariableModeForCollection(col, m.modeId);
            done.push(n.id);
          }
          return { collection: col.name, mode: inherit ? 'inherit' : m.name, nodes: done, skipped: skipped.length ? skipped : undefined };
        `);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "list_library_variables",
    {
      title: "List variables from team libraries",
      description:
        "Without collection_key: variable collections of the libraries enabled for this file. With collection_key: that collection's variables (name, type, key) for import_library_variable.",
      inputSchema: {
        collection_key: z.string().optional(),
        name_pattern: z.string().optional().describe("Case-insensitive regex on the variable name."),
      },
    },
    async ({ collection_key, name_pattern }) => {
      try {
        return await run(
          `
          ${LIBRARY_GUARD}
          const key = ${J(collection_key ?? null)};
          if (!key) {
            const cols = await figma.teamLibrary.getAvailableLibraryVariableCollectionsAsync();
            if (!cols.length) return { collections: [], note: 'No library with variables is enabled for this file. Enable libraries in Figma: Assets panel > Libraries.' };
            return { collections: cols.map(c => ({ key: c.key, name: c.name, library: c.libraryName })) };
          }
          const re = ${J(name_pattern ?? null)} ? new RegExp(${J(name_pattern ?? "")}, 'i') : null;
          let vars = await figma.teamLibrary.getVariablesInLibraryCollectionAsync(key);
          if (re) vars = vars.filter(v => re.test(v.name));
          return { count: vars.length, variables: vars.slice(0, 500).map(v => ({ key: v.key, name: v.name, type: v.resolvedType })) };
        `,
          60_000,
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "import_library_variable",
    {
      title: "Import a library variable",
      description: "Import a published variable by key (from list_library_variables); returns its local id for bind_variable / bind_variables.",
      inputSchema: {
        key: z.string().min(1),
      },
    },
    async ({ key }) => {
      try {
        return await run(
          `
          ${LIBRARY_GUARD}
          const v = await figma.variables.importVariableByKeyAsync(${J(key)});
          return { id: v.id, name: v.name, type: v.resolvedType };
        `,
          60_000,
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
