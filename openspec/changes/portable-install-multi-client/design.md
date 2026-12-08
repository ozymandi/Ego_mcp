# Design

## Context

See proposal.md (Why). The current state, from the code:

- `src/server.ts` loads `.env` from `../.env` next to `dist/` and exits without a token. Workspaces live in `../.workspaces.json`, screenshots in `../screenshots`.
- `src/daemon-launcher.ts` spawns `dist/daemon.js` detached with `cwd` set to the package root and logs to `daemon.log` there. On Windows that keeps a handle in the package folder, so an `npm install -g` over it can fail with EBUSY.
- `package.json` has no `files` field, and `dist/` is in `.gitignore`. npm packs a git dependency after `prepare` using `.gitignore` when there is no `files`, so the built output would be dropped.
- The plugin has its own `package.json` with `esbuild` and `@figma/plugin-typings`. A root `prepare` would need a nested `npm install` inside npm's git-dependency build, which is slow and fragile on Windows.
- The plugin manifest allows only `ws://localhost:7575`.
- Profile lists exist only in `scripts/eval/profiles.json` (core 28, design 66) and predate phase 10.
- Clients found on the development machine: Claude Code (`figma-desktop` points to the clone), Hermes in `%LOCALAPPDATA%\hermes` (hosted `figma` server, no `gemma_figma`, no `skills.external_dirs`), Codex (`~/.codex/config.toml`, `~/.codex/skills`), LM Studio (`~/.lmstudio/mcp.json`), Antigravity (`~/.gemini/config/mcp_config.json`, `~/.gemini/config/skills`).

## Goals / Non-Goals

**Goals:**
- One code path for global and clone installs: everything is resolved from the running file's location plus the state folder.
- Client writers are small, separate and testable against fixture config files, without touching real user files.

**Non-Goals:**
- Publishing to the npm registry.
- Linux-specific client paths beyond the state folder default.
- Automating the Figma plugin import (Figma offers no API for it).
- Changing the bridge port or making it configurable in the plugin.

## Decisions

### Install from a release tarball, build in a clone with `prepare`
`files` lists `dist`, `plugin/dist`, `plugin/manifest.json`, `skills`, `scripts/install-autostart.ps1`, `scripts/uninstall-autostart.ps1`, `.env.example`. The plugin's `esbuild` and `@figma/plugin-typings` move to the root `devDependencies`, so one install covers both builds; `plugin/tsconfig.json` points its type roots to the root `node_modules`. `prepare` runs `npm run build`, which serves the clone route (`npm install` builds).

End users install the packed tarball attached to the latest GitHub release under a fixed name (`releases/latest/download/gemma-figma-mcp.tgz`). A tarball install runs no build. `scripts/release.mjs` (`npm run release`) builds, packs, renames, installs the result into a temporary global prefix and probes it; with `--publish` it runs `gh release create v<version> --latest`. Publishing is an outward action and runs only on the designer's word.

- Rejected: `npm install -g github:...` with `prepare`. Tested 2026-12-08 on npm 11.6.2: npm passes `global` into the prepare install, so devDependencies are missing (`tsc` not found); a nested install inside `prepare` fails with ENOTEMPTY in npm's cache; a `git+file` global install left a link to a deleted temp clone.
- Rejected: committing `dist/`. Build noise in every diff and a risk of stale builds in git.
- Rejected: clone + `npm install -g .` as the main route. It takes three commands and ties clients to a working copy. It stays the development route.

### One binary, subcommands by argument
`bin.gemma-figma-mcp` points to a small `dist/cli.js`. With no argument, or with an argument it does not know, it imports `server.js`, so MCP clients behave as before. `setup`, `doctor`, `stop` and `migrate` are dispatched by `argv[2]`.
- Alternative: separate binaries. Rejected: more names on the PATH and in the docs.

