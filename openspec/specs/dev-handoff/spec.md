# dev-handoff Specification

## Purpose

Lets agents prepare a design for developers: Dev Mode annotations and measurements in the file, exported assets on disk and the CSS Figma generates.

## Requirements

### Requirement: Annotations
`set_annotations` SHALL add annotations to a node, replace its annotations, or clear them. An annotation has a markdown label, an optional category (by name, from the file's annotation categories) and optional pinned properties (for example width, height, fills, typography).

#### Scenario: Note with pinned properties
- **WHEN** `set_annotations` adds to "Button" the label "Min tap target 44 px" with category "Interaction" and pinned properties width and height
- **THEN** Dev Mode shows that annotation on the button with the two properties

#### Scenario: Unknown category
- **WHEN** the category name does not exist
- **THEN** the tool returns an error listing the available categories

### Requirement: Annotation categories
`list_annotation_categories` SHALL list the file's annotation categories with label and colour.

#### Scenario: Default categories
- **WHEN** it is called on a file without custom categories
- **THEN** it returns Figma's default categories

### Requirement: Measurements
`add_measurement` SHALL add a measurement between two nodes (or one node's side) on the current page, with an optional free-text label; `clear_measurements` SHALL remove measurements on the current page, optionally only those touching given nodes.

#### Scenario: Gap between two cards
- **WHEN** `add_measurement` is called between the right side of "Card A" and the left side of "Card B"
- **THEN** the page shows a measurement of the gap between them

### Requirement: Export to a workspace
`export_nodes` SHALL export one or more nodes as PNG, JPG, SVG or PDF, at one or more scales for raster formats, into a registered workspace folder, never overwrite an existing file unless asked, and return the written paths and sizes.

#### Scenario: Icons as SVG
- **WHEN** `export_nodes` is called with three icon nodes, format SVG, workspace "app", folder "assets/icons"
- **THEN** three SVG files named after the nodes exist in that folder

#### Scenario: 1x and 2x PNG
- **WHEN** it is called with format PNG and scales [1, 2]
- **THEN** each node is written twice, with "@2x" in the second file name

#### Scenario: File exists
- **WHEN** a target file already exists and overwrite is not set
- **THEN** that node is reported as skipped and the file is unchanged

### Requirement: CSS of a node
`get_css` SHALL return the CSS properties Figma generates for a node.

#### Scenario: Card CSS
- **WHEN** `get_css` is called on a frame with fill, radius and shadow
- **THEN** it returns those as CSS properties (background, border-radius, box-shadow)
