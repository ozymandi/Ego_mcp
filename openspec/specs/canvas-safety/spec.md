# canvas-safety Specification

## Purpose

Lets the designer undo or roll back what an agent did in a Figma file: named version checkpoints before large edits, and one undo step per tool call.

## Requirements

### Requirement: Version checkpoint
`save_version` SHALL write a version with a title and an optional description to the version history of the selected file and return the version id.

#### Scenario: Checkpoint before a large edit
- **WHEN** an agent calls `save_version` with title "Before header rebuild"
- **THEN** the file's version history contains a version with that title and the tool returns its id

#### Scenario: Missing title
- **WHEN** `save_version` is called with an empty title
- **THEN** the tool returns an error and writes no version

### Requirement: One undo step per tool call
Every tool call that changes the canvas SHALL end its own undo step, so one Ctrl+Z in Figma reverts the changes of exactly the last tool call.

#### Scenario: Undo after two tool calls
- **WHEN** an agent calls `create_rectangle` and then `set_fill` on that rectangle, and the designer presses Ctrl+Z once
- **THEN** the fill change is reverted and the rectangle remains

### Requirement: Checkpoint guidance in the skill
The skill SHALL tell agents to call `save_version` before work that rebuilds or deletes more than one top-level frame.

#### Scenario: Skill text
- **WHEN** the skill is loaded
- **THEN** its rules name `save_version` and the situations that call for it
