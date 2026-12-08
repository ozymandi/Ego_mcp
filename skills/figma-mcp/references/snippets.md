# `use_figma` snippets

Paste as the `code` argument. Each snippet is a complete async function body: `figma`, `selection`, `currentPage` are in scope; `return` sends data back. Replace ids and names as needed.

## 1. Inspect the page compactly

```js
const kids = figma.currentPage.children.map(n => ({
  id: n.id, name: n.name, type: n.type,
  x: Math.round(n.x), y: Math.round(n.y), w: Math.round(n.width), h: Math.round(n.height),
}));
return { page: figma.currentPage.name, count: kids.length, nodes: kids.slice(0, 50) };
```

## 2. Outline of one frame (structure + texts)

```js
const root = await figma.getNodeByIdAsync('12:34');
if (!root) throw new Error('not found');
const out = [];
const walk = (n, depth) => {
  if (out.length > 200) return;
  const row = { d: depth, id: n.id, type: n.type, name: n.name };
  if (n.type === 'TEXT') row.text = n.characters.slice(0, 80);
  if ('layoutMode' in n && n.layoutMode !== 'NONE') row.layout = n.layoutMode;
  out.push(row);
  if ('children' in n) for (const c of n.children) walk(c, depth + 1);
};
walk(root, 0);
return out;
```

## 3. Find a clear spot on the page

```js
let maxX = 0;
for (const n of figma.currentPage.children) maxX = Math.max(maxX, n.x + n.width);
return { x: Math.round(maxX + 100), y: 0 };
```

## 4a. Card with the helpers (shortest form)

```js
await figma.loadFontAsync({ family: 'Inter', style: 'Bold' });
await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });

const card = createAutoLayout('VERTICAL', {
  name: 'Card', itemSpacing: 8, padding: 16, cornerRadius: 12,
  fill: '#ffffff', stroke: '#e5e7eb', counterAxisSizingMode: 'FIXED', width: 320,
});
card.x = 100; card.y = 100;
figma.currentPage.appendChild(card);

const title = figma.createText();
title.fontName = { family: 'Inter', style: 'Bold' };
title.characters = 'Card title';
set(title, { fontSize: 18, fills: [solid('#111111')] });
card.appendChild(title);
title.layoutSizingHorizontal = 'FILL';

const body = figma.createText();
body.characters = 'Supporting copy that wraps.';
set(body, { fontSize: 14, fills: [solid('#666a73')], textAutoResize: 'HEIGHT' });
card.appendChild(body);
body.layoutSizingHorizontal = 'FILL';

return { card: card.id };   // created_ids are added automatically
```

## 4b. Card with the raw API (same result)

```js
await figma.loadFontAsync({ family: 'Inter', style: 'Bold' });
await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });

const card = figma.createFrame();
card.name = 'Card';
card.x = 100; card.y = 100;
card.layoutMode = 'VERTICAL';
card.primaryAxisSizingMode = 'AUTO';
card.counterAxisSizingMode = 'FIXED';
card.resize(320, 10);
card.itemSpacing = 8;
card.paddingTop = card.paddingBottom = card.paddingLeft = card.paddingRight = 16;
card.cornerRadius = 12;
card.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
card.strokes = [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.9 } }];
card.strokeWeight = 1;
figma.currentPage.appendChild(card);

const title = figma.createText();
title.fontName = { family: 'Inter', style: 'Bold' };
title.characters = 'Card title';
title.fontSize = 18;
card.appendChild(title);
title.layoutSizingHorizontal = 'FILL';

const body = figma.createText();
body.fontName = { family: 'Inter', style: 'Regular' };
body.characters = 'Supporting copy that wraps to several lines when it is long enough.';
body.fontSize = 14;
body.fills = [{ type: 'SOLID', color: { r: 0.4, g: 0.4, b: 0.45 } }];
body.textAutoResize = 'HEIGHT';
card.appendChild(body);
body.layoutSizingHorizontal = 'FILL';

return { created: [card.id, title.id, body.id], size: [card.width, card.height] };
```

## 5. Horizontal row of items (e.g. avatar + name)

```js
await figma.loadFontAsync({ family: 'Inter', style: 'Medium' });
const row = figma.createFrame();
row.name = 'Row';
row.layoutMode = 'HORIZONTAL';
row.primaryAxisSizingMode = 'AUTO';
row.counterAxisSizingMode = 'AUTO';
row.counterAxisAlignItems = 'CENTER';
row.itemSpacing = 12;
figma.currentPage.appendChild(row);

const avatar = figma.createEllipse();
avatar.resize(40, 40);
avatar.fills = [{ type: 'SOLID', color: { r: 0.95, g: 0.45, b: 0.3 } }];
row.appendChild(avatar);

const name = figma.createText();
name.fontName = { family: 'Inter', style: 'Medium' };
name.characters = 'Alex Rivera';
name.fontSize = 15;
row.appendChild(name);

return { created: [row.id, avatar.id, name.id] };
```

