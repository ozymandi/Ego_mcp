# analytics-boards Specification

## Purpose

Lets agents build analysis and architecture boards in FigJam (sections, native tables, site-map trees) through a small "architecture" tool set that leaves the visual-design tools out.

## Requirements

### Requirement: Architecture profile
The server SHALL offer a profile `architecture` with the tools for boards: reading and navigating files, text, frames, sections, stickies and connectors, flowcharts, tables, site maps, moving and editing nodes, transfer to a design file, version checkpoints and export. It SHALL NOT include styles, effects, component properties, variable modes, prototyping, image placement or `use_figma`. `setup --profile architecture` SHALL register it for any client.

#### Scenario: Profile in a client
- **WHEN** the server starts with `FIGMA_MCP_PROFILE=architecture`
- **THEN** `tools/list` contains `create_table` and `create_sitemap` and does not contain `create_paint_style`, `set_reactions` or `use_figma`

#### Scenario: Setup
- **WHEN** `gemma-figma-mcp setup --only hermes --profile architecture` runs
- **THEN** Hermes's `tools.include` lists the architecture tools

### Requirement: Sections
`create_section` SHALL create a section with a name, position, size and fill colour (hex) on the current page or inside a parent section, in FigJam and in design files.

#### Scenario: Numbered block
- **WHEN** `create_section` is called with name "2. Analytics 2026", size 3940 by 1964 and colour "#fff7f0"
- **THEN** a section with that name, size and fill exists and its id is returned

### Requirement: Create a table
`create_table` SHALL create a native FigJam table from an array of rows (each an array of cell strings), with an optional header row style, column widths and a position or parent section, and return the table id with its row and column counts. In a design file it SHALL return an error that says tables are FigJam-only.

#### Scenario: Traffic sources
- **WHEN** `create_table` is called with a header row ["Source", "Visits", "Requests"] and four data rows
- **THEN** a 5 by 3 table exists with that text, the first row bold on a light fill

#### Scenario: Design file
- **WHEN** the selected file is a design file
- **THEN** the tool returns an error naming FigJam and suggesting `select_file`

### Requirement: Fill and read a table
`fill_table` SHALL write rows into an existing table starting at a given row and column, adding rows and columns when needed; `get_table` SHALL return a table's content as an array of rows.

#### Scenario: Round trip
- **WHEN** `fill_table` writes rows into a table and `get_table` reads it
- **THEN** the returned rows equal the written ones

### Requirement: Site map tree
`create_sitemap` SHALL draw a site map from a nested list of pages (title, optional count, children) in FigJam: a root box, one column per top-level page joined to the root with connectors, and each column's descendants listed under it, indented by depth, with the count shown next to the title. It SHALL return the ids of the root, the column boxes and the connectors.

#### Scenario: Two-level site
- **WHEN** `create_sitemap` is called with root "lenekob.com" and three top-level pages, one of them with four children with view counts
- **THEN** the board shows the root, three columns joined to it, and the four children listed under their page with their counts
