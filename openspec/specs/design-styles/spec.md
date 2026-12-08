# design-styles Specification

## Purpose

Lets agents build and apply a file's local paint, effect and grid styles and set node effects through validated tools instead of raw Plugin API code.

## Requirements

### Requirement: Create or update a paint style
`create_paint_style` SHALL create a local paint style with the given name, or update the style that already has that name, from a solid colour (hex with optional alpha), a linear or radial gradient (stops and angle), or a colour variable, and return its id and name.

#### Scenario: New solid style
- **WHEN** `create_paint_style` is called with name "Brand/Primary" and colour "#0d99ff"
- **THEN** a local paint style "Brand/Primary" exists with that solid colour

#### Scenario: Same name again
- **WHEN** it is called again with name "Brand/Primary" and colour "#0b7fd6"
- **THEN** the existing style is updated, its id is unchanged and no second style is created

#### Scenario: Variable-bound style
- **WHEN** it is called with a colour variable name instead of a colour
- **THEN** the style's paint is bound to that variable

### Requirement: Create or update an effect style
`create_effect_style` SHALL create or update, by name, a local effect style from a list of drop shadows, inner shadows, layer blur and background blur.

#### Scenario: Elevation style
- **WHEN** it is called with name "Elevation/2" and one drop shadow (x 0, y 4, blur 12, spread 0, colour "#00000026")
- **THEN** a local effect style "Elevation/2" exists with that shadow

### Requirement: Create or update a grid style
`create_grid_style` SHALL create or update, by name, a local grid style from column, row and square-grid definitions.

#### Scenario: 12-column grid
- **WHEN** it is called with name "Desktop/12 col" and 12 stretch columns, gutter 24, margin 80
- **THEN** a local grid style with that column grid exists

### Requirement: List local styles
`list_styles` SHALL return the local paint, effect and grid styles of the selected file with id, name, type and a short value summary, optionally filtered by type and name pattern.

#### Scenario: Filter by type
- **WHEN** `list_styles` is called with type "EFFECT"
- **THEN** only effect styles are returned

### Requirement: Apply a style to nodes
`apply_style` SHALL apply a local style, given by id or exact name, to one or more nodes as fill, stroke, effect or grid, and report nodes it could not apply to with the reason.

#### Scenario: Fill style on several nodes
- **WHEN** `apply_style` is called with style "Brand/Primary", target "fill" and three node ids
- **THEN** the three nodes use that paint style for their fills

#### Scenario: Wrong target for the style type
- **WHEN** an effect style is applied with target "fill"
- **THEN** the tool returns an error naming the style type and the valid target

### Requirement: Set effects on nodes
`set_effects` SHALL replace the effects of one or more nodes with the given drop shadows, inner shadows, layer blur and background blur; a shadow colour MAY be bound to a colour variable; an empty list clears the effects.

#### Scenario: Shadow with a variable colour
- **WHEN** `set_effects` is called with a drop shadow whose colour is the variable "shadow/soft"
- **THEN** the node has that drop shadow and its colour is bound to the variable

#### Scenario: Clear
- **WHEN** `set_effects` is called with an empty list
- **THEN** the node has no effects

### Requirement: Design files only
The style tools SHALL refuse to run in FigJam and say which design file to select.

#### Scenario: Called on a FigJam board
- **WHEN** the selected file is a FigJam board
- **THEN** the tool returns an error that names the editor type and suggests `select_file`