## 6. Bulk edit: recolor every rectangle under a frame

```js
const root = await figma.getNodeByIdAsync('12:34');
const rects = root.findAllWithCriteria({ types: ['RECTANGLE'] });
for (const r of rects) {
  r.fills = [{ type: 'SOLID', color: { r: 0.13, g: 0.77, b: 0.37 } }];
}
return { changed: rects.map(r => r.id) };
```

## 7. Replace text everywhere (safe font handling)

```js
const texts = figma.currentPage.findAllWithCriteria({ types: ['TEXT'] })
  .filter(t => t.characters.includes('Lorem'));
for (const t of texts) {
  if (t.fontName === figma.mixed) {
    for (const seg of t.getStyledTextSegments(['fontName'])) await figma.loadFontAsync(seg.fontName);
  } else {
    await figma.loadFontAsync(t.fontName);
  }
  t.characters = t.characters.replace(/Lorem ipsum/g, 'Real copy');
}
return { changed: texts.map(t => t.id) };
```

## 8. Icon from an SVG string

```js
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
const icon = figma.createNodeFromSvg(svg);
icon.name = 'icon/heart';
icon.x = 200; icon.y = 200;
figma.currentPage.appendChild(icon);
return { created: [icon.id] };
```

## 9. Component + instance

```js
const frame = await figma.getNodeByIdAsync('12:34');          // a FRAME to turn into a component
const comp = figma.createComponentFromNode(frame);
comp.name = 'Button/Primary';
const inst = comp.createInstance();
inst.x = comp.x + comp.width + 40; inst.y = comp.y;
figma.currentPage.appendChild(inst);
return { component: comp.id, instance: inst.id };
```

## 9b. Component with properties (tool calls, no JS)

```
create_component(node_id: <frame "Button">)                      -> comp id
add_component_property(comp, "Label", TEXT, "Continue")          -> key Label#1:2
add_component_property(comp, "Show icon", BOOLEAN, true)
add_component_property(comp, "Icon", INSTANCE_SWAP, <icon component id>, preferred_component_ids: [...])
bind_component_property(comp, "Label", <text layer id>)          -> characters
bind_component_property(comp, "Show icon", <icon instance id>)   -> visible
bind_component_property(comp, "Icon", <icon instance id>)        -> mainComponent
combine_as_variants(...)  // variants after the properties, so every variant carries them
create_instance(component_id, x, y, properties: { Label: "Buy" })
```

## 9c. Styles, effects and a theme (tool calls)

```
create_paint_style("Brand/Primary", color: {variable: "color/brand"})   // bound to the token
create_effect_style("Elevation/2", [{type: DROP_SHADOW, y: 4, blur: 12, color: "#00000026"}])
apply_style("Brand/Primary", target: fill, node_ids)
apply_style("Elevation/2", target: effect, node_ids)
add_variable_mode("Theme", "Dark")  then  set_variable_value per variable for Dark
clone_node(screen) -> set_explicit_mode([clone], "Theme", "Dark") -> get_screenshot both
```

## 9d. Prototype a flow (tool calls)

```
set_reactions(<Continue button>, [{trigger: click, action: navigate, destination: "Step 2", transition: smart_animate, duration_ms: 300}])
set_reactions(<Menu icon>, [{trigger: click, action: overlay, destination: "Menu", transition: move_in, direction: RIGHT}])
set_reactions(<Close>, [{trigger: click, action: close_overlay}])
set_flow_starting_points([{name: "Onboarding", frame: "Welcome"}])
get_reactions(<screen>, scope: children)   // check what is wired
```

## 9e. Google Flow images into a layout (tool calls)

```
list_flow_images()                         -> project names (workspace "flow", registered by setup)
list_flow_images(project: "pau-lina")      -> newest images first, paths like "pau-lina/frames/x.png"
place_images(frame_id: <Moodboard>, layout: grid, columns: 3, gap: 16,
             sources: [{workspace: "flow", path: "pau-lina/frames/x.png"}, ...])
place_images(frame_id: <Hero>, layout: stack, sources: [{workspace: "flow", folder: "pau-lina/bible", pattern: "*.png"}])
set_image_fill(<Photo placeholder>, {url: "https://..."}, scale_mode: FILL)
```

