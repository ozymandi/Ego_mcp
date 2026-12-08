// Helpers shared by the client modules: backups, JSON configs, skill links.
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { samePath } from "../common.js";
import type { Copy, Edit, Profile } from "./types.js";

export const home = () => os.homedir();

export function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Copies a file to <file>.bak-<timestamp> and returns the backup path. */
export function backupFile(file: string): string | null {
  if (!existsSync(file)) return null;
  const to = `${file}.bak-${stamp()}`;
  copyFileSync(file, to);
  return to;
}

/** Writes text keeping the file's line endings when it already exists. */
export function writeText(file: string, text: string, crlf: boolean): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, crlf ? text.replace(/\r?\n/g, "\r\n") : text);
}

export function readText(file: string): { text: string; crlf: boolean } | null {
  if (!existsSync(file)) return null;
  const raw = readFileSync(file, "utf8");
  return { text: raw.replace(/\r\n/g, "\n"), crlf: raw.includes("\r\n") };
}

/** Indentation used by a JSON text (spaces or a tab), default two spaces. */
export function jsonIndent(text: string): string | number {
  const m = /\n([ \t]+)"/.exec(text);
  if (!m) return 2;
  return m[1].startsWith("\t") ? "\t" : m[1].length;
}

export interface StdioEntry {
  command: string;
  args: string[];
  env?: Record<string, string>;
}

export function stdioEntry(copy: Copy, profile: Profile | undefined): StdioEntry {
  const entry: StdioEntry = { command: copy.node, args: [copy.server] };
  if (profile && profile !== "full") entry.env = { FIGMA_MCP_PROFILE: profile };
  return entry;
}

/** dist/server.js an entry points to, if it is ours (args hold a server.js). */
export function entryServerPath(entry: unknown): string | undefined {
  const args = (entry as { args?: unknown })?.args;
  if (!Array.isArray(args)) return undefined;
  const hit = args.find((a) => typeof a === "string" && /[\\/](server|cli)\.js$/i.test(a));
  return typeof hit === "string" ? hit : undefined;
}

export function sameEntry(a: StdioEntry, b: unknown): boolean {
  const o = b as Partial<StdioEntry> | undefined;
  if (!o || typeof o.command !== "string" || !Array.isArray(o.args)) return false;
  const sameCmd = samePath(a.command, o.command) || o.command === a.command;
  const sameArgs = o.args.length === a.args.length && o.args.every((x, i) => typeof x === "string" && samePath(x, a.args[i]));
  const envA = JSON.stringify(a.env ?? {});
  const envB = JSON.stringify(o.env ?? {});
  return sameCmd && sameArgs && envA === envB;
}

/** Edit that sets mcpServers[name] in a JSON config (LM Studio, Antigravity). */
export function jsonServerEdit(file: string, name: string, entry: StdioEntry): Edit | null {
  const cur = readText(file);
  let data: Record<string, unknown> = {};
  if (cur && cur.text.trim()) {
    try {
      data = JSON.parse(cur.text);
    } catch (err) {
      throw new Error(`${file} is not valid JSON (${(err as Error).message}); fix it by hand first`);
    }
  }
  const servers = (data.mcpServers ?? {}) as Record<string, unknown>;
  const old = servers[name];
  if (sameEntry(entry, old)) return null;
  return {
    target: file,
    summary: old ? `replace mcpServers.${name}` : `add mcpServers.${name}`,
    details: [
      ...(old ? [`was: ${JSON.stringify(old)}`] : []),
      `now: ${JSON.stringify(entry)}`,
    ],
    backup: cur ? file : undefined,
    apply() {
      const fresh = readText(file);
      const d: Record<string, unknown> = fresh && fresh.text.trim() ? JSON.parse(fresh.text) : {};
      const s = (d.mcpServers ?? {}) as Record<string, unknown>;
      s[name] = entry;
      d.mcpServers = s;
      const indent = fresh ? jsonIndent(fresh.text) : 2;
      writeText(file, JSON.stringify(d, null, indent) + "\n", fresh?.crlf ?? false);
    },
  };
}

export function readJsonServer(file: string, name: string): unknown {
  const cur = readText(file);
  if (!cur) return undefined;
  try {
    return (JSON.parse(cur.text)?.mcpServers ?? {})[name];
  } catch {
    return undefined;
  }
}

// ---- skill links ----------------------------------------------------------

export type LinkState = "current" | "other" | "missing" | "folder";

export function linkState(linkPath: string, target: string): LinkState {
  let st;
  try {
    st = lstatSync(linkPath);
  } catch {
    return "missing";
  }
  if (st.isSymbolicLink()) {
    try {
      return samePath(realpathSync(linkPath), realpathSync(target)) ? "current" : "other";
    } catch {
      try {
        return samePath(readlinkSync(linkPath), target) ? "current" : "other";
      } catch {
        return "other";
      }
    }
  }
  return "folder";
}

/** Edit that points <linkPath> at the skill folder (junction on Windows). */
export function skillLinkEdit(linkPath: string, copy: Copy): Edit | null {
  const state = linkState(linkPath, copy.skillDir);
  if (state === "current") return null;
  const type = process.platform === "win32" ? "junction" : "dir";
  const make = () => {
    mkdirSync(path.dirname(linkPath), { recursive: true });
    symlinkSync(copy.skillDir, linkPath, type);
  };
  if (state === "missing") {
    return { target: linkPath, summary: `link skill -> ${copy.skillDir}`, apply: make };
  }
  const moved = `${linkPath}.bak-${stamp()}`;
  return {
    target: linkPath,
    summary:
      state === "other"
        ? `re-link skill (was ${safeReadlink(linkPath)}) -> ${copy.skillDir}`
        : `move the existing folder to ${path.basename(moved)} and link skill -> ${copy.skillDir}`,
    risky: state === "folder",
    apply() {
      renameSync(linkPath, moved);
      make();
    },
  };
}

function safeReadlink(p: string): string {
  try {
    return readlinkSync(p);
  } catch {
    return "?";
  }
}

export function skillState(linkPath: string, copy: Copy): "current" | "other" | "missing" {
  const s = linkState(linkPath, copy.skillDir);
  return s === "current" ? "current" : s === "missing" ? "missing" : "other";
}

export function serverState(entry: unknown, copy: Copy): { server: "current" | "other" | "missing"; serverPath?: string } {
  if (!entry) return { server: "missing" };
  const p = entryServerPath(entry);
  if (!p) return { server: "other", serverPath: JSON.stringify(entry) };
  return { server: samePath(p, copy.server) ? "current" : "other", serverPath: p };
}
