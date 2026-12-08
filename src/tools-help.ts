import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

const TOPICS = [
  "overview",
  "canvas",
  "rest",
  "code-connect",
  "design-system",
  "diagrams",
  "figjam",
  "filesystem",
  "examples",
  "troubleshoot",
] as const;
type Topic = (typeof TOPICS)[number];

const INDEX = `# Gemma 4 ↔ Figma MCP — help

Call \`help\` with one of these topics:

- \`help("overview")\` — what this server is and how the pieces fit together
- \`help("canvas")\` — create/edit nodes on the canvas
- \`help("rest")\` — read files via the Figma REST API
- \`help("code-connect")\` — map Figma components to your code
- \`help("design-system")\` — index and search a team's published library
- \`help("diagrams")\` — flowcharts and Mermaid rendering
- \`help("figjam")\` — sticky notes and connectors
- \`help("filesystem")\` — workspaces, reading/writing files, image import
- \`help("examples")\` — copy-paste prompts you can try
- \`help("troubleshoot")\` — fix common problems

Without an argument you get this index.
`;

const OVERVIEW = `# Overview

This MCP server connects a language model (local via Hermes Agent / LM Studio,
or hosted via Claude Code / Codex) to Figma. It exposes 100 tools in these groups:

1. **REST tools** — read files through the official API. Needs a personal
   access token; works without the plugin.
2. **Canvas helpers** — create and edit nodes on the open page without JavaScript.
3. **Design spec, pages, components, variables, icons, text styles** — \`get_node_spec\`,
   \`create_instance\`, \`bind_variable\`, \`insert_icon\`, \`list_fonts\`,
   \`create_text_style\` / \`apply_text_style\`, \`move_to_page\` and friends, all through
   the plugin, so fonts installed on the machine (Adobe Fonts too) work.
4. **use_figma** — run Plugin API JavaScript with helpers and error hints.
5. **Diagrams, FigJam, design-system search, Code Connect, filesystem workspaces.**
   Several files can be connected at once (\`list_files\`, \`select_file\`);
   \`transfer_nodes\` copies a FigJam diagram into the design file as SVG.
6. **Help** — this tool (clients with skills read \`skills/figma-mcp/SKILL.md\` instead).

## Architecture

\`\`\`
ws://localhost:7575
       │
 ┌─────┴──────┐
 │   daemon   │   started automatically by the first MCP server; log: daemon.log in the state folder
 └─┬────────┬─┘
   │        │
 plugin    MCP server(s) (spawned by the client per session)
\`\`\`

The daemon owns the WebSocket port and outlives the MCP servers, so clients
can restart freely and the plugin stays connected. Each open file where the
plugin runs is its own connection; with more than one, call \`select_file\`.

## Quick check

Call \`bridge_status\` once. You want \`daemon: "connected"\`, \`plugin: "connected"\`,
plus the open file name, page and plugin build. Do not call it before every
action; canvas tools report a clear error when something is missing.
`;

