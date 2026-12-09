# Tasks

Constraints: only the scratch file "Haron" is used for live checks; commit and release only on the designer's word; update `task.md` (phase 13) at the end.

## 1. Instance overrides (~2–2.5 h)

- [x] 1.1 `src/tools-overrides.ts`: shared path helper, `get_instance_overrides`; verify the snippet server-side (not-an-instance error)
- [x] 1.2 `copy_instance_overrides` (properties, layer fields, nested swaps, `swap`, per-target report); verify live on "Haron" with two targets

## 2. Bulk text (~1.5–2 h)

- [x] 2.1 `scan_texts` and `set_texts` in `src/tools-bulk-text.ts`; verify server-side (limits, empty list) and live (10 texts, one bad id)

## 3. Raw code switch (~1.5 h)

- [x] 3.1 Plugin: `allowRawCode` in client storage, refusal of `raw` exec payloads, `ping` field; UI checkbox; `use_figma` sends `raw: true`; verify typecheck and live with the switch off (use_figma refused, create_rectangle works)
- [x] 3.2 `bridge_status` and `doctor` show the state; verify live

## 4. Integration (~1 h)

- [x] 4.1 Profiles, skill (tool map, recipe), README phase 13, tools.md; build profile check, check:gemini, server-side checks pass
- [x] 4.2 Version 0.2.1; `task.md` phase 13

## Workflow follow-up

- Designer approves commit and release 0.2.1; reinstall here; archive the change.
