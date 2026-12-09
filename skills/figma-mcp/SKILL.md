---
name: figma-mcp
description: Read and edit Figma files through the gemma-figma-mcp server (REST tools + a live-canvas plugin bridge). Use for any Figma task — inspect a file or page, create or edit frames, text, shapes and auto-layout, take screenshots, run Plugin API JavaScript with use_figma, draw flowcharts, add FigJam stickies, or work with Code Connect.
version: 0.1.0
metadata:
  hermes:
    tags: [figma, design, mcp, canvas]
    category: design
---

# Figma via gemma-figma-mcp

Tool names below are bare (`get_screenshot`). Your client prefixes them with the server name from its config (`mcp__gemma_figma__get_screenshot` in Hermes when the server is registered as `gemma_figma`, `mcp__figma-desktop__get_screenshot` in Claude Code when registered as `figma-desktop`, see `docs/pipelines/claude-code.md`).

## 1. Before you start

1. **Act directly.** When the user asks for something concrete ("create a frame", "move node 12:34", "what is selected"), call that tool right away. Do not check connectivity first: every canvas tool reports a clear error if the daemon or plugin is missing.
2. Call `bridge_status` only **once at the start of a session**, when the user asks whether Figma is connected, or **after a canvas tool fails** with "not reachable" / "not connected". It reports the open file, editor type, current page and plugin build.
3. Canvas tools act on **the file and page currently open in Figma desktop**, not on a `file_key`. Several files can be connected at once (the plugin running in each, e.g. a design file and a FigJam board): then `list_files` shows them and `select_file(target)` picks the one canvas tools act on — use the `target` it lists (`lenekob [figma]`, `lenekob [figjam]`), since a board and a design file often share a name; with one file connected no selection is needed. Text styles exist only in design files. REST tools take `file_key` or a full Figma URL and work without the plugin (`get_metadata`, `get_node`, `get_components`, `get_styles`, `get_image`, comments, libraries, Code Connect scan).
4. If the plugin is disconnected, tell the user to open Plugins → Development → Haron and press Reconnect. Do not retry in a loop.
5. **Checkpoint before big edits.** Call `save_version(title)` before rebuilding or deleting more than one top-level frame, or before a long batch on a file the designer has worked on. Every tool call is one undo step in Figma, so the designer can also step back call by call with Ctrl+Z.

## 2. Workflow

1. **Inspect first.** `get_current_page` for page + selection, `find_nodes` (regex on name, optional type) to locate things, `get_screenshot` to see them. Never create on top of unknown content.
2. **Prefer structured tools** (`create_frame`, `create_text`, `set_fill`, `set_auto_layout`, `create_instance`, `insert_icon`, `bind_variable`, `set_effects`, `apply_style`, `set_constraints`, …) over `use_figma`. They validate inputs and load fonts for you. Use `use_figma` only when no structured tool covers the need (bulk edits, unusual node types).
2a. **Icons are never drawn from lines or text.** Use `insert_icon` (Lucide) or `create_from_svg`. If a design system has icon components, `create_instance` them instead.
2b. **Reuse the design system.** Before building a button, card, input or nav from scratch, check `list_components` (this file) or `search_design_system` (team library) and place `create_instance`; set its `properties`.
2d. **Text uses the file's text styles and the machine's fonts.** The plugin runs in Figma desktop, so installed and Adobe fonts (e.g. Futura PT) work. `list_text_styles(prefix)` first; create text with `create_text(text_style: 'Report/Body')` and restyle with `apply_text_style(node_ids, style, descendants?)`; new styles with `create_text_style` (upserts by name). A font or style that is not installed is an **error listing the installed styles** of that family: pick one of those, never substitute Inter. `list_fonts(family)` shows what is installed.
2c. **Reference image: describe first, build second.** When the user gives a screenshot or a reference frame, first return a numbered structural spec (sections top to bottom, grid, proportions as fractions of the width, type sizes relative to each other, spacing rhythm, what is deliberately empty) and wait for corrections. Build only from the approved spec, with this file's tokens and components; take layout from the reference, never its colors, fonts or copy unless asked. Put the reference on the canvas (`import_image_to_figma`) so you can screenshot it next to the build and compare.
3. **Build top-down.** Create the container frame, then children with `parent_id`. Apply `set_auto_layout` on the container **before** adding many children when the layout is a stack or row.
4. **Verify once per batch.** After a group of related writes, take **one** `get_screenshot` of the container. Do not screenshot after every call, and do not repeat a screenshot when nothing changed. Screenshot frames, not page ids; a frame without a fill exports transparent, so dark content on it looks blank.
4a. **Critique once per screen.** When a screen or section is built, run `critique_design` on its root, fix every primary finding with the tool it names, run it once more, then screenshot. See `references/critique.md`.
5. **Fix, don't rebuild.** If the screenshot shows a problem, change the specific node (`move_node`, `resize_node`, `set_text`) rather than deleting and recreating.
6. **Keep ids.** Every write returns `{ id, name, type }`. Reuse those ids for later calls; do not guess ids and do not re-find by name if you already have the id. After a context compaction or a long pause, confirm an old id with one `get_node_spec` before writing to it; an id that now names a different node is worse than one lookup.
7. **Stop when done.** Report what was created with node ids and one final screenshot path.

