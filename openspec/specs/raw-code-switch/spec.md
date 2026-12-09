# raw-code-switch Specification

## Purpose

Gives the designer a switch in the Figma plugin that allows or refuses raw Plugin API code sent through `use_figma`, whatever client is connected.

## Requirements

### Requirement: Switch in the plugin window
The plugin window SHALL show "Allow raw code (use_figma)" with a checkbox, on by default, stored per user in Figma's client storage so it survives restarts.

#### Scenario: Survives a restart
- **WHEN** the designer turns the switch off and re-runs the plugin
- **THEN** the switch is still off

### Requirement: Raw code refused when off
When the switch is off, the plugin SHALL refuse code sent by `use_figma` with an error that says how to turn the switch on; code sent by Haron's own tools SHALL keep working.

#### Scenario: Switch off
- **WHEN** the switch is off and an agent calls `use_figma`
- **THEN** the call fails with the message and nothing on the canvas changes

#### Scenario: Own tools
- **WHEN** the switch is off and an agent calls `create_rectangle`
- **THEN** the rectangle is created

### Requirement: State is visible to agents
`bridge_status` SHALL report whether raw code is allowed in the selected file, and `doctor` SHALL show it per connected file.

#### Scenario: bridge_status
- **WHEN** the switch is off
- **THEN** `bridge_status` reports `raw_code_allowed: false`
