# Claude Code

Hosted Claude models with the Claude Code harness, building in the
designer's Figma desktop. Claude Code defers MCP tool schemas and loads them
on demand, so the `full` tool set costs nothing until a tool is used; no
profile is needed.

## Why this route and not the official Figma MCP

The official remote Figma MCP runs its `use_figma` on Figma's servers. It
can create variables and nodes, but it cannot load fonts that exist only on
this machine (local files, Adobe Fonts such as Futura PT): text styles and
text in those families fail there. This server's canvas tools run in the
plugin inside Figma desktop, so `listAvailableFontsAsync` sees exactly what
the designer sees, and text styles, text and specimens can be built from
Claude Code directly. Variables, components and everything else work the
same way, so one route covers the whole build.

Keep the official MCP for what it is good at (REST reads of files that are
not open, `generate_diagram` into a new FigJam file) and use this one for
anything that writes into the open files.

## Setup

1. Build once: `npm install && npm run build` in the repo.
2. Register the server for every project (user scope), under a name that
   cannot be confused with the official one:

   ```powershell
   claude mcp add --scope user figma-desktop -- node "E:/Projects/gemma 4 figma mcp/dist/server.js"
   claude mcp get figma-desktop   # Status: Connected
   ```

   Tools then appear as `mcp__figma-desktop__<tool>`. Project scope
   (`.mcp.json` in a project folder) works too, but every project that
   builds in Figma needs it, so user scope is the default here. A new
   Claude Code session picks the server up; a running one does not.
3. Link the skill so it follows the repo (no copy to keep in sync):

   ```powershell
   New-Item -ItemType Junction -Path "$HOME\.claude\skills\figma-mcp" -Target "E:\Projects\gemma 4 figma mcp\skills\figma-mcp"
   ```

   If `~/.claude` is itself a git repo (claude-sync), add
   `skills/figma-mcp` to its `.gitignore`, as for any other junctioned skill.
4. In Figma desktop run Plugins → Development → Gemma 4 MCP Bridge in each
   file Claude should work in (green dot = connected). The bridge daemon
   starts with the first MCP server.

Claude Code ignores the `metadata.hermes` block in the skill's frontmatter;
`name` and `description` are enough for it to list the skill.

## Several open files: design file + FigJam board

Every file with the plugin running is its own connection to the daemon.

```
> mcp__figma-desktop__list_files
  { files: [ { target: "lenekob [figma]",  file: "lenekob", editor_type: "figma",  current_page: "Styles" },
             { target: "lenekob [figjam]", file: "lenekob", editor_type: "figjam", current_page: "Page 1" } ],
    selected_file: null }
> mcp__figma-desktop__select_file { file: "lenekob [figma]" }
```

- One file connected: nothing to select, everything works as before.
- Several connected and none selected: canvas tools fail with
  "Several Figma files are connected (…)" and the names; call `select_file`.
- `select_file` takes the `target` from `list_files` (`name [figma]`,
  `name [figjam]`), a file name that is unique among the connected files,
  or `figma` / `figjam` when only one file of that type is open. The
  selection lasts for the MCP server process (one Claude Code session).
- Files are told apart by name and editor type: a development plugin does
  not get `figma.fileKey`. A design file and a FigJam board often share the
  project name (lenekob does); a bare name is then an error asking for the
  type. Two open files with the same name and the same type: the most
  recently connected one wins.
- Text styles exist only in design files. With a FigJam board selected the
  text-style tools say so and name `select_file`; `create_text` still works
  there with `font_family`/`font_style`.
- The plugin has to stay open in each file. A plugin window closed by Figma
  (tab closed, plugin re-run) reconnects when it is opened again.

## Fonts and text styles

```
> list_fonts { family: "futura" }
  Futura PT: Light, Book, Medium, Demi, Bold, Heavy, Extra Bold (+ Oblique); Futura PT Cond …
> list_text_styles { prefix: "Report/" }
  Report/H1 = Futura PT Demi 26 …
> create_text_style { name: "Report/Body", font_family: "Futura PT", font_style: "Book",
                      font_size: 10, line_height: "140%", letter_spacing: 0 }
  { created: false, … }               # same name = update only the given fields
> create_text { x: 48, y: 64, content: "Executive summary", text_style: "Report/H1", parent_id: "12:3" }
> apply_text_style { node_ids: ["12:3"], style: "Report/Body", descendants: true }
```

- `create_text` without `text_style` loads `font_family`/`font_style`. A
  style that does not exist (Futura PT has `Book`, not `Regular`) is an
  error that lists the installed styles; nothing falls back to Inter.
- Variables: `list_variable_collections`, `list_variables`,
  `bind_variable(s)` (fills, strokes, padding, gaps, radius, …),
  `get_variable_defs` — all plugin-side, any plan.
- `move_to_page { node_ids, page_name, x?, y? }` moves finished pages or
  specimens between pages without switching the current page.

## FigJam diagram → design file

The Plugin API cannot copy nodes between files. With both files connected,
`transfer_nodes` does it through SVG: export in the source file, then
`createNodeFromSvg` in the target.

```
> transfer_nodes { from_file: "lenekob [figjam]", node_ids: ["3:120"],
                   to_file: "lenekob [figma]", parent_id: "40:2", x: 48, y: 300,
                   text: "editable", text_style: "Report/Caption" }
  { to: { created: [{ id: "41:7", name: "Funnel", width: 520, height: 240 }],
          text_nodes: 9, text_styled: 9, fonts: ["Futura PT Book"] } }
```

