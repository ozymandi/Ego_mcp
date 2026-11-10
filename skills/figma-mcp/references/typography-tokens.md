# Typography tokens: from size primitives to text styles with breakpoint modes

Goal state the designer expects when he says "шрифти теж токенізуй": one Text Style per role, bound to variables for family, weight, size and line-height, and a `Typography` collection whose Mobile/Desktop modes switch every style at once per frame.

## Layers

1. **Primitives** (single mode `Value`):
   - `font/family/base` STRING (`Work Sans`), `font/weight/<regular|medium|semibold|bold|extrabold|black>` STRING with the EXACT font style names of that family (`SemiBold` for Work Sans, `Semi Bold` for Inter; check `figma.listAvailableFontsAsync()` once).
   - `font/mobile/<role>` and `font/desktop/<role>` FLOAT sizes (roles: display, h1, h2, h3, body, body-sm, small, micro, button). Desktop is always larger than mobile for every role except where the designer says a size is fine as is; proven pairs on a 390/1440 landing: h1 40/48, h2 24/32, display 28/36, button 16/18, body 16/18, body-sm 13/14.
   - `font/mobile/<role>-lh` / `font/desktop/<role>-lh` FLOAT **in px** (Figma line-height variables are px only, no ratio): `Math.round(size * ratio)` with ratios display 1.1, h1 1.15, h2 1.2, h3 1.3, body 1.5, body-sm 1.45, small 1.4, micro 1.3.
2. **Typography** collection, modes `Mobile` / `Desktop`: `type/<role>/size` and `type/<role>/line-height` FLOAT, each mode an alias (`figma.variables.createVariableAlias(primitive)`) to the matching mobile/desktop primitive.
3. **Text Styles** (`figma.createTextStyle()`), names `Display, H1, H2, H3, Body, Body/Strong, Body sm, Body sm/Medium, Body sm/Strong, Small, Micro, Button`: set `fontName` once, then `setBoundVariable('fontFamily', family)`, `('fontStyle', weight)`, `('fontSize', type/<role>/size)`, `('lineHeight', type/<role>/line-height)`. Load every weight with `loadFontAsync` before creating styles. `Button` (Bold, lh 24/26) is applied to the text inside the Button component variants as well as to every placed instance.
4. **Apply**: walk `findAll(n => n.type === 'TEXT')` on each master and each `Components / *` family; choose the style from the node's current bound size variable (or raw `fontSize`) + `fontName.style`; `await t.setTextStyleIdAsync(style.id)`. Skip `figma.mixed` nodes and report them. ~120 nodes in one snippet is fine (no font loading involved).
5. **Modes**: `mobileFrame.setExplicitVariableModeForCollection(typo, mobileModeId)`, `desktopFrame...(typo, desktopModeId)`. Instances inside the desktop frame switch to desktop sizes automatically; that is the point, do not "fix" them back.

## Re-tokenising after the designer edits by hand

When he reworks a frame he detaches texts and types raw sizes/weights (H1 40 ExtraBold, H2 24, a number at Black 28). Do not bind those nodes to the nearest old token - the new numbers ARE the new scale: write them into `font/mobile/<role>` (and a larger desktop counterpart), update the style's weight if it changed (`style.fontName` + `setBoundVariable('fontStyle', ...)`), then `setTextStyleIdAsync` on the detached nodes by id. A multi-colour heading reports `fill=mixed`; the text style still applies.

## Pitfalls

- **Switching AUTO line-height to explicit px grows every frame** (AUTO is ~1.17 for Work Sans; body 1.5 is +30 % per line). Report the new frame heights after the pass; if the designer wants the old density, change the `*-lh` primitives, never the text nodes.
- Bound size variables on text come as `boundVariables.fontSize[0].id`; `getVariableByIdAsync` can return `null` for a stale id, guard it.
- A text node needs `textAutoResize = 'HEIGHT'` + `layoutSizingHorizontal = 'FILL'` inside an auto-layout column, or the column hugs to 1 px after a relayout.
