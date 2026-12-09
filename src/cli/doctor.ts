// gemma-figma-mcp doctor — checks the install end to end and says how to fix
// what is wrong. Never prints the Figma token.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { WebSocket } from "ws";
import { loadEnv, packageRoot, stateDir, statePaths } from "../paths.js";
import { clients } from "./clients/index.js";
import { currentCopy } from "./copy.js";
import {
  bridgePort,
  commandLine,
  DEFAULT_PORT,
  line,
  listenerPid,
  looksLikeDaemon,
  manifestPath,
  pluginStamp,
  portOpen,
  readPidFile,
} from "./common.js";

let failed = 0;
const pass = (t: string) => line("pass", t);
const warn = (t: string, fix?: string) => line("warn", t, fix);
const fail = (t: string, fix?: string) => {
  failed++;
  line("fail", t, fix);
};

interface PluginFile {
  target: string;
  file: string | null;
  editor_type: string | null;
  build: string | null;
  raw_code_allowed?: boolean;
}

function listPluginFiles(port: number): Promise<PluginFile[] | null> {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://localhost:${port}`);
    const timer = setTimeout(() => {
      ws.terminate();
      resolve(null);
    }, 8000);
    let files: PluginFile[] = [];
    let waiting = 0;
    const finish = () => {
      clearTimeout(timer);
      ws.close();
      resolve(files);
    };
    ws.on("open", () => {
      ws.send(JSON.stringify({ role: "mcp" }));
      ws.send(JSON.stringify({ id: "doctor-list-files", type: "list_files" }));
    });
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.id === "doctor-list-files") {
          files = Array.isArray(msg.result?.files) ? msg.result.files : [];
          if (!files.length) return finish();
          // Ask each plugin for its live state (raw code switch).
          waiting = files.length;
          files.forEach((f, i) => ws.send(JSON.stringify({ id: `doctor-ping-${i}`, type: "ping", target: f.target })));
          return;
        }
        const m = /^doctor-ping-(\d+)$/.exec(String(msg.id));
        if (m) {
          const f = files[Number(m[1])];
          if (f && msg.ok && typeof msg.result?.raw_code_allowed === "boolean") f.raw_code_allowed = msg.result.raw_code_allowed;
          if (--waiting === 0) finish();
        }
      } catch {
        // ignore
      }
    });
    ws.on("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

export async function run(_args: string[]): Promise<number> {
  const copy = currentCopy();
  console.log(`gemma-figma-mcp doctor`);
  console.log(`  package : ${packageRoot}`);
  console.log(`  state   : ${stateDir}\n`);

  // Node
  const major = Number(process.versions.node.split(".")[0]);
  if (major >= 20) pass(`Node ${process.versions.node}`);
  else fail(`Node ${process.versions.node} is too old`, "install Node 20 or newer");

  // Build
  const built = ["dist/server.js", "dist/daemon.js", "plugin/dist/code.js", "plugin/dist/ui.html", "plugin/manifest.json", "skills/figma-mcp/SKILL.md"];
  const missing = built.filter((f) => !existsSync(path.join(packageRoot, f)));
  if (missing.length === 0) pass(`Build present (plugin build ${pluginStamp() ?? "unknown"})`);
  else fail(`Build incomplete: missing ${missing.join(", ")}`, "in a clone: npm install; installed: reinstall from the latest release");

  // State folder
  if (!existsSync(stateDir)) {
    warn(`State folder does not exist yet: ${stateDir}`, "it is created on the first server start, or run: gemma-figma-mcp setup");
  } else {
    const probe = path.join(stateDir, `.doctor-${process.pid}`);
    try {
      writeFileSync(probe, "");
      rmSync(probe);
      pass(`State folder writable: ${stateDir}`);
    } catch (err) {
      fail(`State folder not writable: ${(err as Error).message}`, `check permissions of ${stateDir}`);
    }
  }

  // Token
  const source = loadEnv();
  const token = process.env.FIGMA_TOKEN;
  if (!token) {
    fail("Figma token not found", `put FIGMA_TOKEN=<token> in ${statePaths.env}`);
  } else {
    const where = source === "environment" ? "environment" : source === "state" ? statePaths.env : `${path.join(packageRoot, ".env")} (legacy)`;
    try {
      const res = await fetch("https://api.figma.com/v1/me", {
        headers: { "X-Figma-Token": token },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) {
        const me = (await res.json()) as { handle?: string };
        pass(`Figma token works (user ${me.handle ?? "?"}, from ${where})`);
      } else {
        fail(`Figma token rejected (HTTP ${res.status}, from ${where})`, `create a new personal access token and put it in ${source === "environment" ? "the environment" : statePaths.env}`);
      }
    } catch (err) {
      warn(`Could not reach the Figma API: ${(err as Error).message}`, "check the network; REST tools need it, canvas tools do not");
    }
    if (source === "legacy") warn("Token is read from the package folder", `move it to ${statePaths.env}: gemma-figma-mcp setup`);
  }

  // Port vs manifest
  const port = bridgePort();
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const allowed: string[] = manifest?.networkAccess?.allowedDomains ?? [];
    if (allowed.includes(`ws://localhost:${port}`)) pass(`Plugin manifest allows ws://localhost:${port}`);
    else warn(`Bridge port ${port} is not allowed by the plugin manifest`, `the Figma plugin can only reach port ${DEFAULT_PORT}; unset FIGMA_BRIDGE_PORT`);
  } catch (err) {
    fail(`Plugin manifest unreadable: ${(err as Error).message}`);
  }

  // Daemon
  let pluginsChecked = false;
  if (await portOpen(port)) {
    const pid = listenerPid(port);
    const cmd = pid ? commandLine(pid) : null;
    const pidFile = readPidFile();
    if (pid && !looksLikeDaemon(cmd)) {
      fail(`Port ${port} is held by another program (pid ${pid})`, "close that program; the bridge needs this port");
    } else {
      const own = path.join(packageRoot, "dist", "daemon.js");
      const fromOther = cmd && !cmd.toLowerCase().replace(/\//g, "\\").includes(own.toLowerCase().replace(/\//g, "\\"));
      const relative = cmd && /(^|\s)["']?dist[\\/]daemon\.js/i.test(cmd);
      if (fromOther && !relative) {
        warn(`Bridge daemon on port ${port} runs from another copy: ${cmd}`, "gemma-figma-mcp stop (the next MCP server start brings up this copy's daemon)");
      } else {
        pass(`Bridge daemon running on port ${port}${pid ? ` (pid ${pid})` : ""}`);
      }
      if (pid && !pidFile) warn("Daemon has no pid file (started by an older build)", "gemma-figma-mcp stop finds it by port anyway");
    }

    // Plugins
    const files = await listPluginFiles(port);
    pluginsChecked = true;
    const stamp = pluginStamp();
    if (files === null) {
      warn("Could not ask the daemon for connected Figma files");
    } else if (files.length === 0) {
      warn("No Figma file has the plugin running", `in Figma: Plugins > Development > Haron (import from ${manifestPath} if it is not listed)`);
    } else {
      for (const f of files) {
        const label = `${f.file ?? "?"} [${f.editor_type ?? "?"}]`;
        if (stamp && f.build && f.build !== stamp) {
          warn(`Plugin in ${label} is build ${f.build}, this copy built ${stamp}`, `re-run the plugin in Figma; if that does not help, re-import it from ${manifestPath}`);
        } else {
          pass(`Plugin connected: ${label}${f.build ? ` (build ${f.build})` : ""}`);
        }
        if (f.raw_code_allowed === false) {
          line("info", `${label}: raw code (use_figma) is turned off in the plugin window`);
        }
      }
    }
  } else {
    warn(`Bridge daemon not running on port ${port}`, "it starts with the first MCP server; or start it: node " + path.join(packageRoot, "dist", "daemon.js"));
  }
  if (!pluginsChecked) line("info", "Plugin connections not checked (daemon not running)");

  // Clients
  console.log("");
  for (const c of clients) {
    const i = c.inspect(copy);
    if (!i.found) {
      line("info", `${c.label}: not found (${i.where})`);
      continue;
    }
    const fix = `gemma-figma-mcp setup --only ${c.id}`;
    if (i.server === "missing") warn(`${c.label}: bridge not registered (${i.where})`, fix);
    else if (i.server === "other") warn(`${c.label}: points to another copy: ${i.serverPath}`, `${fix}  (this copy: ${copy.server})`);
    else if (i.skill === "missing" || i.skill === "other") warn(`${c.label}: skill ${i.skill === "missing" ? "not linked" : "links elsewhere"}`, fix);
    else pass(`${c.label}: registered${i.server === "current" ? " to this copy" : ""}`);
    for (const n of i.notes) line("info", `${c.label}: ${n}`);
  }
  if (clients.length === 0) line("info", "No client checks available");

  console.log(failed ? `\n${failed} check(s) failed.` : "\nNo failures.");
  return failed ? 1 : 0;
}
