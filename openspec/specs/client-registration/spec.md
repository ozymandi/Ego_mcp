# client-registration Specification

## Purpose

Connects an installed bridge to the LLM clients on a machine with one command: it registers the MCP server and the figma-mcp skill in each client, safely and reversibly, and prints the Figma plugin manifest path.

## Requirements

### Requirement: Setup command
`gemma-figma-mcp setup` SHALL detect the supported clients installed for the current user, list what it will change in each, and apply the changes only after the user confirms. `--yes` applies without asking. `--dry-run` only lists. `--only <client,...>` limits it to the named clients.

#### Scenario: Interactive run
- **WHEN** the user runs `gemma-figma-mcp setup`
- **THEN** it prints each detected client, the config file and the exact entries it will add or replace
- **AND** nothing is written until the user confirms

#### Scenario: Dry run
- **WHEN** the user runs `gemma-figma-mcp setup --dry-run`
- **THEN** the same plan is printed and no file is changed

#### Scenario: Client not installed
- **WHEN** a supported client is not found on the machine
- **THEN** it is listed as "not found" and skipped, and the other clients are still set up

### Requirement: Registered paths point to the running copy
Setup SHALL register the absolute paths of the copy it runs from: the global package when started as the global command, the clone when started with `npm run setup`. Servers SHALL be registered as `node` plus the absolute path to `dist/server.js`, not as the npm command shim.

#### Scenario: Global copy
- **WHEN** setup runs from the global install
- **THEN** every client config points `node` to `dist/server.js` inside the global package folder

#### Scenario: Clone copy
- **WHEN** setup runs from a clone with `npm run setup`
- **THEN** every client config points to `dist/server.js` inside the clone

### Requirement: Stable server names
The server SHALL be registered as `figma-desktop` in Claude Code and as `gemma_figma` in Hermes Agent, and as `figma-desktop` in Codex, LM Studio and Antigravity, so existing tool names and prompts keep working.

#### Scenario: Re-registering Claude Code
- **WHEN** Claude Code already has a `figma-desktop` server pointing to another path
- **THEN** setup shows the old and the new path and, on confirmation, replaces the entry under the same name

### Requirement: Backup and minimal edits
Before changing a client config file, setup SHALL write a timestamped backup next to it. It SHALL change only its own server and skill entries and leave all other content, including other servers, as it was.

#### Scenario: Config with other servers
- **WHEN** `~/.lmstudio/mcp.json` already lists other servers
- **THEN** after setup those servers are unchanged and a `mcp.json.bak-<timestamp>` file exists

#### Scenario: Running setup twice
- **WHEN** setup runs a second time with nothing changed
- **THEN** it reports every client as up to date and writes no files or backups

### Requirement: Hermes Agent registration
For Hermes Agent, setup SHALL add the `gemma_figma` server under `mcp_servers` in `config.yaml` (`%LOCALAPPDATA%\hermes` on Windows, `~/.hermes` elsewhere), add the package's `skills` folder to `skills.external_dirs`, and set `tools.include` from `--profile core|design|full` (default `core`). It SHALL NOT change other servers such as the hosted `figma` server.

#### Scenario: Hermes with the hosted Figma server
- **WHEN** Hermes `config.yaml` has a hosted `figma` server and no `gemma_figma`
- **THEN** after setup both servers are present and `figma` is unchanged
- **AND** `skills.external_dirs` contains the package's `skills` folder

### Requirement: Claude Code registration
For Claude Code, setup SHALL register the server at user scope through the `claude` CLI when it is on the PATH, and link the skill folder to `~/.claude/skills/figma-mcp`. When `~/.claude` is a git repository without an ignore entry for `skills/figma-mcp`, setup SHALL warn instead of editing that repository.

#### Scenario: Claude CLI present
- **WHEN** the `claude` command is available
- **THEN** `figma-desktop` is registered at user scope and `~/.claude/skills/figma-mcp` points to the package's skill folder

#### Scenario: Claude CLI missing
- **WHEN** `~/.claude.json` exists but the `claude` command is not on the PATH
- **THEN** setup prints the exact `claude mcp add` command to run and links the skill

### Requirement: Codex registration
For Codex, setup SHALL add `[mcp_servers.figma-desktop]` to `~/.codex/config.toml` with `FIGMA_MCP_PROFILE` set from `--profile` (default `design`), and link the skill folder to `~/.codex/skills/figma-mcp`.

#### Scenario: Codex config with comments and other servers
- **WHEN** `config.toml` contains comments and other `mcp_servers` tables
- **THEN** after setup they are unchanged and the `figma-desktop` table is present

### Requirement: LM Studio registration
For LM Studio, setup SHALL add `figma-desktop` to `~/.lmstudio/mcp.json` with `FIGMA_MCP_PROFILE` set from `--profile` (default `core`). Because LM Studio chat does not load skills, setup SHALL write a ready-to-paste system prompt to the state folder and print its path.

#### Scenario: LM Studio system prompt
- **WHEN** setup registers LM Studio
- **THEN** the state folder contains `lmstudio-system-prompt.md` and setup prints its path

### Requirement: Google Antigravity registration
For Antigravity, setup SHALL add `figma-desktop` to `~/.gemini/config/mcp_config.json` with `FIGMA_MCP_PROFILE` set from `--profile` (default `design`), and put a real copy of the skill folder at `~/.gemini/config/skills/figma-mcp`, because Antigravity does not list skills that are links. It SHALL NOT edit the older `~/.gemini/antigravity/mcp_config.json` or the Gemini CLI `~/.gemini/settings.json`.

#### Scenario: Antigravity config with other servers
- **WHEN** `mcp_config.json` lists other servers
- **THEN** they are unchanged and `figma-desktop` is added

#### Scenario: Antigravity skill copy
- **WHEN** the Antigravity skill path is a link, or a copy whose files differ from the package's skill
- **THEN** setup replaces it with a fresh copy, and Antigravity lists the `figma-mcp` skill
- **AND** a copy that matches the package is reported as up to date and not rewritten

### Requirement: Custom agent snippet
For a custom agent, setup SHALL print a stdio launch snippet (command, arguments, environment) for the current copy instead of writing any file.

#### Scenario: Custom agent
- **WHEN** the user runs `gemma-figma-mcp setup --only custom`
- **THEN** a snippet with the absolute `dist/server.js` path is printed and no file is changed

### Requirement: Skill links without admin rights
Skill folders SHALL be linked so that updates to the package reach every client, without requiring administrator rights (directory junctions on Windows, symlinks elsewhere); Antigravity is the exception and gets a copy. A folder at the target that is not a copy of this skill SHALL NOT be replaced without confirmation, and its backup SHALL go to the state folder, never next to the skill.

#### Scenario: Existing copied skill folder
- **WHEN** the target skill path is an ordinary folder, not a link
- **THEN** setup reports it and asks before moving it to a backup in the state folder and linking

#### Scenario: No duplicate skill from a backup
- **WHEN** setup replaces a skill folder
- **THEN** no `figma-mcp.bak-*` folder is left inside any client's skills folder

### Requirement: Figma plugin manifest path
Setup SHALL print the absolute path of the plugin `manifest.json` in the current copy, with the one manual step to import it in Figma desktop.

#### Scenario: End of setup
- **WHEN** setup finishes
- **THEN** it prints the manifest path and the import step (Plugins > Development > Import plugin from manifest)
