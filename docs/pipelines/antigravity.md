# Google Antigravity

Google's agentic IDE with Gemini models. It reads MCP servers from
`~/.gemini/config/mcp_config.json` and skills from
`~/.gemini/config/skills/<name>/SKILL.md`, and sends the whole tool list
with each request, so the server gets the `design` profile (74 tools).

## Setup

```powershell
gemma-figma-mcp setup --only antigravity    # --profile core|full to change the default
```

It adds this entry to `~/.gemini/config/mcp_config.json` (other servers stay
as they are, the file is backed up first):

```json
"figma-desktop": {
  "command": "<node>",
  "args": ["<package>/dist/server.js"],
  "env": { "FIGMA_MCP_PROFILE": "design" }
}
```

and links the skill folder to `~/.gemini/config/skills/figma-mcp`. If a copied
`figma-mcp` folder is already there, `setup` asks before moving it aside.
The older `~/.gemini/antigravity/mcp_config.json` and the Gemini CLI's
`~/.gemini/settings.json` are not touched. Restart Antigravity (or reload its
MCP servers) to pick the server up.

## Tool schemas and Gemini

Gemini accepts a narrower JSON Schema than other clients. The server rewrites
the forms it rejects when it lists its tools (`exclusiveMinimum` → `minimum`,
type lists → `anyOf`, `const` → `enum`, local `$ref` inlined), so every client
gets the same, simpler schemas. `npm run check:gemini` checks them.

Four arguments are free-form maps (`create_instance.properties`,
`set_instance_properties.properties`, `create_variable.values_by_mode`,
`create_variables.variables[].values_by_mode`). Gemini's strict schema subset
has no form for them; clients that pass Gemini the full JSON Schema accept
them. If Antigravity refuses these tools, the rest still work; report it and
they get a string form for Gemini.

## Example

```
> In the open Figma file, make every rectangle named Swatch green (#22c55e).
  find_nodes {name_pattern: "^Swatch$", type: "RECTANGLE"} → set_fill ×3

> Build a 3-step onboarding flowchart on the current page.
  create_flowchart {...} → get_screenshot
```
