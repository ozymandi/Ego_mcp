# tool-profiles Specification

## Purpose

Lets clients that cannot filter MCP tools themselves receive a smaller tool set from the server, and keeps tool schemas usable by every supported client, including Gemini-based ones.

## Requirements

### Requirement: Server-side tool profile
When `FIGMA_MCP_PROFILE` is `core` or `design`, the server SHALL list and accept only the tools of that profile. When it is `full` or unset, all tools are available. An unknown value SHALL fall back to `full` and be reported on stderr.

#### Scenario: Core profile
- **WHEN** the server starts with `FIGMA_MCP_PROFILE=core`
- **THEN** `tools/list` returns only the core tools
- **AND** calling a tool outside the profile returns a "tool not found" error

#### Scenario: Unset profile
- **WHEN** `FIGMA_MCP_PROFILE` is not set
- **THEN** `tools/list` returns every tool, as before this change

### Requirement: One source for profile lists
The core and design lists SHALL be defined once and used by the server filter, by setup and by the evaluation scripts. Every registered tool SHALL be in core or design or be marked full-only, including the tools added for file routing, text styles, page moves and transfer.

#### Scenario: New tool missing from profiles
- **WHEN** a registered tool is neither in core or design nor marked full-only
- **THEN** the build fails and names the tool

### Requirement: Gemini-compatible schemas
Every tool's input schema SHALL be accepted by Google Antigravity's tool declaration format, in addition to Claude Code, Codex, Hermes Agent and LM Studio.

#### Scenario: Antigravity lists the tools
- **WHEN** Antigravity starts the server with the `design` profile
- **THEN** it lists the tools without schema errors and a read-only call such as `bridge_status` succeeds