const CANVAS = `# Canvas helpers

Structured tools that create or modify Figma nodes. All run inside the
plugin sandbox via \`use_figma\`, but you don't have to write JavaScript —
you pass parameters.

## Create
- \`create_frame(x, y, width, height, name?, parent_id?)\`
- \`create_rectangle(x, y, width, height, fill?, name?, parent_id?)\`
- \`create_ellipse(x, y, width, height, fill?, name?, parent_id?)\`
- \`create_text(x, y, content, font_size?, font_family?, font_style?, color?, name?, parent_id?)\`
- \`create_line(x1, y1, x2, y2, stroke?, stroke_weight?, name?, parent_id?)\`
- \`clone_node(node_id)\`

## Modify
- \`move_node(node_id, x, y)\`
- \`resize_node(node_id, width, height)\`
- \`set_fill(node_id, color, opacity?)\`
- \`set_stroke(node_id, color, weight?)\`
- \`set_text(node_id, content)\`
- \`rename_node(node_id, name)\`

## Tree & utility
- \`delete_nodes(node_ids[])\`
- \`set_selection(node_ids[])\`
- \`find_nodes(name_pattern?, type?, limit?)\` — regex on names, optional node type
- \`group_nodes(node_ids[], name?)\`
- \`set_auto_layout(node_id, direction, item_spacing?, padding?)\` — direction is \`HORIZONTAL\`, \`VERTICAL\`, or \`NONE\`

## Spec & pages
- \`get_node_spec(node_id?, max_depth?)\` — one line per layer: size, layout, fills with {variable} names, text, instances
- \`list_pages()\`, \`set_current_page(page_id | name)\`, \`zoom_to(node_ids)\`

## Components & instances
- \`list_components(scope?, name_pattern?)\`, \`create_instance(component_key | component_id, x, y, properties?)\`
- \`get_instance_properties\`, \`set_instance_properties\`, \`swap_instance\`, \`detach_instance\`
- \`create_component(node_id)\`, \`combine_as_variants(node_ids)\`

## Variables (any plan)
- \`list_variable_collections\`, \`list_variables\`, \`create_variable_collection(name, modes)\`
- \`create_variable(collection_id, name, type, value | values_by_mode)\`, \`set_variable_value\`
- \`bind_variable(node_id, field, variable_id)\` — fill, stroke, padding, cornerRadius, itemSpacing, width, …
- \`get_variable_defs(node_id)\` — everything bound in a subtree

## Icons & SVG
- \`search_icons(query)\` → \`insert_icon(name, x, y, size?, color?)\` (Lucide, 2000+ icons)
- \`create_from_svg(svg, x, y)\`

## Conventions

- **Colors** accept hex with optional alpha: \`#0d99ff\`, \`#0d99ffcc\`, \`#abc\`.
- **node_id** values come from \`get_selection\`, \`get_current_page\`, or
  \`find_nodes\`. Format is like \`12:345\`.
- **parent_id** is optional; without it, new nodes go on the current page.
- **Coordinates** are in absolute page space.
- **Fonts** auto-load before \`create_text\` / \`set_text\`. Missing fonts
  fall back to Inter Regular.

For anything not covered, drop down to \`use_figma\` with a raw JS snippet:
\`figma\`, \`selection\`, \`currentPage\` are in scope and you can \`await\` /
\`return\` like in a normal async function. Helpers are in scope too:
\`createAutoLayout(dir, props)\`, \`set(node, props)\`, \`query(root, 'FRAME[name^=Card] > TEXT')\`,
\`await loadFontsFor(node)\`, \`hex('#0d99ff')\`, \`solid('#0d99ff80')\`. The response
lists \`created_ids\` / \`changed_ids\`; pass \`screenshot: true\` to get a PNG of what
you created. Errors come with a \`Hint:\` line and \`safe_to_retry\`.
`;

const REST = `# REST tools

Read data from any Figma file you have access to via the official API.
These don't need the Figma desktop plugin — only a personal access token
(\`FIGMA_TOKEN\` in \`.env\` in the state folder, e.g. %APPDATA%\\ego-figma-mcp).

## File-level tools
- \`whoami\` — confirm the token works
- \`get_file(file_key, depth?, format?)\` — whole document as an outline (\`format="raw"\` for JSON)
- \`get_metadata(file_key)\` — pages + top-level frames, depth=2 (cheap)
- \`get_node(file_key, node_ids[], format?, max_depth?)\` — subtree outlines
- \`get_components(file_key)\` — components defined in the file
- \`get_file_component_sets(file_key)\` — variant groups in the file
- \`get_styles(file_key)\` — paint/text/effect/grid styles
- \`get_comments(file_key, as_md?)\` — read comments
- \`post_comment(file_key, message, comment_id?)\` — add or reply
- \`get_image(file_key, node_ids[], format?, scale?)\` — Figma-rendered PNG/JPG/SVG/PDF URLs

## Variables (REST, Enterprise plan required)
- \`get_local_variables(file_key)\` — local variables and collections
- \`get_published_variables(file_key)\` — variables this file publishes as a library

Without Enterprise these return 403. On any plan use the plugin-side tools
instead: \`list_variables\`, \`create_variable\`, \`bind_variable\`, \`get_variable_defs\`
(see help("canvas")).

## Lookup by global key
- \`get_component_by_key(key)\`
- \`get_component_set_by_key(key)\`
- \`get_style_by_key(key)\`

Use these when you have a key from a library reference (e.g. componentKey
on an INSTANCE node).

## Team libraries (paginated)
- \`get_team_components(team_id, page_size?, after?)\`
- \`get_team_component_sets(team_id, page_size?, after?)\`
- \`get_team_styles(team_id, page_size?, after?)\`

Find \`team_id\` in the team URL:
\`https://www.figma.com/files/team/<TEAM_ID>/...\`. Use \`page_size\` up to 1000
and the cursor in the response's \`meta.cursor.after\` to paginate.

## file_key

Accepts either a raw key (\`a1B2c3D4\`) or a full Figma URL — both work:

- \`https://www.figma.com/design/a1B2c3D4/My-Project\`
- \`a1B2c3D4\`

Set \`FIGMA_DEFAULT_FILE_KEY\` in the state folder's \`.env\` to omit it from every call.

## Tips

- Start with \`get_metadata\` to see pages, then \`get_node\` for a specific
  subtree. Outline lines look like
  \`- FRAME "Card" id=12:34 [100,200 320x180] layout=VERTICAL gap=8 fill=#ffffff\`.
  Results are capped at 20 000 chars; a \`…[truncated]\` marker means narrow
  the request (node_ids, depth, max_depth).
- \`get_image\` returns S3 URLs valid for ~30 days. For inline images of
  the live canvas, use \`get_screenshot\` (plugin) instead.
`;