## 2b. House rules (the designer's standing preferences)

1. **Native layout only.** Spacing is `itemSpacing`, padding, `layoutGrow`/FILL and named HUG wrapper frames. Never invisible spacer rectangles, placeholder nodes or empty frames used as gaps. A fixed-height screen that pins a group to its bottom (CTA + legal under a hero) uses `primaryAxisAlignItems = 'SPACE_BETWEEN'` on the screen frame with a HUG wrapper per group - not a growing `Spacer` frame.
2. **Nothing overflows an auto-layout frame** except children with `layoutPositioning = 'ABSOLUTE'`. If a child does not fit, make the parent HUG on that axis (and its ancestors, up to the root) instead of leaving it clipped.
3. **One component family per page**, named `Components / <Family>`; each variant is its own COMPONENT with the exact variant name, combined with `combine_as_variants` when the family is complete.
4. **Pages are built from instances.** Where an organism or atom exists, place `create_instance`, never a plain copy of its look.
5. **Replies for design-system work are ids**: page + node ids per family, no tables, no questions, then one screenshot per family.
6. **Breakpoints get their own type scale.** A 390 px frame does not reuse the 1440 px display size; ask for or propose the mobile scale (display 56, h2 32, body 16 as a default).
7. **A client-supplied wireframe/HTML is built 1:1, then the designer edits.** When a binding wireframe exists, reproduce its block order, copy verbatim (example texts included), font sizes, paddings, column widths and even disputed elements (keep them as layers named `… (confirm)`); do not add kickers, icons, rewritten copy or "improvements" — the designer corrects by hand («зроби 1 в 1, я все одно буду правити»). Put the wireframe's sizes into the type-scale primitives so a later scale change is one edit.
8. **Mobile and desktop in the same pass.** A master template is not done until both `Master / Mobile 390` and `Master / Desktop 1440` exist (same block order, desktop from the same components with the desktop type tokens); do not report mobile as finished and wait to be reminded. **Desktop is a clone of the finished mobile, not a second build**: `clone()` the mobile master → `setExplicitVariableModeForCollection(Typography, Desktop)` → `resize(1440, h)` → every section `padding 64 / 170` (1100 content) + `counterAxisAlignItems='CENTER'` → reflow only the layout axis: hero row HORIZONTAL (still ~420x525 FIXED, headline col FILL, CTA HUG), proof cards HORIZONTAL with each card FILL, offer = one HORIZONTAL row of (offers+CTA+terms | steps), wheel HORIZONTAL (illustration | left-aligned text), FAQ and closing FIXED 760. Strip hard `\n` from headings that were wrapped by hand for 390. Delete the old desktop only after the clone is screenshotted; absolute decorations (fire overlay, coins) get re-sized and re-placed by hand.
9. **Per-region/per-campaign copy lives in string variables with modes.** Offer numbers, terms lines, routes, age go into a `Semantic` collection with modes (e.g. Ontario/Alberta) and are bound to `characters`; a mode check is a `clone()` of the master with `setExplicitVariableModeForCollection(collection, modeId)` - never a second hand-edited frame.
10. **Screen-based briefs: the first mobile section is the full device height.** When the brief counts "screens" (390x844, "2-4 screens"), `Screen 1 / Hero` is FIXED 844 px with the still full-width (362x452 for 4:5), H1 under it and copy + CTA + legal pinned to the bottom with padding-bottom ~72 for the site's sticky menu; the hero does not hug its content.
11. **AI-generated illustrations are a variant set, one per image.** `Components / Illustration`, each variant a 128x128 COMPONENT named `Name=<subject>-v<n>`: VERTICAL auto-layout, FIXED both axes, padding 0, no fill, `clipsContent=true`, holding one rect `Image` sized FILL x FILL whose `fills` are copied from the `import_image_to_figma` rectangle with `scaleMode:'FIT'` (then delete the import). FILL+FIT is what makes a slot instance resized to 64x64 scale the picture; an absolutely placed 128 rect inside a 64 slot overflows the card. Add later variants by `clone()` of an existing variant + `set.appendChild(clone)`, then re-grid the set. Card slots get an instance and switch with `setProperties({ Name: '...' })`; the slot frame must have no fill, or the old icon container's grey shows behind the cutout. A slot instance whose inner rect still carries a stale position override (writes fail with `relative-transform cannot be overridden`) is recreated from the variant with `createInstance()`, not repaired.
13. **Fills, textures and strokes belong to the designer; never rewrite a `fills` array on a node he has styled.** The plugin API refuses to write any `fills` array that contains a PATTERN paint (`Invalid discriminator value ... at [i].type`), so the only way to push a bound gradient through is to drop the pattern - which silently destroys his texture and cannot be restored by script. Before any colour binding: `fills.some(f => f.type === 'PATTERN')` → skip the node and list it for him to bind by hand; bind the rest with `bind_variables` / `setBoundVariableForPaint` on single SOLID paints. The standing division: tokens, text styles, components, auto-layout, modes - mine; fills/textures/decoration placement - his («філи я сам поставлю»). Everything I produce must be a native primitive he can edit in the UI; scripted bulk work is fine, hidden state is not.
14. **When the designer has reworked a frame, inventory before touching it.** `get_node_spec` the master and `find_nodes` the Components page first: he may have made his own family next to mine under another name (`Illustration 2` beside `Components / Illustration`) - point slots at HIS set, never swap his instances back to mine. After he edits a master component, its instances keep stale overrides (old gradient, old text style, old copy) - `resetOverrides()` each instance, then re-apply only `characters`; load the font before setting characters.
15. **A screenshot with «нічого не чіпай» shows the CURRENT state, not a target.** Do not "restore" it - write nothing, confirm in one line. «поверни як було» after a rejected change means the last state he approved; when two earlier states are plausible, ask one line rather than rebuild twice (each guess is another edit he has to undo). When he says he will do a property himself («філи я сам поставлю»), that property is off-limits even incidentally - skip any step that would touch it and say so.
12. **Typography is tokenised, not just sized.** Family, weight, size and line-height live in variables, every text node carries a Text Style, and a `Typography` collection with Mobile/Desktop modes switches a whole frame. Procedure and pitfalls: `references/typography-tokens.md`.

