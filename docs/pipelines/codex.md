# Codex

OpenAI's Codex CLI / IDE agent. Codex sends the whole tool list with each
request, so the server gets the `design` profile (114 tools) instead of all
142.

## Setup

```powershell
gemma-figma-mcp setup --only codex       # --profile core|full to change the default
```

It writes this to `~/.codex/config.toml` (only these lines; comments, other
servers and your own keys such as `startup_timeout_sec` or
`[mcp_servers.figma-desktop.tools.*]` stay as they are):

```toml
[mcp_servers.figma-desktop]
command = "<node>"
args = [ "<package>/dist/server.js" ]

[mcp_servers.figma-desktop.env]
FIGMA_MCP_PROFILE = "design"
```

and links the skill folder to `~/.codex/skills/figma-mcp`, where Codex
discovers `SKILL.md` folders. On a Codex version without skills, point the
project's `AGENTS.md` at `<package>/skills/figma-mcp/SKILL.md` instead:

```markdown
# AGENTS.md
## Figma
This project uses the `figma-desktop` MCP server (gemma-figma-mcp). Before any
Figma work read `<package>/skills/figma-mcp/SKILL.md` and follow its rules:
act directly (no connectivity check first), prefer structured tools over
`use_figma`, one screenshot per batch, keep node ids.
```

## Example

```
> Read the selected frame in Figma and generate the matching HTML/CSS.
  figma.get_selection → figma.get_node_spec → figma.get_screenshot → writes index.html + styles.css

> The designer renamed the primary color token. Show me every layer that uses
  brand/primary on the page.
  figma.list_variables {name_pattern: "brand/primary"}
  figma.get_variable_defs {node_id: <page frame>}

> Draw the request flow from docs/flow.md as a flowchart on the current page.
  figma.mermaid_to_canvas {mermaid: "flowchart TD ..."}
```

## Notes

- Tool names are `figma-desktop.<tool>` or `figma-desktop__<tool>` depending
  on the Codex version; the model sees the descriptions either way. (Older
  setups used the name `figma`; the examples below keep the short form.)
- Disable the server for non-Figma tasks to save context.