Every image is its own layer named after its file. A URL that answers with a sign-in page is reported as "not an image": download it with the google-flow skill first.

## 9f. Analysis board in FigJam (tool calls)

```
select_file("lenekob [figjam]")
create_section("2. Analytics 2026", x: 80, y: 1872, width: 3940, height: 1964, color: "#fff7f0")   -> section id
create_text(...) for the block title and the one-line takeaway, parent_id: section
create_table(parent_id: section, x: 80, y: 560, column_widths: [420, 200, 200],
             rows: [["Source", "Visits", "Requests"], ["Google", "1 204", "31"], ["Direct", "2 310", "4"]])
fill_table(table_id, rows: [["Bing", "88", "1"]], start_row: 3)     // grows the table
get_table(table_id)                                                  // read back for a report
create_sitemap(x: 160, y: 560, root: {title: "lenekob.com", count: "331 URL",
               children: [{title: "Coaching", count: 1200, children: [{title: "1:1", count: 300}]}, {title: "Blog", children: [...]}]})
save_version("Board v1")  then  export_nodes([section], format: PDF, workspace: "client")
```

Stat cards (a number and a caption) are a small section with two `create_text` calls; keep their sizes equal in a row.

## 10. Local variables (works on any plan via the plugin)

```js
const collections = await figma.variables.getLocalVariableCollectionsAsync();
let col = collections.find(c => c.name === 'Colors');
if (!col) col = figma.variables.createVariableCollection('Colors');
const v = figma.variables.createVariable('brand/primary', col, 'COLOR');
v.setValueForMode(col.defaultModeId, { r: 0.05, g: 0.6, b: 0.95, a: 1 });
v.scopes = ['FRAME_FILL', 'SHAPE_FILL', 'TEXT_FILL'];

// bind it to a node's fill
const node = await figma.getNodeByIdAsync('12:34');
const paint = figma.variables.setBoundVariableForPaint(
  { type: 'SOLID', color: { r: 0, g: 0, b: 0 } }, 'color', v);
node.fills = [paint];
return { collection: col.id, variable: v.id, bound: node.id };
```

## 11. Switch page, then read

```js
const page = figma.root.children.find(p => p.name === 'Components');
if (!page) return { pages: figma.root.children.map(p => p.name) };
await figma.setCurrentPageAsync(page);
const comps = page.findAllWithCriteria({ types: ['COMPONENT', 'COMPONENT_SET'] });
return comps.map(c => ({ id: c.id, name: c.name, key: c.key }));
```

## 11b. Create a page and move nodes onto it

```js
let page = figma.root.children.find(p => p.name === 'Components / Button');
if (!page) { page = figma.createPage(); page.name = 'Components / Button'; }   // figma.root.createPage does not exist
const ids = ['12:34', '12:40'];
for (const id of ids) {
  const n = await figma.getNodeByIdAsync(id);
  if (n) page.appendChild(n);           // appendChild moves across pages; keeps the id
}
await figma.setCurrentPageAsync(page);  // optional, at most once per snippet
return { page: page.id, moved: ids };
```

## 11c. Text style: create and apply

```js
const font = { family: 'Inter', style: 'Bold' };
await figma.loadFontAsync(font);                       // load before creating the style AND before applying it
let style = (await figma.getLocalTextStylesAsync()).find(s => s.name === 'Heading/M');
if (!style) {
  style = figma.createTextStyle();
  style.name = 'Heading/M';
  style.fontName = font;
  style.fontSize = 32;
  style.lineHeight = { unit: 'PERCENT', value: 110 };    // or { unit: 'PIXELS', value: 36 }
  style.letterSpacing = { unit: 'PERCENT', value: -1 };
}
const t = await figma.getNodeByIdAsync('12:34');
await t.setTextStyleIdAsync(style.id);                 // `t.textStyleId = id` throws under dynamic-page
return { style: style.id, applied: t.textStyleId === style.id, fontSize: t.fontSize };
```

If `applied` comes back `false`, the text's own font was not loaded: `await loadFontsFor(t)` and apply again.

## 12. Delete by name pattern, with a dry run

```js
const re = /^tmp-/i;
const hits = figma.currentPage.findAll(n => re.test(n.name));
const dryRun = true;                           // flip to false after checking the list
if (!dryRun) for (const n of hits) n.remove();
return { matched: hits.map(n => ({ id: n.id, name: n.name })), deleted: !dryRun };
```
