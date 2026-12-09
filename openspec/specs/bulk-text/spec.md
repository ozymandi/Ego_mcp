# bulk-text Specification

## Purpose

Lets agents read and replace many text layers at once (copy edits, translations, tables) with one or two calls instead of one call per layer.

## Requirements

### Requirement: Scan texts
`scan_texts` SHALL list the visible text layers under a node (or the current page) with id, path, text, font and size, limited by `limit` (default 500) and reporting the total found.

#### Scenario: Card texts
- **WHEN** `scan_texts` is called on a card with a title, a body and a button label
- **THEN** it returns three entries in layer order with their texts and fonts

### Requirement: Replace texts in one call
`set_texts` SHALL set the text of up to 500 layers in one call, load every font the layers use first, and report how many were changed and, per failing layer, the reason, without stopping the rest.

#### Scenario: Ten texts
- **WHEN** `set_texts` gets ten layer ids with new texts
- **THEN** all ten layers show the new texts and the result says 10 changed

#### Scenario: One wrong id
- **WHEN** one of the ids does not exist or is not a text layer
- **THEN** the other layers are changed and that id is reported with the reason
