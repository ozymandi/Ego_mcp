# Tasks

Constraints for every group: do not change the designer's Figma files; live smoke checks create and delete nodes, so they run only on a scratch file the designer names, after consent; never print the token; commit only after the designer approves. After each group update `task.md` (phase 12: status, done, next step, open questions). Each new tool goes into `src/profiles.ts`, the skill tool map and the generated `references/tools.md` in the same group; `npm run build` (profile check) and `npm run check:gemini` stay clean.

## 1. Safety: version checkpoints and undo steps (~1.5 h)

- [x] 1.1 Plugin `execCode`: call `figma.commitUndo()` at the end of every exec (all tools go through exec; read-only calls leave no undo step); verify typecheck and, live on the scratch file, that one Ctrl+Z reverts one tool call
- [x] 1.2 `save_version` (title required, description optional, returns version id); verify the empty-title error server-side
- [x] 1.3 Skill rule: `save_version` before rebuilding or deleting more than one top-level frame; one tool call = one undo step; verify the SKILL.md text and regenerate `references/tools.md`

## 2. Styles and effects (~4.5–6 h)

- [x] 2.1 `src/tools-styles.ts`: shared effect schema, colour-or-variable paint helper, design-file guard; verify typecheck and the guard message on a FigJam editor type (unit check on the generated snippet)
- [x] 2.2 `create_paint_style` (solid, linear and radial gradient, variable-bound; upsert by name); verify by unit check of the generated snippet and a live smoke check later
- [x] 2.3 `create_effect_style`, `create_grid_style` (upsert by name) and `list_styles` (type and name filter)
- [x] 2.4 `apply_style` (fill, stroke, effect, grid; type-mismatch error; per-node skips)
- [x] 2.5 `set_effects` (drop and inner shadow, layer and background blur, variable-bound shadow colour, empty list clears)
- [x] 2.6 Skill: tool map rows and a styles recipe in `references/snippets.md` or gotchas; verify `npm run docs:tools` output lists the new tools

## 3. Component properties (~2–3 h)

- [x] 3.1 `add_component_property` (TEXT, BOOLEAN, INSTANCE_SWAP with default and preferred values; error on non-components)
- [x] 3.2 `edit_component_property` and `delete_component_property` (by key or name)
- [x] 3.3 `bind_component_property` (TEXT → characters, BOOLEAN → visible, INSTANCE_SWAP → mainComponent; type-mismatch error); verify that `get_instance_properties` sees the new properties (live smoke check later)
- [x] 3.4 Skill: component recipe updated (create → properties → bind → variants)

## 4. Variable modes and library variables (~2–3 h)

- [x] 4.1 `add_variable_mode`, `rename_variable_mode` (plan-limit error rewritten)
- [x] 4.2 `set_explicit_mode` (by name or id; "inherit" clears)
- [x] 4.3 Manifest `permissions: ["teamlibrary"]`; `list_library_variables`, `import_library_variable` with the old-plugin error; verify the manifest still loads in `doctor` and the release check
- [x] 4.4 Skill: modes and library notes

## 5. Layout and vector (~3–4.5 h)

- [x] 5.1 `set_auto_layout` GRID direction (columns, rows, gaps); verify HORIZONTAL and VERTICAL snippets are unchanged (snapshot of the generated code before and after)
- [x] 5.2 `src/tools-layout.ts`: `set_layout_grids` (columns, rows, grid; style by name; empty clears) and `set_constraints` (skips nodes inside auto layout)
- [x] 5.3 `boolean_operation`, `flatten_nodes`, `outline_stroke`
- [x] 5.4 Skill: layout and vector entries

## 6. Hand-off: annotations, measurements, export, CSS (~4–5 h)

- [x] 6.1 `src/tools-handoff.ts`: `list_annotation_categories`, `set_annotations` (add, replace, clear; category by label; pinned properties)
- [x] 6.2 `add_measurement`, `clear_measurements`
- [x] 6.3 `export_nodes` (PNG, JPG, SVG, PDF; scales; safe names with `@2x`; no overwrite unless asked; 50 MB cap) writing through the workspace layer; verify against a temp workspace with a stub plugin response that paths, names and the no-overwrite rule hold
- [x] 6.4 `get_css`
- [x] 6.5 Docs: workflow 03 (atomize for hand-off) gains annotations and export steps

## 7. Prototyping (~2–3 h)

- [x] 7.1 `src/tools-prototype.ts`: compact reaction schema → Figma `Reaction` (navigate, overlay open/swap/close, back, scroll to, URL; transitions; triggers incl. after delay); verify the conversion with unit checks
- [x] 7.2 `set_reactions` (replace or add; destination must be a top-level frame on the page) and `get_reactions` (compact form; `raw` for the rest); verify round trip on unit data
- [x] 7.3 `set_flow_starting_points`
- [x] 7.4 Skill: prototype recipe

## 8. Images: URLs, workspaces, Google Flow (~4–6 h)

- [x] 8.1 Server image loader: URL download (timeout, redirects, 20 MB cap, content-type and magic-byte check), workspace file, folder + pattern; verify against a local HTTP fixture (PNG, HTML page, oversize) and a temp workspace
- [x] 8.2 `place_images` (stack, fill, grid; layer per image named after the source; per-source errors) and `set_image_fill` (FILL, FIT, CROP, TILE)
- [x] 8.3 `list_flow_images` and `setup` registration of the `flow` workspace (`FLOW_PROJECTS_DIR`, default the Flow repo's `projects` folder when present); verify in a temp HOME with a fixture Flow folder, and that `setup` shows the plan first
- [x] 8.4 Skill and `docs/pipelines`: generate in Flow → `list_flow_images` → `place_images`

## 10. Architecture mode for boards (~6–7 h)

- [x] 10.1 Profile `architecture` in `src/profiles.ts` (type, lists, `isProfileName`), accepted by `setup --profile`, the Hermes writer and the profile check; verify server tools/list counts for the profile and that it excludes the design-only tools
- [x] 10.2 `create_section` (name, x, y, width, height, colour, parent); verify the snippet server-side
- [x] 10.3 `create_table`, `fill_table`, `get_table` (FigJam guard, header row, column widths, growing on fill); verify snippets server-side and live on "Haron board"
- [x] 10.4 `create_sitemap` (nested pages, counts, columns, connectors; FigJam guard); verify the layout computation with unit data and live on "Haron board"
- [x] 10.5 Skill and docs: architecture mode in SKILL.md tool map, recipe for an analytics board, README and pipelines profile table

## 9. Integration and release prep (~2 h)

- [x] 9.1 Profiles: every new tool placed; build profile check, `check:gemini` 0 failures, `measure:tools` recorded in `task.md` (core and design payload sizes)
- [x] 9.2 Live smoke checks per group on the designer's scratch files (design: "Haron", FigJam: "Haron board"), with consent; results in `task.md`
- [x] 9.3 `scripts/release.mjs --name` for the release title; version 0.2.0; README phase 12 and tool count

## Workflow follow-up

- Designer approves commits and the release of 0.2.0 "Харон".
- On this machine: `stop`, install the release, `setup` (registers `flow` after review), re-run the plugin, `doctor`.
- Archive the change with `/opsx:archive`.
