# Filling placeholder frames with stock photos

Class of task: a design has gray placeholder frames (work cards, galleries, team photos) and the user wants real photos (Unsplash & co). Pipeline: enumerate → source → pick visually → import → apply fills → verify.

## 1. Enumerate placeholders

Never guess which frames are placeholders — walk every page and collect FRAME/RECTANGLE nodes whose fill is a plain gray solid:

```js
// use_figma
const out = [];
function isGray(n) {
  const f = n.fills && n.fills[0];
  if (!f || f.type !== 'SOLID') return false;
  const c = v => Math.round(v * 255);
  return [c(f.color.r), c(f.color.g), c(f.color.b)].every(v => v >= 200 && v <= 230);
}
function walk(n, ctx) {
  const c = ctx ? ctx + '/' + n.name : n.name;
  if (n.visible && (n.type === 'FRAME' || n.type === 'RECTANGLE') && isGray(n))
    out.push({ id: n.id, name: n.name, ctx: c, w: Math.round(n.width), h: Math.round(n.height) });
  if ('children' in n) for (const k of n.children) walk(k, c);
}
for (const p of figma.currentPage.children)
  if (p.type === 'FRAME') walk(p, p.name);
return { count: out.length, frames: out };
```

Group results by subject (project cards, gallery, portraits) and slot index, so the same photo is reused on the desktop and mobile version of the same slot.

## 2. Sourcing Unsplash photos

The napi endpoints answer curl, but Python `urllib` sent with a User-Agent header gets 401 — use curl for both search and download:

```sh
curl -s -H 'Accept: application/json' \
  'https://unsplash.com/napi/search/photos?query=brand+identity+mockup&per_page=8'
# → results[].id, results[].urls.raw, width/height, description
curl -s -H 'Accept: application/json' "https://unsplash.com/napi/photos/<id>"
# → single photo, full urls (needed to re-derive the raw base at final quality)
```

CDN image URLs need no auth: take `urls.raw` before the `?` and append `?w=…&q=80&fm=jpg`. `w=600&q=70` for previews, `w=1600` (landscape) / `w=1200` (portraits) for finals. Verify the JPEG magic `ff d8 ff` after each download.

**Pick visually, never blindly.** Download 2 previews per slot, render a labeled contact sheet (PIL grid: one row per slot, `slot c0/c1` in a label bar per cell), and `vision_analyze` the sheet asking for the best candidate per row. Portraits need a visible, well-lit face; flag near-duplicates across rows before assigning people.

## 3. Import into Figma

`import_image_to_figma(workspace, path, x, y, width, height, name)` — `path` is relative to the workspace root from `list_workspaces`. Place the temp nodes off-canvas (e.g. x=30000, staggered y) and name them `TMP_*`. Imports and screenshots are independent plugin commands: batch them in parallel. `use_figma` is NOT — one snippet at a time.

## 4. Apply fills + cleanup (one snippet)

```js
const map = { '13:866': ['I3:78;2:70', 'I3:778;2:70', ...], ... }; // tmpId -> target ids
const applied = [], failed = [];
for (const [srcId, targets] of Object.entries(map)) {
  const src = await figma.getNodeByIdAsync(srcId);
  if (!src) { failed.push(srcId); continue; }
  const paint = Object.assign({}, src.fills[0]);      // clone — imageHash, gotchas.md
  paint.scaleMode = 'FILL';
  for (const tid of targets) {
    const t = await figma.getNodeByIdAsync(tid);
    if (!t) { failed.push(tid); continue; }
    t.fills = [paint];
    applied.push(tid);
  }
  src.remove();
}
return { applied: applied.length, failed };
```

- `scaleMode: 'FILL'` = cover-crop to the frame (object-fit: cover). Faces in landscape crops get trimmed; if it matters, nudge the paint's `imageTransform`.
- Assigning fills to component-instance children (ids like `I12:848;2:70`) works — it is a normal override.
- One snippet handles import-ref → many targets → `remove()` of all temp nodes; the response's `changed_ids`/`deleted_ids` double as your audit trail.

## 5. Verify

One `get_screenshot` per affected top-level page frame (batch them), check that no gray block remains and crops are acceptable. Fix per-node (re-pick photo or `imageTransform`), don't re-import everything.