## 3. Tool map by task

| Task | Tools |
|------|-------|
| What is open / selected | `get_current_page`, `get_selection`, `bridge_status` |
| Several open files (design + FigJam) | `list_files`, `select_file('name [figma]' \| 'name [figjam]' \| unique name \| 'figma' \| 'figjam')` |
| Fonts and text styles | `list_fonts(family)`, `list_text_styles(prefix)`, `create_text_style(name, font_family, font_style, font_size, line_height?, letter_spacing?, …)`, `apply_text_style(node_ids, style, descendants?, range?)`, `create_text(…, text_style)` |
| Find nodes on the page | `find_nodes(name_pattern?, type?, limit?)` |
| See it | `get_screenshot(node_ids?, format?, scale?)` — omit `node_ids` for the selection |
| Create | `create_frame`, `create_rectangle`, `create_ellipse`, `create_text`, `create_line`, `clone_node` |
| Edit | `move_node`, `resize_node`, `set_fill`, `set_stroke`, `set_text`, `rename_node`, `set_auto_layout`, `group_nodes`, `delete_nodes`, `set_selection` |
| Understand a design before coding or editing it | `get_node_spec(node_id?)` — one line per layer: layout, sizing, fills with `{variable}` names, typography, instances + props |
| Pages | `list_pages`, `set_current_page(page_id \| name)`, `move_to_page(node_ids, page_name \| page_id, x?, y?)`, `zoom_to(node_ids)` |
| Design-system components | `list_components(scope?)`, `create_instance(component_key \| component_id, x, y, properties?)`, `get_instance_properties`, `set_instance_properties`, `swap_instance`, `create_component`, `combine_as_variants`, `detach_instance` |
| Variables / tokens (any plan) | `list_variable_collections`, `list_variables`, `create_variable_collection(name, modes)`, `create_variables(collection_id, [...])` (many at once; prefer over repeated `create_variable`), `set_variable_value`, `bind_variables([{node_id, field, variable_id}, …])` (many at once), `get_variable_defs(node_id)` |
| Icons and vectors | `search_icons(query)` → `insert_icon(name, x, y, size, color)` (Lucide, 2000+ icons); `create_from_svg(svg, x, y)` |
| Review a built screen | `critique_design(node_id)` — ~40 deterministic rules (contrast, type scale, nested cards, spacing, overflow, buzzwords, tokens); each finding names the node and the fixing tool. `list_critique_rules` for the catalogue. Recipes: `references/critique.md` |
| Paint, effect, grid styles | `list_styles(type?)`, `create_paint_style(name, color \| gradient)`, `create_effect_style(name, effects)`, `create_grid_style(name, grids)` (all upsert by name), `apply_style(style, target: fill \| stroke \| effect \| grid, node_ids)` |
| Shadows and blur | `set_effects(node_ids, [{type: DROP_SHADOW, y, blur, color: '#00000026' \| {variable}}, …])`; `[]` clears |
| Component properties | `add_component_property(component_id, name, TEXT \| BOOLEAN \| INSTANCE_SWAP, default)` → `bind_component_property(component_id, property, layer_id)`; `edit_component_property`, `delete_component_property`. Recipe: `references/snippets.md` §9b |
| Themes (variable modes) | `add_variable_mode(collection, name)`, `rename_variable_mode`, `set_explicit_mode(node_ids, collection, mode \| 'inherit')` to preview a frame in Dark |
| Library variables | `list_library_variables(collection_key?)` → `import_library_variable(key)` → `bind_variables` (full profile) |
| Grid layout, layout grids, constraints | `set_auto_layout(direction: GRID, columns, rows, column_gap, row_gap)`; `set_layout_grids(node_ids, grids \| style)`; `set_constraints(node_ids, horizontal, vertical)` (plain frames only) |
| Vector operations | `boolean_operation(UNION \| SUBTRACT \| INTERSECT \| EXCLUDE, node_ids)` (SUBTRACT: first id is the base), `flatten_nodes`, `outline_stroke` |
| Hand-off to developers | `set_annotations(node_id, annotations: [{label, category?, properties?}], mode)`, `list_annotation_categories`, `add_measurement(from_id, from_side, to_id, to_side)`, `clear_measurements`, `export_nodes(node_ids, PNG \| JPG \| SVG \| PDF, scales?, workspace, folder)`, `get_css(node_id)` |
| Prototype | `set_reactions(node_id, [{trigger: click, action: navigate, destination: 'Step 2', transition: smart_animate, duration_ms: 300}])`, `get_reactions(node_id, scope?)`, `set_flow_starting_points([{name, frame}])` |
| Images into frames (URLs, files, Google Flow) | `place_images(sources: [{url} \| {workspace, path} \| {workspace, folder, pattern}], frame_id, layout: stack \| fill \| grid)` — one layer per image; `set_image_fill(node_id, source)` for a placeholder; Google Flow: `list_flow_images(project)` → `place_images` with `workspace: 'flow'` |
| Analysis and architecture boards (FigJam) | `create_section(name, x, y, width, height, color)`, `create_table(rows, x, y, header?, column_widths?, parent_id?)` → `fill_table(table_id, rows, start_row?)` / `get_table(table_id)`, `create_sitemap(root: {title, count?, children: [...]}, x, y)`, plus `create_flowchart`, `create_sticky`, `create_connector`. Recipe: `references/snippets.md` §9f. The `architecture` profile offers only these and the basics |
| Many texts at once (copy edits, translation, tables) | `scan_texts(node_id?)` → `set_texts([{node_id, text}, …])` (≤500 per call, fonts loaded, bad ids reported) — never one `set_text` per layer |
| Same look on many instances | tune one instance, then `get_instance_overrides(id)` → `copy_instance_overrides(source_id, target_ids, swap?)` (layers matched by path; another component skipped unless `swap: true`) |
| Anything else on canvas | `use_figma(code)` — see §4 and `references/snippets.md`. The designer can turn raw code off in the plugin window ("Allow raw code"); then `use_figma` fails with that message: use the structured tools and do not retry it |
| Read a file without the plugin | `get_metadata` → `get_node(node_ids)`; `get_file` only with `depth` |
| Export images | `export_nodes` (files into a workspace), `get_screenshot` (plugin, saved to disk + inline) or `get_image` (REST, URLs) |
| Images from disk onto canvas | `list_workspaces` → `register_workspace(name, abs_path)` if the project dir is not listed → `import_image_to_figma(workspace, relative_path, x, y)`; reuse the imported rect's `fills[0]` (spread with `scaleMode:'FILL'`) to fill image slots in components |
| Fill placeholder frames with photos | gray-fill walk → Unsplash napi (curl) → labeled contact sheet → import → clone fills → `references/stock-photos.md` |
| Diagrams | `create_flowchart(nodes, edges)`, `mermaid_to_canvas(mermaid)` |
| FigJam | `create_sticky`, `create_connector` (with the FigJam board selected) |
| FigJam diagram → design file | `transfer_nodes(from_file, node_ids, to_file, parent_id?, x?, y?, text: 'editable' \| 'outline', text_style?)` — SVG export in FigJam, `createNodeFromSvg` in the design file; see `docs/pipelines/claude-code.md` |
| Design system | `index_design_system(team_id)` once, then `search_design_system(query)` |
| Code Connect | `scan_code_connect(dir)`, `find_node_mapping`, `generate_code_connect`, `save_code_connect` |

