# Design

## Context

See proposal.md (Why). Current state, from the code:

- Server-side tools build Plugin API JavaScript and send it to the plugin's `exec` handler (`src/canvas-helpers.ts`: `J`, `resolveNode`, `appendToParent`; pattern in `src/tools-text.ts`). The plugin runs the snippet inside `execCode` (`plugin/src/code.ts`), with optional id tracking and rollback. Most new tools therefore need no plugin change.
- `exportAsync` is already used by `transfer_nodes` and screenshots; images enter the canvas only through `import_image_to_figma` (one workspace file, base64 to the plugin, `figma.createImage`).
- Workspaces (`src/workspaces.ts`, `src/tools-filesystem.ts`) give sandboxed read and write under registered folders; the registry lives in the state folder.
- The plugin manifest has `documentAccess: dynamic-page` (needed for `setReactionsAsync`) and a fixed `networkAccess` list; it has no `permissions`.
- Plugin typings 1.143 expose everything needed: `figma.createPaintStyle/EffectStyle/GridStyle`, `setFillStyleIdAsync` and siblings, `setBoundVariableForEffect`, `addComponentProperty`/`editComponentProperty`/`deleteComponentProperty`, `componentPropertyReferences`, `collection.addMode/renameMode`, `setExplicitVariableModeForCollection`, `figma.teamLibrary.*`, `figma.variables.importVariableByKeyAsync`, `layoutMode: 'GRID'` with `gridRowCount`/`gridColumnCount`/gaps, `layoutGrids`, `constraints`, `figma.union/subtract/intersect/exclude/flatten`, `outlineStroke`, `node.annotations`, `figma.annotations.getAnnotationCategoriesAsync`, `page.addMeasurement`, `exportAsync` (PNG, JPG, SVG, PDF), `getCSSAsync`, `setReactionsAsync`, `page.flowStartingPoints`, `figma.saveVersionHistoryAsync`, `figma.commitUndo`.

## Goals / Non-Goals

**Goals:**
- Each tool validates its input with zod, says in its error what to do next, and returns a small result (ids, names, counts), in line with the token-diet rules of the existing tools.
- Group by module, so a model sees related tools together in `references/tools.md`.

**Non-Goals:**
- Changing existing tools' behaviour, except `set_auto_layout` gaining GRID.
- Driving Google Flow from the bridge.
- Publishing or managing team libraries (import only).

## Decisions

### Snippets, not new plugin handlers
New tools follow the existing pattern: build a snippet on the server and run it through `exec`. The only plugin changes are (1) `figma.commitUndo()` after every exec that is not read-only, and (2) receiving image bytes (already supported by the import path).
- Alternative: dedicated plugin request types per tool. Rejected: more surface in two places and a plugin re-run for every tool change.

### Undo steps
`execCode` calls `figma.commitUndo()` at the end of every run (success or failure). Every server tool goes through `exec`, so each tool call becomes one undo step; a read-only call changes nothing and leaves no step. (Decided during implementation instead of a per-tool `write` flag: same behaviour, no flag to forget on new tools.) `save_version` calls `figma.saveVersionHistoryAsync(title, description)`.

### Styles: upsert by name
Same rule as `create_text_style`: look up a local style by exact name; update it if found, create it otherwise. Colours accept hex (`parseColor`) or a variable name resolved through `figma.variables.getLocalVariablesAsync` and bound with `figma.variables.setBoundVariableForPaint`. Effects share one zod schema between `create_effect_style` and `set_effects`. `apply_style` maps the target to `setFillStyleIdAsync`, `setStrokeStyleIdAsync`, `setEffectStyleIdAsync`, `setGridStyleIdAsync` and checks that the style type matches.

### Component properties
Properties are addressed by key or by name (the name part before `#`). Binding uses `componentPropertyReferences` on the layer: `characters` for TEXT, `visible` for BOOLEAN, `mainComponent` for INSTANCE_SWAP. The tools live in `src/tools-components.ts` next to the existing component tools.

### Variables and libraries
`add_variable_mode` catches Figma's limit error and rewrites it as a plan-limit message. `set_explicit_mode` accepts collection and mode by name or id; "inherit" calls `clearExplicitVariableModeForCollection`. Library tools need the manifest permission `"permissions": ["teamlibrary"]`. A plugin run from an older manifest throws on `figma.teamLibrary`; the tool turns that into "re-run the plugin from the current manifest".

### Layout and vector
GRID goes into the existing `set_auto_layout` as a third direction with `columns`, `rows`, `column_gap`, `row_gap`; the other directions keep their arguments. `set_layout_grids` and `set_constraints` are new tools in a new `src/tools-layout.ts`, together with `boolean_operation`, `flatten_nodes`, `outline_stroke`.

### Annotations, measurements, export, CSS
`set_annotations` takes `mode: add | replace | clear`. Categories are resolved by label through `getAnnotationCategoriesAsync`. Measurements use `figma.currentPage.addMeasurement(start, end, { offset, freeText })`. `export_nodes` runs `exportAsync` in the plugin and returns base64 per node and scale. The server decodes and writes into the workspace with the existing path checks (no writes outside the workspace, no overwrite unless `overwrite: true`). File names come from node names, made safe, with `@2x` suffixes. Size cap per call: 50 MB total, or the tool asks to split. `get_css` returns `getCSSAsync()` as is.

