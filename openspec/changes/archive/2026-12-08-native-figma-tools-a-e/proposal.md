# Proposal

## Why

Much of what the Figma Plugin API can do is reachable from the bridge only through `use_figma` (raw Plugin API JavaScript): paint and effect styles, shadows, component properties, variable modes, grid layout, boolean operations, annotations, exports, prototyping, version history. Hosted models cope with that; local models do not. In the live Hermes run the model drifted into raw `figma.variables` JavaScript and failed three times, which is why batch variable tools were added. The designer approved native tools for groups A–E (2026-12-08, estimate 19–26 h, $950–1300) so that local and hosted models get validated, documented tools for this work, and then added group F: images from URLs and from Google Flow projects placed straight into frames, several images per frame as separate layers.

## What Changes

- **A Safety.** `save_version` writes a named version to the file's version history before large agent edits. Each tool that changes the canvas ends its undo step, so Ctrl+Z in Figma undoes one agent tool call, not a whole session.
- **B1 Styles.** `create_paint_style`, `create_effect_style`, `create_grid_style` create or update a local style by name (like `create_text_style`), `list_styles` lists local paint, effect and grid styles, and `apply_style` applies one as fill, stroke, effect or grid of nodes.
- **B2 Effects.** `set_effects` sets drop and inner shadows and layer and background blur on nodes, values or variable-bound.
- **B3 Component properties.** `add_component_property`, `edit_component_property`, `delete_component_property` for TEXT, BOOLEAN and INSTANCE_SWAP, and binding layers to them (text content, visibility, swapped instance).
- **B4 Variables.** `add_variable_mode` and `rename_variable_mode`, `set_explicit_mode` (show a frame in a chosen mode, e.g. Dark), `list_library_variables` and `import_library_variable` (by key, from enabled libraries).
- **C1 Layout.** `set_auto_layout` gains the GRID direction with columns, rows and gaps; `set_layout_grids` sets columns, rows and grid guides on frames; `set_constraints` sets horizontal and vertical constraints.
- **C2 Vector.** `boolean_operation` (union, subtract, intersect, exclude), `flatten_nodes`, `outline_stroke`.
- **D1 Hand-off.** `set_annotations` adds, replaces or clears Dev Mode annotations (label, category, pinned properties), `list_annotation_categories`, and `add_measurement` / `clear_measurements` between nodes.
- **D2 Export.** `export_nodes` writes PNG, JPG, SVG or PDF files of nodes at chosen scales into a registered workspace; `get_css` returns the CSS Figma generates for a node.
- **E Prototype.** `set_reactions` sets click, hover and press interactions (navigate, open or close overlay, back, open link) with transitions; `set_flow_starting_points` sets named flows on a page.
- **F Images.** `place_images` puts one or many images into a frame, each as its own layer (a rectangle with an image fill named after the source), stacked, filling the frame or in a grid; sources are URLs (downloaded by the server, so no plugin domain list is needed), workspace files or a folder pattern. `set_image_fill` sets an image as the fill of an existing node. Google Flow: the google-flow skill downloads generated images into its project folders; `setup` registers the Flow projects folder as the workspace `flow` when it exists, and `list_flow_images` lists a project's images (frames, bible, icons) newest first, so an agent can generate in Flow and place the results in one go.
- **G Architecture mode.** A profile `architecture` for analysis and architecture boards in FigJam (like the lenekob board): no visual-design tools, plus `create_section`, native FigJam tables (`create_table`, `fill_table`, `get_table`) and `create_sitemap` (a site-map tree with columns and connectors from a nested page list). Added by the designer on 2026-12-08 (estimate 6–7 h, $300–350); test board "Haron board".
- Every new tool is placed in a profile (core, design or full-only), documented in the skill (`SKILL.md`, generated `references/tools.md`, gotchas where needed) and checked live.
- The plugin manifest asks for the `teamlibrary` permission, which the library-variable tools need. The designer re-runs the plugin once after the update.

## Capabilities

### New Capabilities

- `canvas-safety`: version checkpoints and one undo step per tool call.
- `design-styles`: local paint, effect and grid styles and node effects.
- `component-properties`: defining component properties and binding layers to them.
- `variable-modes`: variable modes, explicit modes on frames, library variables.
- `layout-and-vector`: grid auto layout, layout grids, constraints, boolean and outline operations.
- `dev-handoff`: Dev Mode annotations, measurements, node exports and CSS.
- `prototyping`: interactions and flow starting points.
- `image-placement`: images from URLs, workspace files and Google Flow projects placed into frames as layers or fills.
- `analytics-boards`: the architecture profile, sections, FigJam tables and site-map trees.

### Modified Capabilities

- `tool-profiles`: the new tools join the profile lists; no requirement text changes (the existing "one source for profile lists" requirement already covers them), so no delta spec.

## Impact

- Code: new `src/tools-styles.ts`, `src/tools-handoff.ts`, `src/tools-prototype.ts`, `src/tools-layout.ts`; additions to `src/tools-components.ts`, `src/tools-variables.ts`, `src/tools-canvas.ts` (`set_auto_layout`), `src/tools-filesystem.ts` (workspace writes for exports), `src/profiles.ts`, `src/tools-help.ts`; `plugin/src/code.ts` (undo step after each exec) and `plugin/manifest.json` (`permissions: ["teamlibrary"]`).
- Skill: `skills/figma-mcp/SKILL.md` tool map, `references/tools.md` (generated), `references/gotchas.md`.
- Tests: `scripts/smoke-tools.mjs` gains checks per group; they create and delete nodes, so they run only on a scratch file with the designer's consent.
- Tool count rises from 100 to about 138; `npm run check:gemini` and the profile check must stay clean.
- Release: version 0.2.0, named "Харон" (Charon) by the designer; the release title carries the name, and the Figma plugin is shown as "Haron" (menu name and window title; plugin id, npm package, command and MCP server names unchanged). Published after the designer's approval.
- Out of scope: Figma Slides, Buzz, Motion, shaders, FigJam tables and sections, text hyperlinks and lists; driving Google Flow itself (that stays with the google-flow skill in the browser); Flow image URLs that need a Google sign-in (the skill downloads those first).
