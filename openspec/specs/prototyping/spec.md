# prototyping Specification

## Purpose

Lets agents make designs clickable: interactions between frames and named prototype flows, through validated tools.

## Requirements

### Requirement: Set interactions
`set_reactions` SHALL replace or extend the interactions of a node. Each interaction has a trigger (on click, on hover, on press, after delay) and an action (navigate to a frame, open overlay, swap overlay, close overlay, back, scroll to, open link) with an optional transition (instant, dissolve, smart animate, move in, push, slide) and duration.

#### Scenario: Button to next screen
- **WHEN** `set_reactions` gives "Continue" an on-click navigate to frame "Step 2" with smart animate 300 ms
- **THEN** in prototype mode clicking "Continue" goes to "Step 2" with that transition

#### Scenario: Open an overlay
- **WHEN** an icon gets on-click open overlay "Menu"
- **THEN** in prototype mode clicking the icon shows "Menu" as an overlay

#### Scenario: Destination not a top-level frame
- **WHEN** the navigate destination is a nested layer
- **THEN** the tool returns an error saying destinations must be top-level frames on the same page

### Requirement: Read interactions
`get_reactions` SHALL list the interactions of a node, or of all nodes under a frame, in the same form `set_reactions` accepts.

#### Scenario: Round trip
- **WHEN** the output of `get_reactions` is passed back to `set_reactions` on the same node
- **THEN** the interactions are unchanged

### Requirement: Flow starting points
`set_flow_starting_points` SHALL set the named prototype flows of the current page (name and starting frame), replacing the existing list.

#### Scenario: Two flows
- **WHEN** it is called with flows "Onboarding" from "Welcome" and "Checkout" from "Cart"
- **THEN** the page has these two flows and Present starts from them