- Pass a section or frame id to bring the whole diagram as one frame.
- `text: "outline"` keeps the exact FigJam look, text becomes vectors
  (not editable, not restylable).
- `text: "editable"` keeps text as TEXT nodes; `text_style` then puts every
  one of them on a design-file text style (e.g. Futura PT captions).
- `scale` resizes after import (FigJam diagrams are often drawn large).
- The result is plain vectors and frames: no live connectors, no stickies,
  no FigJam shapes. Edit the diagram in FigJam and transfer again; delete the
  old copy first.
- Manual alternative: select in FigJam, Ctrl+C, then Ctrl+V in the design
  file. Figma converts FigJam objects into design layers itself; nothing can
  trigger that from a plugin.

What survives the SVG trip (checked live on 2026-11-11, a FigJam section
with two rounded shapes and an elbow connector):

| | `outline` | `editable` + `text_style` |
|---|---|---|
| Shapes, strokes, corner radii, connector and arrowhead | as in FigJam | as in FigJam |
| Sticky | coloured square with its shadow and the author label | same; the author label is a TEXT node too (hide the author in FigJam, or delete it after the transfer) |
| Section | white rounded frame with its border (FigJam title is not exported) | same |
| Text | vectors in the FigJam font (Inter Medium), exact look | TEXT nodes; the style replaces font and size (Futura PT Book 10 for `Report/Body`) |
| Text position | exact | each label keeps its source anchor after the restyle: shape and connector labels stay centred, sticky and left-aligned text keeps its top-left, a sticky's author label its bottom-left; right-aligned FigJam text keeps its right edge |
| Editability in the design file | vectors only | text editable, shapes are vectors |
| `scale: 0.5` | width and height halve | same; text is restyled after scaling, so the style's size wins |

A section 600x200 comes in as a 680x280 frame: the export covers its render
bounds. Inside a FigJam section, child x/y are relative to the section.

## Live check

```powershell
npm run smoke:claude-route -- --read-only   # fonts, styles, collections, pages; writes nothing
npm run smoke:claude-route                  # + throwaway smoke-cc-* nodes, removed at the end
```

It runs the real MCP server against the connected files: fonts (`--family`,
default Futura PT), text styles (`--styles`, default `Report/`), creating
text from a style, the no-fallback error, create/update/apply a temporary
text style, binding a COLOR and a spacing FLOAT variable, `move_to_page`
there and back, and, when a FigJam board is connected, drawing a two-shape
diagram there and transferring it both ways (`screenshots/smoke-claude-route/`).

## Verified

2026-11-11 against `lenekob` (design) — ALL PASS: Futura PT Light / Book /
Medium / Demi / Bold listed; 13 `Report/*` styles read; text created from
`Report/H1`; `Futura PT Regular` rejected with the installed list; text
style created, updated, applied (node, descendants, range); `color/text/primary`
bound to a fill and `spacing/4` to padding; `move_to_page` to Page 1 and back.

2026-11-11, both `lenekob [figma]` and `lenekob [figjam]` connected — ALL
PASS: a bare `lenekob` rejected as ambiguous; no selection rejected with the
list; text-style tools in FigJam give the "design files only" error; test
diagram drawn in FigJam, transferred `outline` (680x280, text as vectors)
and `editable` + `Report/Body` + `scale: 0.5` (2 TEXT nodes restyled to
Futura PT Book); both files swept clean afterwards.

Anchors (same run): `Brief` / `Design` keep their centre to 1.5 px with Inter 16 → Futura PT Book 10, the sticky text keeps its top-left; the response reports `text_anchors` (`center`, `left`, `right`, `unmatched` — unmatched text keeps its top-left). Multi-line text that the SVG splits into one TEXT per line keeps each line's anchor; line gaps stay as in the source.

Not covered by the check: FigJam tables, images, widgets, very
large boards (SVG size), and the plugin's `get_screenshot` render-bounds fix
(needs the plugin re-run in Figma to load the new build).

## Example session

```
> Use figma-desktop. Build the A4 page "03 Market" on page "Brief" from the
  outline in brief/03.md with the Report/* styles and the Spacing variables.
  mcp__figma-desktop__list_files → select_file "lenekob [figma]"
  mcp__figma-desktop__list_text_styles {prefix: "Report/"}
  mcp__figma-desktop__list_variables {name_pattern: "spacing|color"}
  mcp__figma-desktop__create_frame {x: 0, y: 0, width: 595, height: 842, name: "03 Market"}
  mcp__figma-desktop__set_auto_layout … → bind_variables (padding, gap, fill)
  mcp__figma-desktop__create_text {…, text_style: "Report/H1"} ×N
  mcp__figma-desktop__transfer_nodes {from_file: "lenekob [figjam]", to_file: "lenekob [figma]", …, text_style: "Report/Caption"}
  mcp__figma-desktop__get_screenshot {node_ids: ["…"]}
```

## Notes

- If the official Figma MCP is connected too, both expose `use_figma`,
  `get_screenshot`, `get_metadata`. Name the server in the request ("use
  figma-desktop") when it matters.
- `get_image` (REST) returns URLs; `get_screenshot` (plugin) returns the
  image inline and saves it under `screenshots/`.
- REST tools need `FIGMA_TOKEN` in the server's `.env`; canvas tools do not.
- The server's responses are capped at 20 000 characters; ask for
  `format: "raw"` or a smaller `max_depth` when an outline is cut.
- After `npm run build`, re-run the plugin in Figma to load the new plugin
  build (`bridge_status` shows the build stamp). A daemon from an older build
  keeps running until it is stopped; stop it (it restarts with the next MCP
  server) to get multi-file routing.
