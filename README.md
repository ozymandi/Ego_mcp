# gemma-figma-mcp

MCP server for **Figma**, built so that **local models** can use it well:
compact tool schemas and responses, an agent skill, and an eval harness that
measures how a model actually does. Works with any MCP client. Tested, in
priority order: **Hermes Agent** with Qwen3.8 27B / Gemma 4 31B via LM Studio,
**Claude Code** and **Codex** with hosted models, and LM Studio's own chat.

## Quick start

Needs Node 20+ and Figma desktop.

```powershell
npm install -g https://github.com/ozymandi/Ego_mcp/releases/latest/download/gemma-figma-mcp.tgz
gemma-figma-mcp setup --dry-run     # shows what it would change in each client
gemma-figma-mcp setup               # registers the bridge and the skill, with backups
gemma-figma-mcp doctor              # checks everything end to end
```

1. Put your Figma token in the state folder `setup` prints
   (`%APPDATA%\ego-figma-mcp\.env` on Windows): `FIGMA_TOKEN=figd_...`.
2. Figma desktop → Plugins → Development → Import plugin from manifest… → the
   `manifest.json` path `setup` prints (once per machine). Run the plugin
   (Plugins → Development → Haron): green dot = connected.
3. Use any registered client: Hermes Agent, Claude Code, Codex, LM Studio,
   Google Antigravity. Per-client notes: [docs/pipelines/](docs/pipelines/README.md).
4. What to ask for, step by step: [docs/workflows/](docs/workflows/README.md); how to phrase it for a local model: [docs/prompt-templates.md](docs/prompt-templates.md)
   (create from scratch with variants and critique, edit a region with a
   proposal first, atomize a finished design for hand-off).