Full parameter list: `references/tools.md`.

## 4. Rules for `use_figma`

The snippet is the body of an async function. `figma`, `selection`, `currentPage` are in scope. Only the value you `return` comes back; `console.log` is lost. The response is `{ result, created_ids?, changed_ids?, deleted_ids? }` — ids are collected for you (best effort), and `screenshot: true` adds a PNG of what you created. If the snippet throws, the nodes it created are deleted again (the error says how many), so a retry starts from a clean canvas.

**Helpers in scope** (plain functions, use them instead of the verbose API):

| Helper | Does |
|--------|------|
| `createAutoLayout('VERTICAL' \| 'HORIZONTAL', props?)` | frame with auto-layout on, hugging both axes; `props` go through `set` |
| `set(node, { name, width, height, fill: '#hex', stroke: '#hex', padding: 16, itemSpacing: 8, cornerRadius: 8, ... })` | assigns many properties at once; `width`/`height` use `resize()`; `layoutMode` applied first |
| `query(figma.currentPage, 'FRAME[name^=Card] > TEXT')` | CSS-like search under a node: type, `[name=…]`, `[name*=…]`, `[name^=…]`, `[name$=…]`, `[visible=false]`, `#id`, `*`, descendant, `>`, `,`. For a known id use `await figma.getNodeByIdAsync('12:34')` instead |
| `await loadFontsFor(node)` | loads every font used in a text node or subtree before you edit it |
| `hex('#0d99ff')` → `{r,g,b}`; `solid('#0d99ff80')` → SOLID paint with opacity | colors without 0–1 arithmetic |