### Prototyping
`set_reactions` takes a compact form (`trigger`, `action`, `destination`, `transition`, `duration_ms`) and builds Figma's `Reaction` objects, then calls `setReactionsAsync`. `mode: replace | add`. `get_reactions` returns the same compact form, so a round trip is lossless for what the compact form covers. Interactions the compact form does not cover are listed with `raw: true` and kept on `add`. `set_flow_starting_points` sets `page.flowStartingPoints`.

### Images (group F)
- The server downloads URLs itself (Node `fetch`, 30 s timeout, redirects followed, size cap 20 MB per image, content type and magic bytes checked for PNG, JPG, GIF, WEBP) and sends the bytes to the plugin, which calls `figma.createImage(bytes)`. The plugin manifest's `networkAccess` therefore does not change, and URLs from any host work.
  - Alternative: `figma.createImageAsync(url)` in the plugin. Rejected: every host would have to be in the manifest, and a manifest change needs a plugin re-import.
- Layers are rectangles with an image fill, named after the source file, appended to the target in order. Layouts: `stack` (all at x, y), `fill` (frame size, given scale mode), `grid` (columns and gap, height from the image's aspect ratio). `set_image_fill` reuses the same loader.
- Google Flow: the google-flow skill already downloads generated images into `<Flow repo>/projects/<name>/` (`frames/`, `bible/`, `icons/`). `setup` looks for the Flow projects folder (`C:\Projects\Flow\projects` on this machine; any path with `FLOW_PROJECTS_DIR`) and registers it as the workspace `flow` after showing the plan. `list_flow_images` is a filtered directory listing of that workspace. Flow's own preview URLs (googleusercontent, `=s0` for full size) are plain URLs to `place_images`. When they need a sign-in, the "not an image" error says to download through the google-flow skill first.

### Profiles
- core: `save_version`, `place_images`, `set_effects`.
- design: core plus all of B1, B3, B4, C, D, E and `set_image_fill`, `list_flow_images`.
- full-only: `list_library_variables` and `import_library_variable` (they need a library setup most sessions lack).

The build-time profile check enforces that each tool is placed.

### Architecture profile and boards (group G)
- `architecture` is a fourth profile next to core, design and full, listed in `src/profiles.ts`. Setup, the Hermes writer and the server filter accept it like the others, and the build check treats it as an extra list (a tool may sit in it as well as in core or design).
- `create_table` uses `figma.createTable(rows, cols)` (FigJam only). Cell text goes through `cellAt(r, c).text.characters` after loading the cell font. The header row gets a bold font and a light fill. Columns are sized with `resizeColumn`. `fill_table` inserts rows and columns when the data is larger. `get_table` reads `cellAt().text.characters` back.
- `create_section` uses `figma.createSection()` and `resizeWithoutConstraints`; it works in FigJam and in design files.
- `create_sitemap` lays the tree out without a layout engine:
  - the root is a rounded shape-with-text centred over the columns;
  - each top-level page is a column header shape, columns are placed left to right with a fixed width and gap;
  - descendants are text lines under their column, indented 24 px per level, with the count after a middle dot;
  - connectors run from the root to each column header.
  FigJam only, because shapes-with-text and connectors exist only there.

### Release
Version 0.2.0 named "Харон". `scripts/release.mjs` gets an optional `--name` that goes into the release title (`v0.2.0 — Харон`); the asset name stays `gemma-figma-mcp.tgz`.

## Risks / Trade-offs

- [Plugin API calls differ in FigJam and Dev Mode] → design-only tools check `figma.editorType` first, as the text-style tools do.
- [`commitUndo` after every write changes undo granularity for `use_figma` snippets] → that is the intent (one tool call, one step); documented in the skill.
- [Library tools fail on old plugin builds without the permission] → clear error; `doctor` already flags old plugin builds.
- [Gemini schema subset] → the new schemas avoid free-form maps where a list of `{name, value}` works; `npm run check:gemini` must stay at 0 failures.
- [Large exports or many images in one call] → size caps with a message to split; images are sent to the plugin one at a time.
- [Smoke checks write to the canvas] → they run only on a scratch file the designer names, after consent, and clean up after themselves.

## Migration Plan

1. Implement per group with tests and docs. Build; run `check:gemini`, profile check, `measure:tools`, server-side smoke checks.
2. Live smoke checks on a scratch file, with consent.
3. Release 0.2.0 "Харон"; on this machine: `stop`, install, `setup` (registers `flow` after review), re-run the plugin (new manifest permission), `doctor`.
4. Rollback: reinstall the v0.1.1 release asset; the new tools disappear and nothing else changed.

## Open Questions

- Whether the designer also wants the google-flow skill to call `place_images` itself at the end of a generation run. That is a change in the Flow repository and can follow separately.