The bridge daemon between plugin and server starts itself with the first MCP
server; nothing else to run. 142 tools; local models should use a profile
(`core` 35 tools, `design` 114, `architecture` 45 for analysis boards) — see [Profiles](docs/pipelines/README.md#profiles).
Measured accuracy per model: [docs/eval-2026-10-11.md](docs/eval-2026-10-11.md).

- Phase 1 — REST read tools + posting comments. ✅
- Phase 2 — Variables and library REST tools. ✅
- Phase 3 — Figma plugin + WebSocket bridge, `use_figma` and live canvas tools. ✅
- Phase 4 — Canvas write helpers. ✅
- Phase 5 — Code Connect tools. ✅
- Phase 6 — Design system search, diagrams, FigJam. ✅
- Phase 7 — Sandboxed filesystem workspaces + image import. ✅
- Phase 8 — Design spec, pages, components/instances, variables, icons (plugin). ✅
- Phase 9 — `critique_design`: deterministic design review (43 rules). ✅
- Phase 10 — Claude Code route: several open files at once, local fonts and text styles, `move_to_page`, FigJam → design via SVG. ✅
- Phase 11 — Install from a GitHub release on any machine, per-user state folder, `setup` / `doctor` / `stop` for Hermes, Claude Code, Codex, LM Studio and Antigravity, server-side tool profiles. ✅
- Phase 12 (0.2.0 "Харон") — native tools for version checkpoints and one undo step per call, paint/effect/grid styles and effects, component properties, variable modes and library variables, grid auto layout, layout grids, constraints, boolean and outline operations, Dev Mode annotations and measurements, exports and CSS, prototype interactions and flows, images from URLs and Google Flow placed into frames as layers; an `architecture` mode for FigJam analysis boards with sections, native tables and site-map trees. 138 tools.
- Phase 13 (0.2.1) — `get_instance_overrides` / `copy_instance_overrides`, `scan_texts` / `set_texts`, and an "Allow raw code (use_figma)" switch in the plugin window (on by default; `bridge_status` and `doctor` show it). Ideas taken from talk-to-figma-plus. 142 tools.
- Agent skill (`skills/figma-mcp/`) for Hermes Agent / Claude Code / Codex. ✅
- Token diet for local models (outline reads, response cap, compact schemas), `use_figma` helpers + error hints. ✅
- Eval harness: first-call accuracy and multi-step live tasks (`npm run eval`, `npm run eval:live`). ✅
- Bridge daemon autostart from the MCP server. ✅

## Tools

### REST (phase 1)
| Tool | Purpose |
|------|---------|
| `whoami` | Current Figma user |
| `get_file` | Whole document as a compact outline (`format=raw` for JSON) |
| `get_metadata` | Pages + top-level frames outline (depth=2) |
| `get_node` | Subtree outline for specific node IDs (`format=raw` for JSON) |
| `get_components` | All components in a file |
| `get_styles` | All styles in a file |
| `get_comments` | Read comments |
| `post_comment` | Add a comment (or reply) |
| `get_image` | Export nodes as PNG/JPG/SVG/PDF (via Figma render service) |

### Plugin bridge (phase 3)
| Tool | Purpose |
|------|---------|
| `bridge_status` | Whether the companion plugin is connected |
| `use_figma` | Execute a JS snippet inside the plugin; `figma`, `selection`, `currentPage` plus helpers `query`, `set`, `createAutoLayout`, `loadFontsFor`, `hex`, `solid` in scope (a snippet may redeclare those names). Returns `created_ids`/`changed_ids`; `screenshot: true` adds a PNG; errors carry a hint and `safe_to_retry`; on error the nodes the snippet created are removed (`rollback_on_error`, default on) |
| `get_selection` | Summary of selected nodes |
| `get_current_page` | Current page + selection |
| `get_screenshot` | Saves PNG/JPG/SVG to `screenshots/` in the state folder and embeds the image; longest side capped by `max_px` (1024); unchanged pixels return a note instead of a second image |

### Variables & libraries (phase 2)
| Tool | Purpose |
|------|---------|
| `get_local_variables` | Variables & collections in a file (REST, Enterprise plan; on other plans use the plugin-side `list_variables` below) |
| `get_published_variables` | Variables a file publishes as a library (REST, Enterprise) |
| `get_file_component_sets` | Component sets (variants) in a file |
| `get_component_by_key` | Single component by global key |
| `get_component_set_by_key` | Single component set by global key |
| `get_style_by_key` | Single style by global key |
| `get_team_components` | Paginated team library components |
| `get_team_component_sets` | Paginated team library component sets |
| `get_team_styles` | Paginated team library styles |

### Filesystem workspaces (phase 7)
| Tool | Purpose |
|------|---------|
| `register_workspace` | Add a directory as a named workspace |
| `unregister_workspace` | Remove a workspace (files untouched) |
| `list_workspaces` | Show all registered workspaces + their state |
| `list_dir` | List contents under workspace/path |
| `read_text_file` | Read a text file |
| `read_binary_file` | Read a binary file as base64 |
| `write_text_file` | Write a text file (auto-creates parent dirs) |
| `make_dir` | Create directory (with parents) |
| `move_path` | Rename or move within the same workspace |
| `delete_path` | Delete file or directory (recursive opt-in) |
| `import_image_to_figma` | Read an image from disk and place it on the Figma canvas |

All filesystem operations are sandboxed to registered workspaces. Workspace
registry is stored locally in `.workspaces.json` (gitignored).

### Design system search, diagrams, FigJam (phase 6)
| Tool | Purpose |
|------|---------|
| `index_design_system` | Fetch a team's published library and write `.cache/design-system-<team>.json` |
| `search_design_system` | Fuzzy search the local cache by name/description |
| `clear_design_system_cache` | Wipe one team's cache (or all) |
| `create_flowchart` | Draw a flowchart from `nodes[]` + `edges[]` (layered layout) |
| `mermaid_to_canvas` | Parse a small Mermaid `flowchart TD/LR` and render it |
| `create_sticky` | FigJam sticky note (10 stock colors) |
| `create_connector` | Connector between two nodes (FigJam + Figma Design) |

### Code Connect (phase 5)
| Tool | Purpose |
|------|---------|
| `scan_code_connect` | Walk a directory, find `*.figma.ts(x)` files, parse `figma.connect()` calls |
| `read_code_connect` | Read one file + its parsed connections |
| `find_node_mapping` | For a given Figma node, find local files that map to it |
| `get_node_props_for_connect` | Simplified `componentPropertyDefinitions` for templating |
| `generate_code_connect` | Generate a React / Vue / HTML template for a Figma component |
| `save_code_connect` | Write a `*.figma.ts(x)` file (refuses to overwrite unless asked) |
| `publish_code_connect` | Shell out to `npx @figma/code-connect connect publish` |

### Design spec, pages, components, variables, icons (phase 8)

All through the plugin, so variables work on every Figma plan.

| Tool | Purpose |
|------|---------|
| `get_node_spec` | One line per layer: position/size, auto-layout, sizing, fills/strokes as hex with `{variable}` names, radius, effects, typography, instances with component + props |
| `list_pages`, `set_current_page`, `zoom_to` | Page navigation and viewport |
| `list_components` | Components / component sets on the page (or whole file) with keys and variants |
| `create_instance` | Place an instance by library `component_key` or local `component_id`, optionally with `properties` |
| `get_instance_properties`, `set_instance_properties`, `swap_instance`, `detach_instance` | Work with instances |
| `create_component`, `combine_as_variants` | Build components and variant sets; the set gets auto-layout (variants in a row) and is moved clear of overlapping siblings |
| `list_variable_collections`, `list_variables`, `create_variable_collection`, `create_variable`, `create_variables`, `set_variable_value` | Local variables (colors as hex, aliases as `VariableID:...`); `create_variables` makes many in one call |
| `bind_variable`, `bind_variables` | Bind a variable to fill, stroke, width/height, padding, cornerRadius, strokeWeight, itemSpacing, characters, opacity, …; the plural form takes a list |
| `get_variable_defs` | Every variable and style bound in a subtree, with resolved values |
| `search_icons`, `insert_icon` | Lucide icon set (2000+) placed as vectors |
| `create_from_svg` | Import any SVG string |

### Design critique (phase 9)

| Tool | Purpose |
|------|---------|
| `critique_design` | Deterministic review of a subtree: 43 rules for contrast, type scale, tracking/leading, gradients and glows, nested cards, spacing rhythm, text overflow/occlusion, buzzwords and placeholder copy, hardcoded values vs variables, Figma hygiene. Each finding names the node and the tool that fixes it. Rule ids follow [Impeccable](https://github.com/pbakaus/impeccable)'s detector where a counterpart exists; the checks are re-implemented for Figma nodes (`src/critique/`), with the plugin supplying one snapshot per call |
| `list_critique_rules` | The rule catalogue with severity and group |

`npm run smoke:critique` builds a frame full of deliberate clichés and a clean one on the current page, expects the rules to fire on the first and stay silent on the second, and removes both.

### Several files, text styles, FigJam → design (phase 10)

| Tool | Purpose |
|------|---------|
| `list_files`, `select_file` | Every file where the plugin runs is its own connection (e.g. a design file and a FigJam board). `select_file('name [figma]' \| 'name [figjam]' \| unique name \| 'figma' \| 'figjam')` points the session's canvas tools at one; with a single file nothing changes |
| `list_fonts` | Fonts Figma desktop sees on this machine, local and Adobe Fonts (the hosted Figma MCP cannot load those) |
| `list_text_styles`, `create_text_style`, `apply_text_style` | Read, create/update (by name) and apply local text styles; `apply_text_style` also takes containers (`descendants`) and a character `range` |
| `create_text(text_style)` | Text from a style. A font that is not installed is now an error listing the installed styles of that family instead of a silent Inter fallback |
| `move_to_page` | Move nodes to another page, keeping position or placing at x,y |
| `transfer_nodes` | Copy nodes between two connected files: SVG export in the source, `createNodeFromSvg` in the target; text outlined or editable (+ a text style) |

`npm run smoke:claude-route` checks all of it against the open files (throwaway `smoke-cc-*` nodes off-canvas, removed afterwards); the FigJam part runs when a FigJam board is connected too.

### Canvas helpers (phase 4)

Structured wrappers around `use_figma` — the model passes parameters instead of writing JavaScript. Colors accept `#RRGGBB` or `#RRGGBBAA`.

**Create:** `create_frame`, `create_rectangle`, `create_ellipse`, `create_text`, `create_line`, `clone_node`

**Modify:** `move_node`, `resize_node`, `set_fill`, `set_stroke`, `set_text`, `rename_node`

**Tree / utility:** `delete_nodes`, `set_selection`, `find_nodes`, `group_nodes`, `set_auto_layout`

REST tools accept either a raw `file_key` or a full Figma URL.

## Setup

### 1. Install

From the latest GitHub release (no build on your machine):

```powershell
npm install -g https://github.com/ozymandi/Ego_mcp/releases/latest/download/gemma-figma-mcp.tgz
```

The same command updates an existing install. Stop the bridge daemon first,
so Windows does not hold its files: `gemma-figma-mcp stop`.

For development, work from a clone instead; `npm install` builds the server
(`dist/`) and the Figma plugin (`plugin/dist/`):

```powershell
git clone https://github.com/ozymandi/Ego_mcp.git
cd Ego_mcp
npm install
npm run setup
```

`setup` registers the copy it runs from: the global install when started as
`gemma-figma-mcp setup`, the clone when started with `npm run setup`.

### 2. Token and state folder

Token, workspaces, screenshots and the daemon log live in a per-user state
folder, not in the package, so they survive reinstalls:

| OS | State folder |
|----|--------------|
| Windows | `%APPDATA%\ego-figma-mcp` |
| macOS | `~/Library/Application Support/ego-figma-mcp` |
| Linux | `$XDG_CONFIG_HOME/ego-figma-mcp` (`~/.config/ego-figma-mcp`) |

`FIGMA_MCP_HOME` overrides it. An older clone's `.env` and `.workspaces.json`
are copied there on the first run (the originals stay).

1. Open https://www.figma.com/settings → **Security** → **Personal access tokens** → **Generate new token**.
2. Scopes: `current_user:read`, `file_content:read`, `file_comments:write`,
   `library_assets:read`, `library_content:read`.
3. Put it in `.env` in the state folder (see `.env.example` for the options):

```env
FIGMA_TOKEN=figd_xxxxxxxxxxxxxxxxxxxxxxxx
FIGMA_DEFAULT_FILE_KEY=          # optional
```

A `FIGMA_TOKEN` in the environment wins over the file. The token is only
needed for the REST tools; `setup` never writes it into a client config.

### 3. Register the clients: `gemma-figma-mcp setup`

`setup` finds the clients installed for your user, prints every change, asks,
backs up each file it changes (`<file>.bak-<timestamp>`) and edits only its
own entries:

| Client | What setup writes | Default profile |
|--------|-------------------|-----------------|
| Hermes Agent | `mcp_servers.gemma_figma`, `tools.include`, `skills.external_dirs` in `config.yaml` (`%LOCALAPPDATA%\hermes` or `~/.hermes`) | `core` |
| Claude Code | `claude mcp add figma-desktop --scope user`; skill link `~/.claude/skills/figma-mcp` | `full` |
| Codex | `[mcp_servers.figma-desktop]` in `~/.codex/config.toml`; skill link `~/.codex/skills/figma-mcp` | `design` |
| LM Studio | `figma-desktop` in `~/.lmstudio/mcp.json`; a system prompt to paste, in the state folder | `core` |
| Google Antigravity | `figma-desktop` in `~/.gemini/config/mcp_config.json`; a copy of the skill in `~/.gemini/config/skills/figma-mcp` (Antigravity ignores links) | `design` |
| Your own agent | nothing; `--only custom` prints a launch snippet | — |

```powershell
gemma-figma-mcp setup --dry-run                 # plan only
gemma-figma-mcp setup --only hermes,claude      # some clients
gemma-figma-mcp setup --profile design          # one profile for every client
gemma-figma-mcp setup --only hermes --profile architecture   # boards only: frames, text, sections, tables, site maps
gemma-figma-mcp setup --yes                     # no questions (replacing a real folder with a link still asks)
```

Server names stay `figma-desktop` and `gemma_figma`, so tool names
(`mcp__figma-desktop__…`, `mcp__gemma_figma__…`) and existing prompts keep
working. Configs call `node <absolute path>/dist/server.js`, not the npm
command shim, which clients that spawn without a shell cannot run. Skill links
are directory junctions on Windows (no admin rights needed), so an update of
the package reaches Claude Code and Codex by itself. Antigravity does not list
skills that are links, so it gets a copy: run `gemma-figma-mcp setup` after an
update to refresh it (`doctor` warns when it is behind). Running `setup` again
with nothing changed writes nothing. To undo, restore the `.bak-` files; a
replaced skill folder is kept in `backups/` in the state folder.

The server limits its own tool list when `FIGMA_MCP_PROFILE` is `core` or
`design`; that is how LM Studio, Codex and Antigravity get a profile. Hermes
filters on its side with `tools.include`. The lists live in `src/profiles.ts`.

Hermes searches tool schemas on demand and allows one MCP call per turn, so
a profile is less about context size and more about keeping the choice small
for a local model. Local 27B-class models work best with `core` for editing
and with `design` for tokens, components and hand-off. What they are good for
and what they are not, from the live run: [docs/pipelines/hermes-local.md](docs/pipelines/hermes-local.md#3-what-to-give-a-local-model).
Leave `supports_parallel_tool_calls` unset: canvas writes must run one at a time.

`skills/figma-mcp/SKILL.md` teaches the model how to use this server: when to
call which tool, the `use_figma` rules, error recovery, and worked snippets.
The tool reference in `references/tools.md` is generated from the code:
`npm run build:server && npm run docs:tools` after adding or changing tools.

### 4. Check it: `gemma-figma-mcp doctor`

`doctor` checks Node, the build, the state folder, the token (a `/v1/me` call;
the token is never printed), the bridge port against the plugin manifest, the
daemon and which copy it runs from, every connected Figma file and its plugin
build, and each client's registration. Each problem comes with a one-line fix;
the exit code is non-zero when a check fails.

### 5. The bridge daemon (starts by itself)

The Figma plugin and the MCP server both connect to a small bridge daemon
that owns WebSocket port 7575 and routes messages between them. **You do not
need to start it**: the first MCP server any client launches checks the port
and, if nothing is listening, starts `dist/daemon.js` as a detached process
that keeps running after the client stops. It runs from the state folder and
logs to `daemon.log` there. The plugin retries the connection every two
seconds, so the order does not matter. `bridge_status` reports the daemon, the
plugin and its build; if the daemon ever dies, calling `bridge_status`
restarts it. `gemma-figma-mcp stop` stops it (before an update).

Options, all optional:

| Want | Do |
|------|----|
| Turn autostart off | `FIGMA_BRIDGE_AUTOSTART=0` in the state `.env` |
| A visible daemon window (clone) | double-click `start-bridge.bat` (autostart then finds it running and does nothing) |
| Daemon up before any client, at logon | `pwsh -File <package>\scripts\install-autostart.ps1` (Scheduled Task, per-user, restarts on crash; `-WhatIf` shows the plan; remove with `uninstall-autostart.ps1`) |
| Daemon on another machine | `FIGMA_BRIDGE_URL=ws://host:7575` (autostart only acts for localhost) |

The plugin can only reach `ws://localhost:7575` (its manifest allows nothing
else), so keep the default port; `doctor` warns when `FIGMA_BRIDGE_PORT`
differs. Manual start for debugging: `npm run bridge` in a clone prints
`[daemon] listening on ws://:::7575`.

### 6. Install the Figma plugin

The plugin connects to the bridge daemon over WebSocket.

1. Open **Figma desktop** (the plugin runtime requires desktop, not the browser).
2. Top menu → **Plugins → Development → Import plugin from manifest…**
3. Select the `manifest.json` path that `setup` prints (`<package>/plugin/manifest.json`).
4. Run the plugin: **Plugins → Development → Haron**.
5. The window shows a green dot and the file, bridge and build when it is connected.
6. "Allow raw code (use_figma)" (on by default) lets agents run raw Plugin API code. Untick it to allow only Haron's own tools in this Figma account; the setting is kept between runs. It guards against agents writing arbitrary code through `use_figma`; it is not a sandbox for a client that bypasses Haron's server.

Once connected, every canvas tool works (`bridge_status` shows the open file,
page and the plugin's build stamp). After an update or `npm run build`, re-run
the plugin in Figma to load the new bundle; `doctor` warns when the running
plugin is older than the installed one.

#### `use_figma` example

```js
// Snippet body passed to use_figma. `figma`, `selection`, `currentPage` are in scope.
const rect = figma.createRectangle();
rect.x = 100;
rect.y = 100;
rect.resize(200, 120);
rect.fills = [{ type: "SOLID", color: { r: 0.1, g: 0.6, b: 0.95 } }];
figma.currentPage.appendChild(rect);
return { created: rect.id };
```

### 7. Check it without a model (live smoke tests)

With the plugin running in Figma (on a scratch file: both scripts create and
delete test nodes):

```powershell
npm run smoke:plugin     # 11 checks of use_figma helpers, id tracking, error hints
npm run smoke:tools      # 34 checks of the structured tools through the real MCP server
npm run measure:tools    # size of the tools/list payload per tool
```

`npm run dev` runs the server from `src/` with tsx; it autostarts the daemon
like the built server does.

## Scripts

| Script | Does |
|--------|------|
| `npm run build` | compile server to `dist/`, bundle the plugin to `plugin/dist/` (stamps the build), check the tool profiles |
| `npm run release` | pack `gemma-figma-mcp.tgz`, install it into a temp prefix and probe it; `-- --publish` creates the GitHub release (maintainer only) |
| `npm run check:gemini` | check tool schemas against what Gemini-based clients accept |
| `npm run typecheck` | TypeScript check for server and plugin |
| `npm run bridge` | start the daemon by hand (normally automatic) |
| `npm run docs:tools` | regenerate `skills/figma-mcp/references/tools.md` from the registered tools |
| `npm run measure:tools` | bytes/tokens of the tool list a client receives |
| `npm run smoke:plugin`, `npm run smoke:tools` | live checks against the open Figma file |
| `npm run smoke:claude-route` | live check of fonts, text styles, variables, `move_to_page`, several files and FigJam → design (`-- --read-only` writes nothing) |
| `npm run eval -- --profile core` | first-tool-call accuracy against an OpenAI-compatible model server |
| `npm run eval:live -- --profile design --skill` | multi-step tasks on the live canvas |

## Evaluating local models

`scripts/eval/` scores how well a model picks tools from this server. Each
prompt in `cases.json` is sent to an OpenAI-compatible endpoint (LM Studio's
local server by default) with the real tool list, and the first tool call is
checked for the expected tool and arguments. Figma is never touched.

```powershell
npm run eval -- --profile core                 # 22 tools, first loaded model
npm run eval -- --profile full --skill         # all tools, SKILL.md as system prompt
npm run eval -- --model gemma-4-26b --runs 3   # average over repeated runs
```

Profiles live in `scripts/eval/profiles.json` (the same lists as the Hermes
`tools.include` examples above). Results go to `.eval/*.json` with the
average prompt-token count, which shows what each profile costs in context.

**Live, multi-step.** `npm run eval:live` lets the model drive the real
server, daemon and plugin on the file open in Figma desktop: six tasks
(`scripts/eval/live-tasks.mjs` — build a card, recolor by name, rename and
move, an icon row, component + instance, read a text) in an agent loop, each
followed by a deterministic canvas check. Screenshots the model requests are
fed back as images. Everything a task creates at page level is removed
afterwards, but run it on a scratch file.

```powershell
npm run eval:live -- --profile design --skill
npm run eval:live -- --model google/gemma-4-31b --tasks card,icon-row --max-turns 8
```

Both scripts set `max_tokens` high because thinking models (Qwen3.8, Gemma 4)
reason before emitting the tool call; a low cap looks like "no tool call".
Load models with `--context-length 32768` or larger: the `full` profile alone
is 10–12k prompt tokens. Results and findings so far: `docs/eval-2026-10-11.md`.

## Architecture

```
              ws://localhost:7575
                       │
                ┌──────┴───────┐
                │ bridge daemon│  ← started by the first MCP server (or start-bridge.bat / task)
                └──┬─────────┬─┘
 role=plugin (one per │         │ role=mcp (any number)
   open file)        ▼         ▼
          ┌────────────┐  ┌──────────────┐
          │ Figma      │  │ MCP server   │  ← spawned by the client: Hermes, Claude Code,
          │ plugin(s)  │  │ (stdio)      │     Codex, LM Studio …
          └────────────┘  └──────────────┘
```

The daemon is the long-lived owner of the WebSocket port. Clients stop and
restart MCP servers freely; because the daemon outlives them, the plugin
stays connected and several clients can share one plugin. The daemon is a
detached process that the server starts when the port is closed.

Each file with the plugin running (a design file, a FigJam board) is its own
connection. The daemon pings a plugin when it connects to learn its file name
and editor type, answers `list_files` itself, and routes every request by its
`target` (set per session with `select_file`, or per request by
`transfer_nodes`). With one file connected no target is needed; with several
and none selected, canvas tools fail with the list of files instead of
guessing. A dev plugin does not get `figma.fileKey`, so files are told apart by
name and editor type: `list_files` gives each a `target` such as
`lenekob [figjam]`, and a bare name shared by a board and a design file is
rejected as ambiguous.

## Notes

- REST reads return a compact outline by default (one line per node: type, name, id, bounds, layout, fills, text). Pass `format: "raw"` for the full JSON. Every text result is capped at `FIGMA_MCP_MAX_RESULT_CHARS` (20 000) with a `…[truncated]` marker.
- Prefer `get_metadata` first, then `get_node` for specific subtrees, rather than `get_file` on every call.
- `get_image` (REST) returns S3 URLs that expire ~30 days after generation. `get_screenshot` (plugin) returns inline base64.
- Each open file runs its own plugin connection; with several files open, `select_file` picks one (see Architecture).
- The Variables REST endpoints (`get_local_variables`, `get_published_variables`) need an Enterprise plan; the plugin-side variable tools (`list_variables`, `create_variable`, `bind_variable`, `get_variable_defs`, …) work on every plan.
- `use_figma` snippets get helpers (`query`, `set`, `createAutoLayout`, `loadFontsFor`, `hex`, `solid`), automatic `created_ids`/`changed_ids`, and error hints with `safe_to_retry`; the rules are in `skills/figma-mcp/SKILL.md`.
- Thinking models (Qwen3.8, Gemma 4) reason before emitting a tool call; give them a high output-token limit or they return "no tool call".
