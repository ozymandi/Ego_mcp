// Where things live. The package (server, daemon, plugin, skill) is wherever
// it was installed or cloned; user state (token, workspaces, screenshots,
// daemon log) lives in one per-user folder so it survives reinstalls.
//
//   Windows : %APPDATA%\ego-figma-mcp
//   macOS   : ~/Library/Application Support/ego-figma-mcp
//   other   : $XDG_CONFIG_HOME/ego-figma-mcp (default ~/.config/ego-figma-mcp)
//   FIGMA_MCP_HOME overrides all of them.

import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const APP_DIR = "ego-figma-mcp";

/** Package or clone root: the folder that holds dist/, plugin/, skills/. */
export const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const distDir = path.join(packageRoot, "dist");

export function defaultStateDir(): string {
  const home = os.homedir();
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), APP_DIR);
  }
  if (process.platform === "darwin") {
    return path.join(home, "Library", "Application Support", APP_DIR);
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), APP_DIR);
}

export const stateDir = process.env.FIGMA_MCP_HOME?.trim()
  ? path.resolve(process.env.FIGMA_MCP_HOME.trim())
  : defaultStateDir();

export const statePaths = {
  env: path.join(stateDir, ".env"),
  workspaces: path.join(stateDir, "workspaces.json"),
  screenshots: path.join(stateDir, "screenshots"),
  daemonLog: path.join(stateDir, "daemon.log"),
  daemonPid: path.join(stateDir, "daemon.pid"),
  lmstudioPrompt: path.join(stateDir, "lmstudio-system-prompt.md"),
};

/** Files an older install kept in the package or clone root. */
export function legacyPaths(root = packageRoot) {
  return {
    env: path.join(root, ".env"),
    workspaces: path.join(root, ".workspaces.json"),
  };
}

export function ensureStateDir(): string {
  mkdirSync(stateDir, { recursive: true });
  return stateDir;
}

export type EnvSource = "environment" | "state" | "legacy" | "missing";

/**
 * Loads settings: process environment first, then <state>/.env, then the
 * legacy <package>/.env (a clone set up before the state folder existed).
 * Values already in the environment are never overridden.
 */
export function loadEnv(): EnvSource {
  const had = Boolean(process.env.FIGMA_TOKEN);
  if (existsSync(statePaths.env)) dotenv.config({ path: statePaths.env, quiet: true });
  if (had) return "environment";
  if (process.env.FIGMA_TOKEN) return "state";
  const legacy = legacyPaths().env;
  if (existsSync(legacy)) {
    dotenv.config({ path: legacy, quiet: true });
    if (process.env.FIGMA_TOKEN) return "legacy";
  }
  return "missing";
}

export interface MigrationItem {
  file: "env" | "workspaces";
  from: string;
  to: string;
}

/**
 * Copies .env and .workspaces.json from an older install (package or clone
 * root) into the state folder when the state folder does not have them yet.
 * Never moves or overwrites. Returns what was (or, with dryRun, would be) copied.
 */
export function migrateLegacyState(root = packageRoot, dryRun = false): MigrationItem[] {
  const legacy = legacyPaths(root);
  const items: MigrationItem[] = [];
  if (existsSync(legacy.env) && !existsSync(statePaths.env)) {
    items.push({ file: "env", from: legacy.env, to: statePaths.env });
  }
  if (existsSync(legacy.workspaces) && !existsSync(statePaths.workspaces)) {
    items.push({ file: "workspaces", from: legacy.workspaces, to: statePaths.workspaces });
  }
  if (!dryRun && items.length) {
    ensureStateDir();
    for (const it of items) copyFileSync(it.from, it.to);
  }
  return items;
}