const EXAMPLES = `# Example prompts

Copy these into the chat — Gemma will pick the right tool.

## Sanity checks
> Use \`bridge_status\` and tell me if everything's connected.

> Use \`whoami\` — what Figma user am I?

## Reading the canvas
> What's on the active Figma page? Use \`get_current_page\`.

> List all TEXT nodes on the current page. Use \`find_nodes\` with type "TEXT".

> Take a PNG screenshot of my current selection at scale 2.

## Creating things
> Create a frame at 0,0 sized 400x300 named "Card". Then put a rectangle
> filling it with #1e293b and a text "Card title" near the top.

> Add a blue (#0d99ff) circle 80x80 at position 100,100.

## Editing
> Find all rectangles on this page and set their fill to #22c55e.

> Select the node named "Submit", then rename it to "Send".

## Auto-layout
> Create a frame "Toolbar" at 0,0 sized 320x48. Enable HORIZONTAL
> auto-layout with item_spacing=8 and padding=12.

## Reading remote files
> Get metadata for this file: https://www.figma.com/design/XXXX/...

> Comment "Looks good — shipping it" on file XXXX.

## Components, variables, icons
> Place an instance of the library button with key XXXX at 100,100 with State=Hover.

> Create a Light/Dark variable collection "Theme" with color/bg = #ffffff / #111111,
> then bind the selected frame's fill to it.

> Add a row with the icons heart, message-circle, repeat and send, 24px, #333333.

> Give me the spec of the selected frame so I can implement it in React.

## Raw JS escape hatch
> Use \`use_figma\` to clone the current selection and shift the copy
> 200px to the right.
`;

