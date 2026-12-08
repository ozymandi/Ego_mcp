# package-install Specification

## Purpose

Defines how the Figma bridge (MCP server, bridge daemon, Figma plugin and skill) gets onto a machine from its GitHub repository, ready to run, with no machine-specific paths.

## Requirements

### Requirement: Install from GitHub with one command
The package SHALL install from the latest GitHub release of the repository with `npm install -g https://github.com/ozymandi/Ego_mcp/releases/latest/download/gemma-figma-mcp.tgz` on Windows and macOS with Node 20 or newer, with no build step on the user's machine. The result SHALL contain the built server, the built daemon, the built Figma plugin with its `manifest.json`, and the `figma-mcp` skill.

#### Scenario: Clean global install
- **WHEN** a user on a machine with Node 20+ and no previous copy runs the install command
- **THEN** the command finishes without errors
- **AND** the installed package contains `dist/server.js`, `dist/daemon.js`, `plugin/manifest.json`, `plugin/dist/code.js`, `plugin/dist/ui.html` and `skills/figma-mcp/SKILL.md`
- **AND** the `gemma-figma-mcp` command is on the PATH

#### Scenario: Reinstall over an existing global install
- **WHEN** the package is already installed globally and the user runs the same install command again
- **THEN** the package is replaced with the latest released version
- **AND** the user's state folder (token, workspaces, screenshots, log) is left unchanged

### Requirement: Release asset
Each release SHALL carry one asset named `gemma-figma-mcp.tgz`, packed from a clean build of the tagged commit, so the install URL stays the same across versions. The release command SHALL install the packed file into a temporary prefix and check it before anything is published, and SHALL publish only when asked explicitly.

#### Scenario: Preparing a release
- **WHEN** the maintainer runs the release command without the publish flag
- **THEN** it builds, packs `gemma-figma-mcp.tgz`, installs it globally into a temporary prefix, checks the files and that the server answers `tools/list`, and publishes nothing

#### Scenario: Publishing a release
- **WHEN** the maintainer runs the release command with the publish flag after a passing check
- **THEN** a GitHub release `v<version>` is created with `gemma-figma-mcp.tgz` attached and marked as latest

### Requirement: Development install from a clone
A clone of the repository SHALL become a working install with `npm install` followed by `npm run setup`, with the same server, daemon, plugin and skill as the global install.

#### Scenario: Clone and set up
- **WHEN** a user clones the repository, runs `npm install` and then `npm run setup`
- **THEN** the server, daemon and plugin are built inside the clone
- **AND** `setup` registers the clients against the clone's files

### Requirement: Built output is not committed
Built files (`dist/`, `plugin/dist/`) SHALL stay out of git. They are produced by the release command for the release asset and by `npm install` in a clone.

#### Scenario: Repository content
- **WHEN** the repository is inspected after a release
- **THEN** `dist/` and `plugin/dist/` are not tracked by git

### Requirement: No machine paths in the repository
Tracked files SHALL contain no absolute paths of a specific machine or user. Docs and examples use the paths that `setup` prints or a documented placeholder.

#### Scenario: Path audit
- **WHEN** tracked files are searched for absolute drive or user-profile paths of the developer's machines (for example `E:/Projects`, `D:/work_cont`, `C:\Users\<name>`)
- **THEN** no matches are found outside the history records in `task.md` and `openspec/`
