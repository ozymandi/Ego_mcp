# Proposal

## Why

The Figma bridge only runs on the machine it was built on. Docs hard-code `E:/Projects/gemma 4 figma mcp/...`, the token, workspaces, screenshots and daemon log live inside the repo folder, and every LLM client was registered by hand. The designer works on more than one machine and with several clients (Hermes Agent + LM Studio first, then Claude Code, Codex, LM Studio chat, Google Antigravity, a custom agent). Installing and connecting the bridge should be one command per machine, from the repo on GitHub.

## What Changes

- Install from GitHub: `npm install -g https://github.com/ozymandi/Ego_mcp/releases/latest/download/gemma-figma-mcp.tgz` installs a prebuilt server and Figma plugin from the latest GitHub release. A release command builds, packs and checks the asset, and publishes it only when asked. The package declares `files` so the built output survives packing, even though it is git-ignored. The plugin's build dependencies move to the root package, so a single `npm install` is enough. `git clone` + `npm run setup` stays as the development route.
- User state leaves the package folder. `.env` (FIGMA_TOKEN), workspaces, screenshots and `daemon.log` live in a per-user folder (`%APPDATA%\ego-figma-mcp` on Windows, `~/Library/Application Support/ego-figma-mcp` on macOS, `$XDG_CONFIG_HOME/ego-figma-mcp` elsewhere), overridable with `FIGMA_MCP_HOME`. The daemon runs with that folder as its working directory. A one-time migration copies `.env` and `.workspaces.json` from the old package folder.
- New CLI subcommands on the existing `gemma-figma-mcp` binary. With no arguments it still starts the MCP server.
  - `setup` detects installed clients, shows the planned edits, backs up each config, and registers the server and the skill: Hermes Agent, Claude Code, Codex, LM Studio, Google Antigravity. For a custom agent it prints a code snippet. Server names stay `figma-desktop` (Claude Code) and `gemma_figma` (Hermes), so tool names do not change.
  - `doctor` checks Node, the build, the token, the daemon, the plugin connection, the plugin manifest path and every registered client.
  - `stop` stops the bridge daemon, so an update does not hit locked files (pending designer confirmation).
- A server-side tool profile `FIGMA_MCP_PROFILE=core|design|full` for clients that cannot filter tools themselves (LM Studio, Codex, Antigravity). Tool schemas are checked against what Gemini accepts.
- Client configs call `node <absolute path>/dist/server.js` rather than the npm `.cmd` shim, which clients that spawn without a shell cannot run.
- Docs and scripts carry no machine paths. README and `docs/pipelines/*` describe install, `setup` and `doctor` per client. The autostart script uses the package and state paths.

## Capabilities

### New Capabilities

- `package-install`: installing the bridge from GitHub or a clone, what the package contains, how the build runs.
- `user-state`: where token, workspaces, screenshots and logs live, the override, and migration from the package folder.
- `client-registration`: the `setup` command, which detects clients and registers the server, the skill and the plugin manifest path for each client.
- `bridge-diagnostics`: the `doctor` and `stop` commands, and the checks and fixes they report.
- `tool-profiles`: the server-side tool filter and schema compatibility across clients.

### Modified Capabilities

None. There are no existing specs in `openspec/specs/`.

## Impact

- Code: `src/server.ts` (state paths, profile filter, CLI dispatch), `src/daemon.ts`, `src/daemon-launcher.ts` (state paths, working directory), `src/workspaces.ts` (file location), new `src/cli/*` (setup, doctor, stop, per-client writers), `scripts/install-autostart.ps1`, `scripts/eval/profiles.json` (profiles move into source as the single list).
- Packaging: `package.json` (`files`, `prepare`, `bin`, hoisted plugin devDependencies), `plugin/tsconfig.json` (type roots), `plugin/package.json`.
- User files on each machine, written only by `setup` and only after it shows the planned edits and makes a backup: `~/.claude.json` (via `claude mcp add`), `~/.claude/skills/figma-mcp`, `%LOCALAPPDATA%\hermes\config.yaml`, `~/.codex/config.toml`, `~/.codex/skills/figma-mcp`, `~/.lmstudio/mcp.json`, `~/.gemini/config/mcp_config.json`, `~/.gemini/config/skills/figma-mcp`.
- Docs: README, `docs/pipelines/*`, `docs/workflows/examples/*`, `team.md`, `task.md` (phase 11).
- Manual step per machine: import the Figma plugin from the manifest path that `setup` prints.
- Out of scope: changes to the designer's Figma files; retrying `get_variable_defs` after Figma's own connection timeout (a separate proposal).
