# user-state Specification

## Purpose

Keeps the bridge's per-user data (Figma token, workspaces, screenshots, daemon log) outside the installed package, so it survives reinstalls and does not depend on where the package lives.

## Requirements

### Requirement: Per-user state folder
The server, daemon and CLI SHALL read and write user state in one per-user folder: `%APPDATA%\ego-figma-mcp` on Windows, `~/Library/Application Support/ego-figma-mcp` on macOS, and `$XDG_CONFIG_HOME/ego-figma-mcp` (default `~/.config/ego-figma-mcp`) elsewhere. The folder is created on first use.

#### Scenario: First run creates the folder
- **WHEN** the server starts and the state folder does not exist
- **THEN** the folder is created
- **AND** screenshots, the workspaces file and the daemon log are written inside it

#### Scenario: State survives a reinstall
- **WHEN** the package is uninstalled and installed again
- **THEN** the token, workspaces and screenshots from before are still used

### Requirement: State folder override
When the environment variable `FIGMA_MCP_HOME` is set, it SHALL be used as the state folder instead of the default.

#### Scenario: Override in a client config
- **WHEN** a client starts the server with `FIGMA_MCP_HOME` set to a folder
- **THEN** the token is read from `.env` in that folder and all state is written there

### Requirement: Token lookup order
The Figma token SHALL be taken from the `FIGMA_TOKEN` environment variable first, then from `.env` in the state folder. The token SHALL NOT be written into any client config by `setup`.

#### Scenario: Token only in the state folder
- **WHEN** `FIGMA_TOKEN` is not set in the environment and `.env` in the state folder contains it
- **THEN** REST tools authenticate with that token

#### Scenario: Missing token
- **WHEN** no token is found
- **THEN** the server exits with an error that names the expected `.env` path in the state folder

### Requirement: Daemon working directory
The bridge daemon SHALL run with the state folder as its working directory and log to `daemon.log` there, never inside the package folder.

#### Scenario: Daemon autostart
- **WHEN** the server starts the daemon automatically
- **THEN** the daemon's working directory is the state folder and its output goes to `daemon.log` in that folder

### Requirement: One-time migration from the package folder
On first run, when the state folder has no `.env` or no workspaces file and the package or clone folder has them, they SHALL be copied (not moved) into the state folder, and the copy SHALL be reported once.

#### Scenario: Migrating an existing clone
- **WHEN** `setup` runs from a clone that has `.env` and `.workspaces.json` and the state folder has neither
- **THEN** both files are copied into the state folder and `setup` lists what was copied
- **AND** the originals stay where they were

#### Scenario: State folder already populated
- **WHEN** the state folder already has `.env`
- **THEN** nothing is copied and the existing file is not overwritten
