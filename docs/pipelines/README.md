# Pipelines

One MCP server, several ways to drive it. Pick the page that matches your
client. All of them start the same way on the machine with Figma desktop:

```powershell
npm install -g https://github.com/ozymandi/Ego_mcp/releases/latest/download/gemma-figma-mcp.tgz
gemma-figma-mcp setup      # registers the server and the skill in every client it finds
gemma-figma-mcp doctor     # checks it all
```

Then two things, once per machine:

1. the Figma plugin, imported from the `manifest.json` path `setup` prints
   (Plugins → Development → Haron, green dot),
2. `FIGMA_TOKEN` in `.env` in the state folder (`%APPDATA%\ego-figma-mcp` on
   Windows; REST tools only, canvas tools work without it).

The bridge daemon that connects plugin and server starts automatically
with the first MCP server any client launches, and stays up afterwards
(`daemon.log` in the state folder). `gemma-figma-mcp stop` stops it before an
update. In the examples on these pages `<package>` is the folder `setup`
prints as "this copy" (the global npm package, or your clone).

| Pipeline | Models | Tool list in context | Skill | Page |
|----------|--------|----------------------|-------|------|
| [Hermes Agent + LM Studio](hermes-local.md) | local: Qwen3.8 27B, Gemma 4 31B | index in context, schemas on demand, one call per turn | `skills.external_dirs` | local models: build from a reference, edit, atomize; not creation from a brief |
| [Claude Code](claude-code.md) | Claude | deferred, loaded on demand | `.claude/skills/` | hosted models; creation from a brief |
| [Codex](codex.md) | OpenAI | `design` profile (server-side) | `~/.codex/skills/` | |
| [Google Antigravity](antigravity.md) | Gemini | `design` profile (server-side) | copy in `~/.gemini/config/skills/` | |
| [LM Studio chat](lmstudio-chat.md) | local | `core` profile (server-side, ~4k tokens) | system prompt | quick manual checks |
| [Your own agent loop](custom-agent.md) | any OpenAI-compatible | whatever you pass | you decide | automation, evals |

End-to-end scenarios (brief → variants → critique, edit with a proposal, atomize for hand-off, build from a reference): [../workflows/](../workflows/README.md). Which of them a local model can carry: [hermes-local.md §3](hermes-local.md#3-what-to-give-a-local-model).

Images from Google Flow: the google-flow skill downloads generated images into the Flow repo's `projects/<name>/` folders; `gemma-figma-mcp setup` registers that folder as the workspace `flow` (`FLOW_PROJECTS_DIR` overrides the location), and any client can then `list_flow_images(project)` and `place_images` them into a frame, one layer per image. Plain image URLs work the same way (`place_images` with `{url}`). Recipe 9e in the skill's `references/snippets.md`.

Cross-cutting: [Design review](design-review.md) — the prototype → `critique_design` → fix → hand-off loop, with examples for Hermes and LM Studio chat and how Impeccable fits at the code stage.

## Profiles

The lists live in `src/profiles.ts` (`scripts/eval/profiles.json` is generated
from it). Hermes filters on its side (`tools.include`, written by `setup`);
for every other client the server filters itself when `FIGMA_MCP_PROFILE` is
`core` or `design` in its environment, which `setup` also writes.

| Profile | Tools | Prompt cost per turn (Qwen / Gemma) | Use for |
|---------|-------|-------------------------------------|---------|
| `core` | 35 | ~5k tokens | drawing and editing on the open page, icons, instances, picking one of several open files, version checkpoints, effects, placing images, bulk text |
| `design` | 114 | ~19k | + reading files, components and their properties, variables and modes, text/paint/effect/grid styles, layout grids and constraints, vector operations, annotations, exports, prototype, design-system search, images, diagrams, page moves |
| `architecture` | 45 | ~7k | analysis and architecture boards (FigJam): frames, text, sections, native tables, site maps, flowcharts, stickies, export; none of the visual-design tools |
| `full` | 142 | ~22k | + Code Connect, filesystem management, team libraries and library variables, comments |

Token figures for 0.2.0 are the tools/list payload divided by ~3.6 characters per token; the per-model eval (`docs/eval-2026-10-11.md`) used the earlier lists (27 / 62 / 88 tools).

Measured accuracy per profile and model: [../eval-2026-10-11.md](../eval-2026-10-11.md).

## What a typical session looks like

Prompts the models handle reliably (traces from the live eval):

| Ask | Tools the model calls |
|-----|-----------------------|
| "Make every rectangle named Swatch green (#22c55e)." | `find_nodes` → `set_fill` ×3 |
| "Rename the frame 'Old' to 'Header' and move it to 400,40." | `find_nodes` → `rename_node` → `move_node` |
| "Create a card at 100,100, 320 wide, vertical auto-layout, padding 16, gap 8, white, radius 12, with a bold 18px title 'Welcome' and 14px gray body." | one `use_figma` snippet, or `create_frame` → `set_auto_layout` → `create_text` ×2 → `get_screenshot` |
| "A horizontal frame 'Actions' with the icons heart, message-circle, repeat, send at 24px #333." | `create_frame` → `set_auto_layout` → `insert_icon` ×4 → `get_screenshot` |
| "Turn 'Tile' into a component and place an instance at 500,1100." | `find_nodes` → `create_component` → `create_instance` |
| "What text is inside the frame 'Info'?" | `find_nodes` → `get_node_spec` |
| "Give me the spec of the selected screen so I can implement it." | `get_node_spec` (→ the model writes code) |
| "Review the landing page and fix what makes it look generated." | `critique_design` → `set_fill` / `set_text` / `use_figma` per finding → `critique_design` → `get_screenshot` |
| "Create a Light/Dark collection with brand/primary #0d99ff / #80c8ff and bind it to the card background." | `create_variable_collection` → `create_variable` → `bind_variable` |

Wording that helps every model: name the target ("the frame named X", a
node id like `12:34`), give sizes and colors explicitly, and ask for one
screenshot at the end rather than after every step.