const TROUBLESHOOT = `# Troubleshooting

## "Bridge daemon not reachable" / bridge_status shows disconnected

The daemon normally starts by itself with the MCP server and restarts when
you call \`bridge_status\`. If it stays unreachable, ask the user to run
\`gemma-figma-mcp doctor\`: it checks the daemon, the port, the plugin and the
token, and prints a fix for each problem. The daemon log is \`daemon.log\` in
the state folder (%APPDATA%\\ego-figma-mcp on Windows).

**Manual start (from a clone):**
\`\`\`
npm run bridge
\`\`\`
Leave the terminal open. You should see \`[daemon] listening on ws://:::7575\`.

**Autostart at logon (optional):** install the task so the daemon runs before
any client:
\`\`\`
pwsh -File scripts\\install-autostart.ps1
\`\`\`
Logs go to \`daemon.log\` in the state folder. Remove with \`scripts\\uninstall-autostart.ps1\`.

## Plugin shows a red dot, "Not connected"

Open the plugin in Figma desktop (Plugins → Development → Gemma 4 MCP
Bridge) while the daemon is running. The plugin auto-reconnects every 2s,
so once the daemon is up the dot turns green within seconds.

## "Plugin not connected" when calling use_figma / canvas tools

The MCP server reached the daemon, but the daemon has no plugin connected.
Run the plugin in Figma. If it's already open, click **Reconnect** in the
plugin window or close and reopen it.

## "Mixed fonts — split the runs manually" from set_text

The target text node uses multiple fonts in its character range. Either
edit the text manually in Figma first, or use \`use_figma\` to set
\`fontName\` for specific character ranges before changing characters.

## Port 7575 already in use

Another process is listening on that port. Close it: the Figma plugin can
only reach port 7575 (its manifest allows nothing else), so changing
\`FIGMA_BRIDGE_PORT\` cuts the plugin off. \`gemma-figma-mcp doctor\` names the
process holding the port.

Then restart the daemon. The plugin defaults to 7575 — change its
"WebSocket URL" field in the plugin window to match.

## LM Studio shows the MCP but the model never calls tools

Make sure the model supports tool calling (Gemma 4 Instruct variants do).
Also enable **Allow calling servers from mcp.json** in LM Studio Server
Settings — without it, mcp.json is ignored. The MCP toggle in the Plugins
list must be on.

## Daemon log shows "plugin connected" then immediately disconnects

Two Figma windows are both running the plugin and fighting for the single
plugin slot. Close one — the daemon only accepts one plugin connection.

## Screenshots show as base64 text instead of an image

Older LM Studio builds don't render MCP image content blocks. The PNG is
still saved to \`./screenshots/\` — open it from there. The model also receives
the file path in the tool response.

## The model answers in prose instead of calling a tool

Thinking models (Qwen3.8, Gemma 4) reason before the tool call. If the
output-token limit is low they stop mid-reasoning and look like they
"decided not to" call anything. Raise the limit (8000 is safe).

## A canvas tool returns an old-looking result or lacks a field

The plugin in Figma is an older build. Re-run it (Plugins → Development →
Gemma 4 MCP Bridge); \`bridge_status\` shows the build stamp of the running plugin.

## Where are the logs?

- **Daemon**: \`daemon.log\` in the state folder (or the terminal if you started it by hand).
- **MCP server**: the client's MCP log (LM Studio → Developer panel; Hermes / Claude Code tool logs).
- **Plugin**: "Activity" in the plugin window.
`;

const CODE_CONNECT = `# Code Connect

Map Figma components to real code components in a repository. The result
is that Figma's Dev Mode shows the actual code snippet (and props) for the
selected component — instead of generic CSS — using \`*.figma.ts(x)\` files
authored by you.

## Typical workflow

1. \`scan_code_connect({ directory })\` — see what's already connected.
2. Pick a Figma component (you can grab its id from \`get_selection\` or
   \`find_nodes\` in the plugin, or from an INSTANCE node's \`componentId\`).
3. \`get_node_props_for_connect({ file_key, node_id })\` to inspect its
   variants / boolean / text properties.
4. \`generate_code_connect({ file_key, node_id, framework, component_name? })\`
   to get a ready-to-edit template (React / Vue / HTML).
5. Tweak the \`example\` block to match how the component is actually used.
6. \`save_code_connect({ file_path, content, overwrite? })\` to write it
   next to the component source.
7. \`publish_code_connect({ directory })\` to upload mappings to Figma via
   the official CLI (it runs \`npx @figma/code-connect connect publish\`).
   Token from \`.env\` is forwarded to the CLI as \`FIGMA_ACCESS_TOKEN\`.

## Tools
- \`scan_code_connect(directory?, max_files?)\`
- \`read_code_connect(file_path)\`
- \`find_node_mapping(file_key, node_id, directory?)\`
- \`get_node_props_for_connect(file_key, node_id)\`
- \`generate_code_connect(file_key, node_id, framework, component_name?, component_import?)\`
- \`save_code_connect(file_path, content, overwrite?)\`
- \`publish_code_connect(directory?, dry_run?)\`

## What this MCP does NOT do

The Figma Code Connect upload step uses an internal API that's only
exposed via Figma's official CLI. We shell out to it through \`npx\` rather
than reimplementing the protocol. If the CLI isn't installed, \`npx\` will
install it on demand the first time you publish.

## File format reminder

A Code Connect file is just TypeScript:

\`\`\`ts
import figma from "@figma/code-connect";
import { Button } from "./Button";

figma.connect(Button, "https://figma.com/design/.../?node-id=12-345", {
  props: {
    label: figma.string("Label"),
    variant: figma.enum("Variant", { Primary: "primary", Ghost: "ghost" }),
  },
  example: ({ label, variant }) => <Button variant={variant}>{label}</Button>,
});
\`\`\`
`;

