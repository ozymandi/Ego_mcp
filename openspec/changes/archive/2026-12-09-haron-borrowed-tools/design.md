# Design

## Context

See proposal.md. All Haron tools reach the canvas through the plugin's `exec` request; `use_figma` uses the same request with `track: true`. The plugin answers `ping` itself (file, editor type, page, build).

## Decisions

### Raw code is marked by the server, checked by the plugin
`use_figma` sends `raw: true` in the exec payload; Haron's own tools do not. The plugin keeps `allowRawCode` (loaded from `figma.clientStorage` at start, default true) and refuses `raw` payloads when it is false. The UI checkbox posts `{kind: 'set-raw-code', value}`; the sandbox stores it and answers with the state, which the UI shows. `ping` returns `raw_code_allowed`.
- The switch protects against agents sending arbitrary code; a determined client could send `exec` without the flag. That limit is stated in the docs: it is a guard for well-behaved clients (all clients use Haron's server), not a sandbox.
- Default on: the skill and several recipes rely on `use_figma`; off by default would break the usual flow.

### Overrides by layer path
`instance.overrides` gives the overridden sublayer ids and fields. The path of a sublayer is the chain of names from the instance down, with an index for siblings of the same name (`Row/Label#2`). Copy: set the source's `componentProperties` on the target (by property name), then for each override find the target layer with the same path and copy the supported fields: characters (fonts loaded), fills, strokes, effects, visible, opacity, fontName, fontSize, cornerRadius, and the style ids through the async setters; nested instance swaps use `swapComponent`. Other fields are reported as skipped.

### Bulk text
`scan_texts` uses `findAllWithCriteria({types: ['TEXT']})` (hidden instance children are skipped by Figma). `set_texts` first collects every font with `getRangeAllFontNames`, loads them once, then sets characters per layer, catching errors per layer.

## Risks / Trade-offs

- [Paths break if layers were renamed in the target] → reported per layer as "no matching layer".
- [A raw-code flag is advisory] → documented; the profile without `use_figma` (architecture) is the stronger control for local clients.
