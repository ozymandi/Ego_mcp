# Google Antigravity

Google's agentic IDE with Gemini models. It reads MCP servers from
`~/.gemini/config/mcp_config.json` and skills from
`~/.gemini/config/skills/<name>/SKILL.md`, and sends the whole tool list
with each request, so the server gets the `design` profile (114 tools).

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

and copies the skill folder to `~/.gemini/config/skills/figma-mcp`. Antigravity
does not list skills that are links (junctions or symlinks), so this client
gets a real copy: after an update of the package run `gemma-figma-mcp setup`
again to refresh it (`doctor` warns when the copy is behind). A folder there
that is not this skill is moved to `backups/` in the state folder, after a
question.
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
has no form for them, but Antigravity passes the full JSON Schema: checked on
2026-12-08, Gemini took all 74 `design` tools, these four included, and called
`bridge_status` through them.

## Example

```
> In the open Figma file, make every rectangle named Swatch green (#22c55e).
  find_nodes {name_pattern: "^Swatch$", type: "RECTANGLE"} → set_fill ×3

> Build a 3-step onboarding flowchart on the current page.
  create_flowchart {...} → get_screenshot
```
