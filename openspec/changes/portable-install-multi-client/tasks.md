# Tasks

Constraints for every group: do not change the designer's Figma files; do not run smoke scripts that create or delete nodes without the designer's consent; never commit or print the token; commit only after the designer approves. After each group, update `task.md` (phase 11: status, done, next step, open questions to the client).

## 1. Packaging and install from GitHub (~2 h)

- [x] 1.1 Move `esbuild` and `@figma/plugin-typings` to root `devDependencies`, point `plugin/tsconfig.json` type roots at the root `node_modules`; verify `npm install` at the root then `npm run build` and `npm run typecheck` pass with `plugin/node_modules` deleted
- [x] 1.2 Add `files` (dist, plugin/dist, plugin/manifest.json, skills, autostart scripts, .env.example) and `prepare: npm run build` to `package.json`; verify `npm pack --dry-run` lists `dist/server.js`, `dist/daemon.js`, `plugin/dist/code.js`, `plugin/dist/ui.html`, `skills/figma-mcp/SKILL.md`
- [x] 1.3 Add `dist/cli.js` as the `bin` entry that starts the server when given no known subcommand; verify an MCP `initialize` + `tools/list` over stdio through `node dist/cli.js` returns the same tool count as `node dist/server.js`
- [x] 1.4 `scripts/release.mjs` (`npm run release`): build, pack as `gemma-figma-mcp.tgz`, install it with `npm install -g --prefix <temp>`, check the files from 1.2 and that the installed `gemma-figma-mcp` answers an MCP `initialize` + `tools/list`; `--publish` runs `gh release create v<version> --latest` with the asset; verify a run without `--publish` passes and publishes nothing
- [ ] 1.5 Publish the first release only on the designer's word; verify `npm install -g --prefix <temp> https://github.com/ozymandi/Ego_mcp/releases/latest/download/gemma-figma-mcp.tgz` installs the same files

## 2. User state folder (~1.5 h)

- [x] 2.1 Add the paths module (package root, state folder with `FIGMA_MCP_HOME` override and per-OS defaults) and use it in `server.ts`, `daemon.ts`, `daemon-launcher.ts`, `workspaces.ts`; verify with `FIGMA_MCP_HOME=<temp>` that screenshots, `.workspaces.json` and `daemon.log` are written there and nothing in the package folder changes
- [x] 2.2 Token lookup: env, then `<state>/.env`, then legacy package `.env` with a notice; missing token exits with the state `.env` path in the message; verify all three cases by running the server with a temp state folder (token value never printed)
- [x] 2.3 Daemon spawned with `cwd` = state folder and a `daemon.pid` file; verify on a spare `FIGMA_BRIDGE_PORT` that the daemon starts, survives the server exit and its pid file matches the process
- [x] 2.4 One-time migration (copy, never move or overwrite) of `.env` and `.workspaces.json` from the package or clone; verify against a temp clone folder and a temp state folder, including the "already populated" case
- [x] 2.5 Update `scripts/install-autostart.ps1` to the package and state paths; verify with `-WhatIf`-style dry output (no Scheduled Task registered without the designer's consent)

## 3. CLI: doctor and stop (~2 h)

- [x] 3.1 `stop`: read `daemon.pid`, end the process, wait for the port to close, never kill an unknown process; verify on a spare port with a running and a non-running daemon
- [x] 3.2 `doctor` checks (Node, build, state folder, token via `whoami` without printing it, port, plugin connections and build stamp, port vs manifest); verify each fail path with a temp state folder (no token, bad token, daemon down, custom port) and exit codes 0/non-zero
- [x] 3.3 `doctor` client checks use the client detectors from group 4 (stub until then), reporting a client that points to another copy; verify against fixture configs in group 4

## 4. Client registration (`setup`) (~4 h)

- [x] 4.1 Writer framework: `detect / plan / apply`, `--dry-run`, `--yes`, `--only`, `--profile`, timestamped backup, idempotent second run; verify with fixture files in a temp HOME that a second run writes nothing
- [x] 4.2 LM Studio writer (JSON) + `lmstudio-system-prompt.md` in the state folder; verify against a copy of a multi-server `mcp.json` fixture that other servers are unchanged
- [x] 4.3 Antigravity writer (`~/.gemini/config/mcp_config.json`) + skill junction in `~/.gemini/config/skills/figma-mcp`; verify with a fixture that other servers are unchanged and the older config files are untouched
- [x] 4.4 Codex writer (text-level TOML table edit) + skill junction in `~/.codex/skills/figma-mcp`; verify with a fixture containing comments, `[mcp_servers.*.env]` and `.tools.*` sub-tables that only the `figma-desktop` tables change
- [x] 4.5 Hermes writer (`yaml` document API: `mcp_servers.gemma_figma`, `skills.external_dirs`, `tools.include` by profile); add the `yaml` dependency; verify with a fixture that has the hosted `figma` server and comments that both survive
- [x] 4.6 Claude Code writer (`claude mcp remove/add --scope user figma-desktop`, fallback prints the command) + skill junction in `~/.claude/skills/figma-mcp` + warning when `~/.claude` is a git repo without an ignore entry; verify with the `claude` CLI on the PATH and with it hidden, in a temp HOME
- [x] 4.7 Custom agent snippet and the manifest path + import step at the end of setup; verify the printed paths exist
- [x] 4.8 Wire migration (2.4) into setup and report what was copied; verify in a temp HOME with a fixture clone

## 5. Tool profiles and schema compatibility (~1.5 h)

- [x] 5.1 `src/profiles.ts` as the single list (core, design), updated with the phase-10 tools; generate `scripts/eval/profiles.json` from it; verify the build-time check reports no registered tool missing from every profile
- [x] 5.2 `FIGMA_MCP_PROFILE` filter in the server (unknown value -> full + stderr notice); verify `tools/list` counts for core, design, full and unset over stdio
- [x] 5.3 Gemini schema check script over `tools/list`; fix offending schemas; verify the script reports zero violations and `npm run measure:tools` still runs

## 6. Documentation (~1 h)

- [x] 6.1 README: install (global and clone), `setup`, `doctor`, `stop`, state folder, plugin import, update procedure; remove every machine path; verify the commands in the README run as written on this machine
- [x] 6.2 `docs/pipelines/*` and `docs/workflows/examples/*`: replace hard-coded paths with `setup` output or a placeholder, one section per client; fix `team.md` (link to the global `~/.claude/CLAUDE.md` without a user path); verify the path audit grep from the `package-install` spec finds nothing outside `task.md` history

## 7. Live verification on the development machine (~1.5-2.5 h)

- [ ] 7.1 With the designer: `gemma-figma-mcp stop`, global install from the latest release, `setup --dry-run`, review the plan, then `setup`; verify backups exist for every changed config
- [ ] 7.2 Designer imports the plugin from the printed manifest path in Figma; verify `doctor` is all green
- [ ] 7.3 Read-only check per client that is installed here (Claude Code, Hermes + LM Studio, Codex, LM Studio chat, Antigravity): the client lists the bridge tools and `bridge_status` / `list_files` succeed; record in `task.md` which clients were verified live and which only had their config written

## Workflow follow-up

- Designer approves the commits and the push.
- Archive the change with `/opsx:archive` after group 7 passes.