### State folder module
A single `paths` module resolves the package root (from `import.meta.url`), the state folder (`FIGMA_MCP_HOME` or the per-OS default) and the files in it. Server, daemon, launcher, workspaces and CLI all use it. `.env` lookup order: process env, then `<state>/.env`, then the legacy `<package>/.env` (dev clones, with a one-line notice to run setup).

### Daemon lifecycle
The launcher spawns the daemon with `cwd` set to the state folder and writes a `daemon.pid` there. `stop` reads the pid, checks that the port is held, ends the process and waits for the port to close. If there is no pid file it reports the port state only and does not kill unknown processes.

### Client writers
One module per client with the same shape: `detect()`, `plan(copy, profile)` that returns the edits, and `apply(plan)` that writes a backup and then the file. Format handling:
- JSON (LM Studio, Antigravity): parse, set one key, write with the file's existing indentation.
- TOML (Codex): text-level edit of the single `[mcp_servers.figma-desktop]` table and its sub-tables, so comments and the order of other tables survive. A full TOML parser would reformat the file.
- YAML (Hermes): comment-preserving edit with the `yaml` package's document API (new dependency).
- Claude Code: run `claude mcp remove`/`add --scope user`, so its own file format stays its concern. Fallback is to print the command.
- Skill links: `fs.symlink(target, path, 'junction')` on Windows, `'dir'` elsewhere. Antigravity gets a real copy instead (it does not list linked skills, found in the live check): setup compares a hash of the files and refreshes the copy; replaced folders go to `backups/` in the state folder so no `figma-mcp.bak-*` sits next to a skill.

### Defaults per client
Profiles: Hermes `core` via `tools.include`, LM Studio `core`, Codex and Antigravity `design`, Claude Code none (full; it loads tools on demand). `--profile` overrides all. These follow the eval results in `docs/eval-2026-10-11.md` (core about 3-4k prompt tokens per turn, full about 10-12k).

### Profile lists in source
`src/profiles.ts` holds core and design lists, and `scripts/eval/profiles.json` is generated from it by `npm run docs:tools`. The filter wraps `registerTool`: tools outside the profile are not registered. A build-time check lists registered tools that appear in no profile.

### Gemini schema check
A script dumps `tools/list` and checks each input schema against the subset Gemini function declarations accept (no `$ref`/`$defs`, no `anyOf` with `null`, no `const`, no tuple `items`, no `exclusiveMinimum`, no `additionalProperties`). Offending zod schemas are rewritten to plain forms. Then a live check runs in Antigravity.

## Risks / Trade-offs

- [`prepare` on a git dependency on Windows fails or takes minutes] -> test with a clean `npm install -g --prefix <temp> github:...` first; the committed build is the fallback.
- [Writing other people's config formats breaks a client] -> backup before every write, minimal edits, fixture tests per writer, `--dry-run` first on the real machine.
- [Hermes or Antigravity change their config location] -> detection looks at the known paths and reports "not found" with the path it checked; `doctor` shows the same.
- [A clone and a global copy on one machine point clients at different builds] -> `doctor` warns when a client points to another copy.
- [Plugin import path changes when switching copies] -> setup prints the manifest path; `doctor` reports a build stamp mismatch.
- [New dependency `yaml`] -> small, no transitive dependencies.

## Migration Plan

1. On the development machine: `gemma-figma-mcp stop`, then global install, then `setup --dry-run`, review, and `setup`. `.env` and `.workspaces.json` are copied from `D:\work_cont\Ego_mcp` into `%APPDATA%\ego-figma-mcp`.
2. In Figma: import the plugin from the printed global manifest path (once).
3. `doctor` all green.
4. Rollback: restore the `*.bak-<timestamp>` files that setup wrote, or re-run setup from the clone. The old repo-root files are never deleted.

## Open Questions

- Whether the development machine's clients should point to the global copy or to the clone. Current plan: global, with the clone for development only. This changes only which command is run in the migration, not the code.
