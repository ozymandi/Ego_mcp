# Proposal

## Why

A comparison with talk-to-figma-plus (a fork of grab/cursor-talk-to-figma-mcp) showed three things Haron lacks: copying the overrides of one instance onto others, scanning and replacing many texts in one call, and a switch in the plugin that lets the designer refuse raw Plugin API code. Local models fail on these jobs when they have to write raw `use_figma` code, and the switch gives the designer control over arbitrary code in his files from any client. Approved by the designer on 2026-12-09 (6–7 h, $300–350), released as 0.2.1.

## What Changes

- `get_instance_overrides` lists what an instance changes against its main component (component properties, texts, fills, strokes, effects, visibility, nested swaps), each with the layer path inside the instance.
- `copy_instance_overrides` applies one instance's overrides to other instances, matching layers by path; mismatches are reported, the main component is swapped only with `swap: true`.
- `scan_texts` lists the text layers under a node (id, path, text, font, size).
- `set_texts` replaces many texts in one call, loading fonts itself; one failing layer does not stop the rest.
- The plugin window gets "Allow raw code (use_figma)", stored per user in Figma, on by default. When it is off, `use_figma` is refused with how to turn it on; Haron's own tools keep working. `bridge_status` and `doctor` show its state.
- Profiles: overrides tools in design; `scan_texts`, `set_texts` in core, design and architecture. Skill and docs updated. Version 0.2.1.

## Capabilities

### New Capabilities

- `instance-overrides`: reading an instance's overrides and copying them to other instances.
- `bulk-text`: scanning and replacing many text layers at once.
- `raw-code-switch`: the plugin switch that allows or refuses raw `use_figma` code.

### Modified Capabilities

None.

## Impact

- Code: `src/tools-overrides.ts`, `src/tools-bulk-text.ts` (new), `src/server.ts` (use_figma marks its code as raw; bridge_status), `src/cli/doctor.ts`, `src/profiles.ts`, `plugin/src/code.ts`, `plugin/src/ui.html`, `plugin/src/ui.ts`.
- Skill: `SKILL.md`, `references/tools.md`, `references/snippets.md`; README phase 13.
- Release 0.2.1; the designer re-runs the plugin once (new switch).
