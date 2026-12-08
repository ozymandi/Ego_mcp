# variable-modes Specification

## Purpose

Lets agents work with variable modes (themes such as Light and Dark) and with variables published in team libraries, through validated tools.

## Requirements

### Requirement: Add and rename modes
`add_variable_mode` SHALL add a named mode to a local variable collection and return its mode id; `rename_variable_mode` SHALL rename a mode given by id or name. Plan limits on the number of modes SHALL be reported as an error that names the limit.

#### Scenario: Dark mode
- **WHEN** `add_variable_mode` is called on collection "Theme" with name "Dark"
- **THEN** "Theme" has a mode "Dark" and the tool returns its id

#### Scenario: Plan limit
- **WHEN** the collection already has the most modes the plan allows
- **THEN** the tool returns an error that says the plan's mode limit was reached

### Requirement: Explicit mode on a frame
`set_explicit_mode` SHALL set, for one or more frames, which mode of a collection they show, or reset them to inherit from their parent.

#### Scenario: Preview in Dark
- **WHEN** `set_explicit_mode` is called with frame "Screen", collection "Theme", mode "Dark"
- **THEN** variables of "Theme" bound inside "Screen" resolve to their Dark values

#### Scenario: Reset
- **WHEN** it is called with mode "inherit"
- **THEN** the frame no longer has an explicit mode for that collection

### Requirement: Library variables
`list_library_variables` SHALL list variable collections from libraries enabled for the file and, for one collection, its variables with name, type and key. `import_library_variable` SHALL import a variable by key so it can be bound locally and return its local id.

#### Scenario: Import and bind
- **WHEN** a variable key from `list_library_variables` is passed to `import_library_variable` and the returned id to `bind_variable`
- **THEN** the node is bound to the library variable

#### Scenario: No libraries enabled
- **WHEN** no library with variables is enabled for the file
- **THEN** `list_library_variables` returns an empty list and says libraries are enabled in Figma's Assets panel

### Requirement: Team library permission
The plugin manifest SHALL request the `teamlibrary` permission, and the library tools SHALL explain how to fix a plugin that runs without it.

#### Scenario: Old plugin build
- **WHEN** the running plugin lacks the permission
- **THEN** the library tools return an error that asks to re-run the plugin from the current manifest