const DESIGN_SYSTEM = `# Design system search

For exploring a team's published Figma library — components, variant
sets, and styles — by name without typing exact keys.

## Flow

1. \`index_design_system(team_id)\` — paginates through every team library
   endpoint and writes \`.cache/design-system-<team_id>.json\`. Re-run any
   time to refresh.
2. \`search_design_system(query, type?, limit?)\` — fuzzy text search by
   name + description. Scoring prioritises exact name matches, then
   prefixes, then substring matches.
3. \`clear_design_system_cache(team_id?)\` — wipe one team's cache or all.

## Tips

- Find \`team_id\` in the team URL: \`https://www.figma.com/files/team/<TEAM_ID>/...\`.
- Use \`type='component' | 'component_set' | 'style'\` to narrow results.
- Each result row has a \`key\` you can pass to \`get_component_by_key\`,
  \`get_component_set_by_key\`, or \`get_style_by_key\` for full details.
- Caches are small JSON files; safe to inspect by hand.
`;

const DIAGRAMS = `# Diagrams

Two tools draw flowcharts directly onto the Figma canvas via the plugin
bridge.

## \`create_flowchart(nodes, edges, direction?, ...)\`

Structured input → layered layout → real Figma nodes with connectors.

- \`nodes: [{ id, label, shape?: 'box'|'pill'|'circle'|'diamond' }]\`
- \`edges: [{ from, to, label? }]\`
- \`direction\`: \`TD\` (default), \`TB\`, \`LR\`, \`RL\`, \`BT\`
- \`origin: { x, y }\` — diagram center.
- Sizing: \`node_width\`, \`node_height\`, \`level_spacing\`, \`node_spacing\`.
- \`connector_style: 'STRAIGHT' | 'ELBOWED'\` (default ELBOWED).

## \`mermaid_to_canvas(mermaid, ...)\`

Parses a small subset of Mermaid \`flowchart\` syntax and forwards to
\`create_flowchart\`. Supported:

- Header: \`flowchart TD|TB|LR|RL|BT\` or \`graph TD|...\`
- Node shapes: \`A[label]\` (box), \`A(label)\` (pill), \`A((label))\` (circle), \`A{label}\` (diamond)
- Edges: \`A --> B\`, \`A -- text --> B\`, \`A -.-> B\`, \`A ==> B\`

Not supported: subgraphs, \`class\` / \`classDef\`, \`linkStyle\`, click
handlers. The tool throws a clear error if it can't parse the header.

## Example

\`\`\`
mermaid_to_canvas:
flowchart TD
  A[Request received]
  B{Auth ok?}
  C[Process]
  D((Done))
  E[Reject]
  A --> B
  B -- yes --> C
  B -- no --> E
  C --> D
\`\`\`
`;

const FIGJAM = `# FigJam helpers

These work alongside the canvas helpers — but two of them are
FigJam-specific.

## \`create_sticky(x, y, text, color?, parent_id?)\`

FigJam sticky note. Errors clearly if you call it on a Figma Design file.

Colors (string names): \`yellow\` (default), \`green\`, \`blue\`, \`pink\`,
\`red\`, \`orange\`, \`gray\`, \`lightGray\`, \`violet\`, \`teal\`.

## \`create_connector(from_id, to_id, label?, style?, stroke_color?)\`

Connector arrow between two existing nodes. Works in both FigJam and
Figma Design (the plugin uses \`documentAccess: dynamic-page\`, which
unlocks connectors in design files too).

- \`style\`: \`ELBOWED\` (default) or \`STRAIGHT\`.
- \`stroke_color\`: hex like \`#444\`.
- \`label\`: optional caption rendered along the line.

## Pattern: build a quick board

\`\`\`
1. create_sticky(0,0,"Goal: ship v1")
2. create_sticky(280,0,"Open Qs")
3. find_nodes(name_pattern="Goal")  // returns the sticky id
4. find_nodes(name_pattern="Open")
5. create_connector(<goal_id>, <qs_id>, label="depends on")
\`\`\`
`;

