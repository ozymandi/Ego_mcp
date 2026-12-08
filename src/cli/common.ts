// Shared helpers for the setup / doctor / stop commands.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { packageRoot, statePaths } from "../paths.js";

export const DEFAULT_PORT = 7575;

export function bridgePort(): number {
  const raw = Number(process.env.FIGMA_BRIDGE_PORT);
  return Number.isInteger(raw) && raw > 0 ? raw : DEFAULT_PORT;
}

export function portOpen(port: number, host = "localhost", timeoutMs = 700): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.connect({ host, port });
    const done = (v: boolean) => {
      sock.removeAllListeners();
      sock.destroy();
      resolve(v);
    };
    sock.setTimeout(timeoutMs, () => done(false));
    sock.once("connect", () => done(true));
    sock.once("error", () => done(false));
  });
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function readPidFile(): { pid: number; port: number } | null {
  try {
    const v = JSON.parse(readFileSync(statePaths.daemonPid, "utf8"));
    return typeof v?.pid === "number" ? { pid: v.pid, port: Number(v.port) || DEFAULT_PORT } : null;
  } catch {
    return null;
  }
}

/** PID listening on a local TCP port, or null. */
export function listenerPid(port: number): number | null {
  if (process.platform === "win32") {
    const r = spawnSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8" });
    for (const line of (r.stdout ?? "").split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      if (cols.length >= 5 && cols[3] === "LISTENING" && cols[1].endsWith(`:${port}`)) {
        const pid = Number(cols[4]);
        if (pid > 0) return pid;
      }
    }
    return null;
  }
  const r = spawnSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"], { encoding: "utf8" });
  const pid = Number((r.stdout ?? "").trim().split(/\s+/)[0]);
  return pid > 0 ? pid : null;
}

/** Command line of a process, or null when it cannot be read. */
export function commandLine(pid: number): string | null {
  if (process.platform === "win32") {
    const r = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`],
      { encoding: "utf8" },
    );
    const s = (r.stdout ?? "").trim();
    return s || null;
  }
  const r = spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
  const s = (r.stdout ?? "").trim();
  return s || null;
}

/** True when the command line is node running a bridge daemon.js. */
export function looksLikeDaemon(cmd: string | null): boolean {
  if (!cmd) return false;
  return /node(\.exe)?["']?\s/i.test(cmd) && /(^|[\\/\s"'])dist[\\/]daemon\.js/i.test(cmd);
}

/** Build stamp baked into a built plugin (plugin/dist/code.js), or null. */
export function pluginStamp(root = packageRoot): string | null {
  const code = path.join(root, "plugin", "dist", "code.js");
  if (!existsSync(code)) return null;
  const m = /BUILD\s*=\s*"([^"]+)"/.exec(readFileSync(code, "utf8"));
  return m ? m[1] : null;
}

export const manifestPath = path.join(packageRoot, "plugin", "manifest.json");
export const serverEntry = path.join(packageRoot, "dist", "server.js");
export const skillDir = path.join(packageRoot, "skills", "figma-mcp");
export const skillsRoot = path.join(packageRoot, "skills");

// ---- output ---------------------------------------------------------------

export type Level = "pass" | "warn" | "fail" | "info";
const TAG: Record<Level, string> = { pass: "  ok  ", warn: " warn ", fail: " FAIL ", info: "      " };

export function line(level: Level, text: string, fix?: string): void {
  console.log(`[${TAG[level]}] ${text}`);
  if (fix) console.log(`         -> ${fix}`);
}

export function hasFlag(args: string[], ...names: string[]): boolean {
  return args.some((a) => names.includes(a));
}

export function flagValue(args: string[], name: string): string | undefined {
  const i = args.findIndex((a) => a === name || a.startsWith(name + "="));
  if (i < 0) return undefined;
  const a = args[i];
  return a.includes("=") ? a.slice(a.indexOf("=") + 1) : args[i + 1];
}

/** Same file, ignoring case on Windows and slash direction. */
export function samePath(a: string, b: string): boolean {
  const n = (p: string) => {
    const r = path.resolve(p).replace(/[\\/]+$/, "");
    return process.platform === "win32" ? r.toLowerCase() : r;
  };
  return n(a) === n(b);
}
