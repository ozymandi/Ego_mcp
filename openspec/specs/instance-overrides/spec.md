# instance-overrides Specification

## Purpose

Lets agents read what an instance changes against its main component and copy those changes onto other instances, without raw Plugin API code.

## Requirements

### Requirement: Read instance overrides
`get_instance_overrides` SHALL return, for an instance, its component property values and every overridden layer with its path inside the instance, the overridden fields and, for texts, visibility, fills and nested swaps, their current values.

#### Scenario: Label and hidden icon
- **WHEN** an instance has its label text changed to "Buy" and its icon hidden
- **THEN** the result lists the label layer with characters "Buy" and the icon layer with visible false, each with its path

#### Scenario: Not an instance
- **WHEN** the node is not an instance
- **THEN** the tool returns an error naming the node type

### Requirement: Copy overrides between instances
`copy_instance_overrides` SHALL apply the source instance's component properties and layer overrides to each target instance, matching layers by their path inside the instance, and report per target what was applied and what was skipped with the reason.

#### Scenario: Same component
- **WHEN** the source and two targets are instances of the same component
- **THEN** both targets show the source's texts, visibility and fills afterwards

#### Scenario: Different component
- **WHEN** a target is an instance of another component and `swap` is not set
- **THEN** that target is skipped with the reason and the others are still updated

#### Scenario: Swap
- **WHEN** `swap: true` is set and a target uses another component
- **THEN** the target's main component is swapped to the source's before the overrides are applied
