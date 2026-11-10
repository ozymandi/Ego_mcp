# Figma Plugin API pitfalls (use_figma code)

- `node.mainComponent` crashes inside `findAll` callbacks under `documentAccess: dynamic-page` - collect instances first, then `await n.getMainComponentAsync()` in a loop.
- Node ids from another page return null until `await figma.setCurrentPageAsync(page)`; re-list `page.children` before retrying (user may have deleted frames between calls).
- Instance children: `x/y` (relative-transform) cannot be overridden - if an image inside an instance sits at -32/-32, fix the variant set (auto-layout + FILL image + `scaleMode:'FIT'`) and recreate the instance with `createInstance()`; `resetOverrides()` alone does not move it.
- Variant set from imported PNGs: wrap each image in a 128x128 component named `Name=<variant>`, then `figma.combineAsVariants(comps, page)`; add variants later by cloning `set.children[0]` and `set.appendChild`.
- Text styles bound to variables: `style.setBoundVariable('fontFamily'|'fontStyle'|'fontSize'|'lineHeight', variable)`; fontFamily/fontStyle need STRING variables, line-height must be px FLOAT. Load every weight with `figma.loadFontAsync` first. Apply with `await text.setTextStyleIdAsync(style.id)`.
- Breakpoint typography: collection with modes Mobile/Desktop whose FLOAT vars alias to per-breakpoint primitives; set on the frame via `frame.setExplicitVariableModeForCollection(collection, modeId)` - instances inside pick it up automatically.
- Switching to explicit line-height grows frames (AUTO was ~1.17) - re-check section heights after tokenising fonts.
- Auto-layout: a child frame left on FIXED height clips new content silently - set `layoutSizingVertical='HUG'` and `clipsContent=false`; a spacer frame with `layoutGrow=1` pushes CTA blocks to the bottom of a fixed-height (e.g. 844) hero.
