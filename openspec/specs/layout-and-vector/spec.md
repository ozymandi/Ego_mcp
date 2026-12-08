# layout-and-vector Specification

## Purpose

Lets agents lay out frames with grid auto layout, layout grids and constraints, and combine or flatten vector shapes, through validated tools.

## Requirements

### Requirement: Grid auto layout
`set_auto_layout` SHALL accept the direction GRID with column count, row count, column gap and row gap, in addition to HORIZONTAL and VERTICAL, and keep its existing behaviour for those.

#### Scenario: 3 by 2 grid
- **WHEN** `set_auto_layout` is called with direction GRID, columns 3, rows 2, gaps 16
- **THEN** the frame uses grid auto layout with 3 columns, 2 rows and 16 px gaps

#### Scenario: Existing directions unchanged
- **WHEN** it is called with direction VERTICAL and item spacing 8
- **THEN** the result is the same as before this change

### Requirement: Layout grids
`set_layout_grids` SHALL replace the layout grids of a frame with column, row and square grids (count, gutter, margin or offset, alignment, colour), or apply a grid style by name; an empty list clears them.

#### Scenario: Columns on a desktop frame
- **WHEN** `set_layout_grids` is called with 12 stretch columns, gutter 24, margin 80
- **THEN** the frame shows that column grid

### Requirement: Constraints
`set_constraints` SHALL set the horizontal (MIN, MAX, CENTER, STRETCH, SCALE) and vertical constraints of one or more nodes whose parent is not an auto layout frame, and SHALL report nodes inside auto layout instead of changing them.

#### Scenario: Pin to the right
- **WHEN** `set_constraints` is called with horizontal MAX on a button in a plain frame
- **THEN** the button keeps its distance to the right edge when the frame is resized

#### Scenario: Inside auto layout
- **WHEN** the node's parent uses auto layout
- **THEN** the node is reported as skipped with the reason

### Requirement: Boolean operations
`boolean_operation` SHALL combine two or more nodes with union, subtract, intersect or exclude into one boolean node and return its id; the first node is the base for subtract.

#### Scenario: Subtract
- **WHEN** it is called with operation subtract and nodes [circle, square]
- **THEN** one boolean node exists with the square cut out of the circle

#### Scenario: Fewer than two nodes
- **WHEN** it is called with one node
- **THEN** the tool returns an error

### Requirement: Flatten and outline stroke
`flatten_nodes` SHALL flatten nodes into one vector; `outline_stroke` SHALL replace a node's stroke with an outlined vector and return the new node id.

#### Scenario: Outline an icon stroke
- **WHEN** `outline_stroke` is called on a stroked line
- **THEN** a filled vector with the stroke's outline exists and its id is returned
