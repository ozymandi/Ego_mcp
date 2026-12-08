# bridge-diagnostics Specification

## Purpose

Lets the user check that the bridge works end to end on a machine and fix what does not, and stop the bridge daemon safely before an update.

## Requirements

### Requirement: Doctor command
`gemma-figma-mcp doctor` SHALL check, in order: Node version, built files of the current copy, the state folder, the Figma token (presence and a `whoami` call, without printing the token), the bridge daemon port, connected Figma plugin files and their build stamp, and each client that setup supports. Each check prints pass, warn or fail with a one-line fix.

#### Scenario: Everything set up
- **WHEN** the package is installed, the token is valid, the daemon runs, the plugin is open in Figma and all detected clients point to the current copy
- **THEN** every check passes and the command exits with code 0

#### Scenario: Client points to another copy
- **WHEN** a client config points `figma-desktop` or `gemma_figma` to a `dist/server.js` other than the current copy's
- **THEN** that client is reported as a warning with both paths and the fix `gemma-figma-mcp setup --only <client>`

#### Scenario: Failure exit code
- **WHEN** any check fails
- **THEN** the command exits with a non-zero code

### Requirement: Token never shown
Doctor and setup SHALL NOT print the token or any part of it.

#### Scenario: Invalid token
- **WHEN** the token is rejected by the Figma API
- **THEN** doctor reports the failure and the `.env` path, without printing the token

### Requirement: Plugin build check
Doctor SHALL compare the build stamp reported by each connected plugin with the stamp of the current copy's plugin build and warn when they differ.

#### Scenario: Stale plugin
- **WHEN** the plugin running in Figma reports an older build stamp than the built plugin
- **THEN** doctor warns that the plugin must be re-run in Figma, or re-imported from the printed manifest path

### Requirement: Port and manifest agreement
Doctor SHALL warn when the bridge port in use differs from the port the plugin manifest allows.

#### Scenario: Custom port
- **WHEN** `FIGMA_BRIDGE_PORT` is set to a port other than 7575
- **THEN** doctor warns that the Figma plugin can only reach port 7575

### Requirement: Stop command
`gemma-figma-mcp stop` SHALL stop the bridge daemon started for the current user and report whether it was running.

#### Scenario: Stop before update
- **WHEN** the daemon is running and the user runs `gemma-figma-mcp stop`
- **THEN** the daemon exits, the bridge port closes, and the command reports it

#### Scenario: Nothing to stop
- **WHEN** no daemon is running
- **THEN** the command reports that and exits with code 0