On an error the response carries `Hint:` and `safe_to_retry:`. `true` means fix the snippet and resend. `false` means re-read the canvas first.

1. **`return` a small object** with the ids you created or changed: `return { created: [f.id], changed: [t.id] }`. Returning a node returns only its summary.
2. **Colors are 0–1**, never 0–255. Paint `color` is `{r, g, b}` only; opacity goes on the paint: `{ type: 'SOLID', color: {r:0.05,g:0.6,b:0.95}, opacity: 0.5 }`.
3. **Fills and strokes are read-only arrays**: build a new array and assign it. Never `node.fills[0].color = …`.
4. **Load the font before touching text**: `await figma.loadFontAsync({ family: 'Inter', style: 'Regular' })` before `characters`, `fontSize`, `fontName`. For existing text, load its current font: `await figma.loadFontAsync(node.fontName)`. Style names are exact and family-specific (`'Semi Bold'` for Inter, `'SemiBold'`/`'ExtraBold'` for Work Sans); check with `figma.listAvailableFontsAsync()` if unsure.
5. **`await` every async call**: `getNodeByIdAsync`, `loadFontAsync`, `setCurrentPageAsync`, `importComponentByKeyAsync`, variables APIs.
6. **Pages**: switch with `await figma.setCurrentPageAsync(page)`. Assigning `figma.currentPage = page` throws. Switch at most once per call.
7. **Auto-layout order**: create frame → `layoutMode = 'VERTICAL' | 'HORIZONTAL'` → `appendChild(child)` → only then `child.layoutSizingHorizontal = 'FILL' | 'HUG' | 'FIXED'`. `HUG`/`FILL` fail on nodes that are not yet inside an auto-layout parent. `resize()` resets sizing to FIXED, so resize before setting `layoutSizing*`.
8. **Wrapping text**: `textAutoResize = 'HEIGHT'` plus `resize(width, 1)`; `WIDTH_AND_HEIGHT` (default) ignores FILL.
9. **Place page-level nodes away from (0,0)**; nodes inside a parent are positioned by the parent.
10. **Type-check before type-specific properties**: `if (n.type === 'TEXT')` or `'characters' in n`. Optional chaining does not help.
11. **Never call `figma.closePlugin()`, `figma.notify()`, or `figma.ui.*`** inside a snippet.
12. **No `while(true)`, no sleeping.** Snippets have a 30 s timeout (`timeout_ms` up to 120 s).
13. **One `use_figma` at a time.** Concurrent snippets interleave on the single plugin connection and corrupt each other's state. Other canvas commands (imports, screenshots, structured tools) can be batched in parallel — snippets cannot.
14. **Resolve every pre-existing id before converting anything.** Rollback on a thrown error deletes the nodes the snippet created — and a node consumed by `createComponentFromNode` counts as created, so a typo in a later id wipes an existing icon. Start with `for (id of ids) { if (!(await figma.getNodeByIdAsync(id))) throw new Error('missing '+id) }`, then convert.
15. **Keep font-loading text edits to ~8–10 per snippet.** A batch that `loadFontAsync`+`characters` across three frames returns `Plugin request 'exec' timed out` even with `timeout_ms` raised — but the edits before the timeout **are applied**. After a timeout, verify with a read-only snippet (`.characters`, `.height`) and continue from where it stopped; never re-run the whole batch.
16. **Children of instances cannot be removed** — set `visible = false`; auto-layout drops the hidden child's gap, so the layout is identical to removal.
17. **Never read `n.mainComponent` inside a `findAll` callback** (dynamic-page access throws "Cannot call with documentAccess" and the whole callback crashes). Collect `findAll(n => n.type === 'INSTANCE')` first, then `for` ... `await n.getMainComponentAsync()` and compare `mc.name` / `mc.parent.name` (variant sets).
18. **`getNodeByIdAsync` returns `null` for nodes on a page that is not current.** When a snippet touches masters on `Master` after working on `Components`, start it with `await figma.setCurrentPageAsync(figma.root.children.find(p => p.name === 'Master'))`; "cannot read property of null" after a page change is this, not a deleted node.

