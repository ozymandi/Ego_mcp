# component-properties Specification

## Purpose

Lets agents give components real properties (text, boolean, instance swap) and wire layers to them, so components built through the bridge are usable in hand-off without manual fixing.

## Requirements

### Requirement: Add a component property
`add_component_property` SHALL add a TEXT, BOOLEAN or INSTANCE_SWAP property with a name and default value to a component or component set and return the property key Figma assigns.

#### Scenario: Text property
- **WHEN** it is called on component "Button" with type TEXT, name "Label", default "Continue"
- **THEN** the component has a TEXT property "Label" and the tool returns its key

#### Scenario: Instance swap default
- **WHEN** it is called with type INSTANCE_SWAP and a default component id
- **THEN** the property's default is that component and preferred values MAY be given as component ids

#### Scenario: Not a component
- **WHEN** the node is a frame
- **THEN** the tool returns an error that suggests `create_component`

### Requirement: Edit and delete a component property
`edit_component_property` SHALL rename a property or change its default value; `delete_component_property` SHALL remove it. Both take the property by key or by name.

#### Scenario: Rename by name
- **WHEN** `edit_component_property` is called with property "Label" and new name "Text"
- **THEN** the property is renamed and its bindings keep working

### Requirement: Bind layers to properties
`bind_component_property` SHALL bind a layer inside the component to a property: a text layer's characters to a TEXT property, any layer's visibility to a BOOLEAN property, an instance's main component to an INSTANCE_SWAP property.

#### Scenario: Bind label text
- **WHEN** the text layer "Label" inside "Button" is bound to the TEXT property "Label"
- **THEN** changing the property on an instance changes that text

#### Scenario: Type mismatch
- **WHEN** a frame is bound to a TEXT property
- **THEN** the tool returns an error naming which layer types each property type accepts

### Requirement: Properties visible to the existing tools
After these tools run, `get_instance_properties` and `set_instance_properties` SHALL see and set the new properties on instances.

#### Scenario: Set on an instance
- **WHEN** an instance of "Button" gets `set_instance_properties` with Label "Buy"
- **THEN** its label text reads "Buy"