const FILESYSTEM = `# Filesystem & workspaces

Lets the model read and write files on your machine — but only inside
directories that have been explicitly registered as **workspaces**.
Outside those roots, the model has no filesystem access at all.

## Workflow

1. **You** (or the model, with your approval) call \`register_workspace({
   name, path })\` to add a folder. Path must be absolute and exist. The
   registry persists in \`.workspaces.json\` next to the MCP server.
2. From then on, any file tool needs \`workspace: '<name>'\` and a
   workspace-relative \`path\`. Absolute paths in those args are rejected.
   \`..\` segments that escape the root are rejected.
3. \`unregister_workspace\` removes a workspace from the list. Files on
   disk are NOT touched.

## Tools

- \`register_workspace(name, path, description?, force?)\`
- \`unregister_workspace(name)\`
- \`list_workspaces()\`
- \`list_dir(workspace, path?)\` — entries with size + mtime
- \`read_text_file(workspace, path, encoding?, max_bytes?)\`
- \`read_binary_file(workspace, path, max_bytes?)\` — base64
- \`write_text_file(workspace, path, content, overwrite?, encoding?)\`
- \`make_dir(workspace, path)\` — recursive
- \`move_path(workspace, from, to, overwrite?)\` — within the same workspace
- \`delete_path(workspace, path, recursive?)\` — needs \`recursive=true\` for non-empty dirs
- \`import_image_to_figma(workspace, path, x, y, width?, height?, name?, parent_id?, fit?)\`

## Safety defaults

- Some paths refuse to register without \`force=true\`: drive roots,
  \`C:\\Windows\`, \`Program Files\`, \`/etc\`, \`/usr\`, \`/var\`, the user
  home/profile root.
- \`write_text_file\` refuses to overwrite by default.
- \`move_path\` refuses to overwrite by default.
- \`delete_path\` refuses non-empty directories without \`recursive=true\`.

## Image import

\`import_image_to_figma\` reads a PNG/JPG/GIF/WEBP from a workspace,
ships the bytes to the plugin, and the plugin places a rectangle with an
image fill. Default fit is \`FILL\`; other options: \`FIT\`, \`CROP\`, \`TILE\`.
Without explicit \`width\`/\`height\`, the image's natural size is used.

## Typical session

\`\`\`
register_workspace({ name: "refs", path: "C:/Users/me/Figma-refs" })
list_dir({ workspace: "refs" })
import_image_to_figma({
  workspace: "refs",
  path: "instagram-profile.png",
  x: 0, y: 0,
})
make_dir({ workspace: "refs", path: "sorted/onboarding" })
move_path({
  workspace: "refs",
  from: "instagram-profile.png",
  to: "sorted/onboarding/instagram-profile.png",
})
\`\`\`
`;

const BODIES: Record<Topic, string> = {
  overview: OVERVIEW,
  canvas: CANVAS,
  rest: REST,
  "code-connect": CODE_CONNECT,
  "design-system": DESIGN_SYSTEM,
  diagrams: DIAGRAMS,
  figjam: FIGJAM,
  filesystem: FILESYSTEM,
  examples: EXAMPLES,
  troubleshoot: TROUBLESHOOT,
};

export function registerHelpTools(server: McpServer): void {
  server.registerTool(
    "help",
    {
      title: "Help",
      description:
        "Returns a concise guide for this MCP server. Call without args for the index, or pass a topic ('overview', 'canvas', 'rest', 'examples', 'troubleshoot').",
      inputSchema: {
        topic: z
          .enum(TOPICS)
          .optional()
          .describe(
            "Topic to fetch. Omit to get the index of available topics.",
          ),
      },
    },
    async ({ topic }) => {
      const text = topic ? BODIES[topic] : INDEX;
      return { content: [{ type: "text", text }] };
    },
  );

  // MCP prompt — surfaces in clients that show server-side prompts in a
  // menu (e.g. Claude Code, MCP Inspector). Picking it injects a short
  // user message that triggers the `help` tool with the chosen topic.
  server.registerPrompt(
    "figma_help",
    {
      title: "Figma MCP help",
      description:
        "Quick reference for the Gemma 4 ↔ Figma MCP. Pick a topic to load the matching guide.",
      argsSchema: {
        topic: z
          .enum(TOPICS)
          .optional()
          .describe(
            "Which guide to load. Omit for the index of available topics.",
          ),
      },
    },
    ({ topic }) => {
      const phrase = topic
        ? `Please call the \`help\` tool with topic="${topic}" and walk me through what it returns.`
        : "Please call the `help` tool with no arguments and show me the available topics for this Figma MCP server.";
      return {
        messages: [
          {
            role: "user",
            content: { type: "text", text: phrase },
          },
        ],
      };
    },
  );
}