Worked examples: `references/snippets.md`. Wrong/right pairs: `references/gotchas.md`.

## 5. Error recovery

| Error contains | Cause | Fix |
|----------------|-------|-----|
| `Bridge daemon not reachable` | daemon died | call `bridge_status` once (it restarts the daemon); if still unreachable, ask the user to check `daemon.log` or run `start-bridge.bat` |
| `Figma plugin not connected` / `disconnected before response` | plugin window closed | ask the user to reopen the plugin and press Reconnect |
| `Several Figma files are connected` / `names several connected files of different types` | more than one file has the plugin running and none (or an ambiguous name) is selected | `select_file` with one of the `name [type]` targets in the error |
| `Text styles exist only in Figma design files` | a FigJam board is selected | `select_file` the design file |
| `Font not available: <family> <style>. Installed styles of …` | the style name does not exist for that family (Futura PT has Book, not Regular) | use one of the listed styles, or a text style |
| `Node not found` / `does not exist` / `cannot read property ... of null` | wrong id, node on another page, node was deleted | `setCurrentPageAsync` to the node's page first (rule 18); otherwise `find_nodes` again; do not reuse ids from a failed call |
| `unloaded font` | text edited without `loadFontAsync` | load the font (rule 4) and retry |
| `layoutSizing` / `must be an auto-layout frame` | HUG/FILL before parenting | append to an auto-layout parent first (rule 7) |
| `Expected 'FIXED' \| 'AUTO'` | mixed up `primaryAxisSizingMode` (frame) with `layoutSizing*` (child) | use `'AUTO'`/`'FIXED'` on the frame |
| `Property value out of range` | color channel > 1 | divide by 255 |
| `timed out` | snippet too big or looping | split the work; check for unresolved promises |
| `Required value missing at [0].imageHash` / `Unrecognized key(s): 'imageRef'` | ImagePaint built with the wrong key | clone the full paint from an existing image node (gotchas.md, "Image fills") |
| `Figma API error 403` (incl. `Token expired`) | token lacks scope or expired, or Variables REST on a non-Enterprise plan | skip REST entirely: every read/write in this workflow works plugin-side (`use_figma`, `get_current_page`, `find_nodes`, `figma.variables.*`) once the plugin is connected |
| `documentAccess: dynamic-page without calling figma.loadAllPagesAsync()` | `figma.root.findAll` under dynamic-page access | iterate `figma.root.children` and `findAll` per page (or `await figma.loadAllPagesAsync()` once) |
| `Invalid discriminator value ... at [i].type` on `fills =` | the array holds a PATTERN (texture) paint the API cannot write back | do not write that node's fills at all (house rule 13); list it for the designer |
| `cannot be overridden in an instance: relative-transform` | moving/resizing a child of an instance that already has a position override | recreate the instance from its variant (`createInstance()`), place it, remove the old one |

If the same error happens twice, stop and report it to the user instead of retrying a third time.
