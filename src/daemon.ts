#!/usr/bin/env node
// Standalone bridge daemon. Holds a long-lived WebSocket server on
// FIGMA_BRIDGE_PORT (default 7575) and routes wire messages between any
// number of Figma plugin instances (one per open file: a design file and a
// FigJam board can be connected at the same time) and any number of MCP
// server processes.
//
// Roles are declared by the first message a client sends:
//   { role: "plugin" }  — exec/get_* requests are forwarded TO this socket
//   { role: "mcp" }     — requests come FROM this socket, replies go back here
//
// Right after a plugin connects the daemon pings it to learn the file name
// and editor type. A request may carry `target` (file name, or "figma" /
// "figjam" when only one file of that editor type is open); without it the
// request goes to the only connected plugin, and fails with the list of
// files when several are connected. The request type "list_files" is
// answered by the daemon itself.
//
// The daemon keeps a map of request id -> originating mcp socket so plugin
// responses are routed back to the correct caller.

import { rmSync, writeFileSync } from "node:fs";
import { ensureStateDir, loadEnv, statePaths } from "./paths.js";
import { WebSocketServer, WebSocket } from "ws";

loadEnv();
// Run from the state folder, never the package folder: on Windows an open
// working directory inside the package blocks reinstalling it.
process.chdir(ensureStateDir());

const port = Number(process.env.FIGMA_BRIDGE_PORT ?? 7575);

const wss = new WebSocketServer({ port });

interface PluginInfo {
  seq: number; // connection order; the newest wins among equal names
  file?: string;
  editorType?: string;
  currentPage?: string;
  build?: string;
  connectedAt: string;
}

const plugins = new Map<WebSocket, PluginInfo>();
let pluginSeq = 0;
const mcps = new Set<WebSocket>();
// request id -> origin mcp socket and the plugin it was sent to
const pending = new Map<string, { origin: WebSocket; plugin: WebSocket }>();
// daemon-internal requests (ping on connect, list_files refresh)
const internal = new Map<string, (msg: WireMessage) => void>();
let internalSeq = 0;

interface RoleMessage {
  role: "plugin" | "mcp";
}

interface RequestMessage {
  id: string;
  type: string;
  payload?: unknown;
  target?: string | null;
}

interface ResponseMessage {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

type WireMessage = Partial<RoleMessage & RequestMessage & ResponseMessage>;

function safeSend(ws: WebSocket, data: string) {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(data);
  } catch (err) {
    console.error("[daemon] send error:", (err as Error).message);
  }
}

function openPlugins(): [WebSocket, PluginInfo][] {
  return [...plugins].filter(([ws]) => ws.readyState === WebSocket.OPEN);
}

function describe(info: PluginInfo): string {
  return `${info.file ?? "(unknown file)"} [${info.editorType ?? "?"}]`;
}

/** Ping a plugin from the daemon and store what it reports. */
function refreshInfo(ws: WebSocket, timeoutMs = 3000): Promise<void> {
  return new Promise((resolve) => {
    const id = `daemon:${++internalSeq}`;
    const timer = setTimeout(() => {
      internal.delete(id);
      resolve();
    }, timeoutMs);
    internal.set(id, (msg) => {
      clearTimeout(timer);
      const info = plugins.get(ws);
      const r = (msg.result ?? {}) as Record<string, unknown>;
      if (info && msg.ok) {
        if (typeof r.fileName === "string") info.file = r.fileName;
        if (typeof r.editorType === "string") info.editorType = r.editorType;
        const page = r.currentPage as { name?: string } | undefined;
        if (page?.name) info.currentPage = page.name;
        if (typeof r.build === "string") info.build = r.build;
      }
      resolve();
    });
    safeSend(ws, JSON.stringify({ id, type: "ping" }));
  });
}

async function listFiles() {
  await Promise.all(openPlugins().map(([ws]) => refreshInfo(ws)));
  return openPlugins()
    .sort((a, b) => a[1].seq - b[1].seq)
    .map(([, i]) => ({
      target: describe(i), // what select_file / transfer_nodes accept when names clash
      file: i.file ?? null,
      editor_type: i.editorType ?? null,
      current_page: i.currentPage ?? null,
      build: i.build ?? null,
      connected_at: i.connectedAt,
    }));
}

/** Pick the plugin a request goes to, or explain why none fits. */
function route(target: string | null | undefined): { ws?: WebSocket; error?: string } {
  const open = openPlugins();
  if (open.length === 0) return { error: "Figma plugin not connected to bridge daemon" };
  const newest = (list: [WebSocket, PluginInfo][]) =>
    list.sort((a, b) => b[1].seq - a[1].seq)[0]![0];
  const names = open.map(([, i]) => describe(i)).join("; ");
  if (target) {
    // "name", "name [figjam]" (name + editor type) or "figma" / "figjam"
    const m = target.trim().match(/^(.*?)\s*\[(figma|figjam|dev|slides)\]$/i);
    const t = (m ? m[1]! : target).trim().toLowerCase();
    const type = m ? m[2]!.toLowerCase() : null;
    const byName = open.filter(
      ([, i]) => (i.file ?? "").toLowerCase() === t && (!type || i.editorType === type),
    );
    const types = new Set(byName.map(([, i]) => i.editorType));
    if (types.size > 1) {
      return {
        error: `'${target}' names several connected files of different types (${names}); add the type, e.g. '${byName[0]![1].file} [figma]'.`,
      };
    }
    if (byName.length) return { ws: newest(byName) };
    if (t === "figma" || t === "figjam" || t === "dev") {
      const byType = open.filter(([, i]) => i.editorType === t);
      if (byType.length === 1) return { ws: byType[0]![0] };
      if (byType.length > 1) {
        return { error: `Several ${t} files are connected (${names}); target one by file name.` };
      }
    }
    return { error: `No connected Figma file matches '${target}'. Connected: ${names}.` };
  }
  if (open.length === 1) return { ws: open[0]![0] };
  return {
    error: `Several Figma files are connected (${names}). Call select_file with a file name first, or pass a target.`,
  };
}

wss.on("connection", (ws) => {
  let role: "plugin" | "mcp" | null = null;

  ws.on("message", (raw) => {
    let msg: WireMessage;
    try {
      msg = JSON.parse(raw.toString()) as WireMessage;
    } catch (err) {
      console.error("[daemon] bad json:", (err as Error).message);
      return;
    }

    // Role handshake — must be the first message.
    if (msg.role && !role) {
      if (msg.role === "plugin") {
        plugins.set(ws, { seq: ++pluginSeq, connectedAt: new Date().toISOString() });
        role = "plugin";
        void refreshInfo(ws).then(() => {
          const info = plugins.get(ws);
          console.error(
            `[daemon] plugin connected: ${info ? describe(info) : "?"} (${openPlugins().length} open)`,
          );
        });
      } else if (msg.role === "mcp") {
        mcps.add(ws);
        role = "mcp";
        console.error(`[daemon] mcp connected (${mcps.size} active)`);
      } else {
        console.error("[daemon] unknown role:", msg.role);
        ws.close(1008, "unknown role");
      }
      return;
    }

    if (!role) {
      console.error("[daemon] message before role handshake; closing");
      ws.close(1008, "expected role first");
      return;
    }

    if (role === "mcp") {
      // Forward a request to the plugin.
      if (typeof msg.id !== "string" || typeof msg.type !== "string") {
        console.error("[daemon] mcp sent malformed request");
        return;
      }
      const reqId = msg.id;
      if (msg.type === "list_files") {
        void listFiles().then((files) =>
          safeSend(ws, JSON.stringify({ id: reqId, ok: true, result: { files } })),
        );
        return;
      }
      const picked = route(msg.target);
      if (!picked.ws) {
        const errResp: ResponseMessage = { id: reqId, ok: false, error: picked.error };
        safeSend(ws, JSON.stringify(errResp));
        return;
      }
      pending.set(reqId, { origin: ws, plugin: picked.ws });
      const { target: _target, ...forward } = msg;
      safeSend(picked.ws, JSON.stringify(forward));
    } else if (role === "plugin") {
      // Forward a response back to whichever mcp issued the request.
      if (typeof msg.id !== "string") return;
      const own = internal.get(msg.id);
      if (own) {
        internal.delete(msg.id);
        own(msg);
        return;
      }
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      if (entry && entry.origin.readyState === WebSocket.OPEN) {
        safeSend(entry.origin, JSON.stringify(msg));
      }
    }
  });

  ws.on("close", () => {
    if (role === "plugin") {
      const info = plugins.get(ws);
      plugins.delete(ws);
      console.error(
        `[daemon] plugin disconnected: ${info ? describe(info) : "?"} (${openPlugins().length} open)`,
      );
      // Notify the MCPs waiting on this plugin that it is gone.
      for (const [id, entry] of pending) {
        if (entry.plugin !== ws) continue;
        const errResp: ResponseMessage = {
          id,
          ok: false,
          error: "Figma plugin disconnected before response",
        };
        safeSend(entry.origin, JSON.stringify(errResp));
        pending.delete(id);
      }
    } else if (role === "mcp") {
      mcps.delete(ws);
      for (const [id, entry] of pending) {
        if (entry.origin === ws) pending.delete(id);
      }
      console.error(`[daemon] mcp disconnected (${mcps.size} active)`);
    }
  });

  ws.on("error", (err) => {
    console.error("[daemon] socket error:", err.message);
  });
});

wss.on("listening", () => {
  const addr = wss.address();
  const shown =
    addr === null
      ? "(unknown)"
      : typeof addr === "string"
        ? addr
        : `${addr.address}:${addr.port}`;
  console.error(`[daemon] listening on ws://${shown}`);
  // Lets 'gemma-figma-mcp stop' find this process, however it was started.
  writeFileSync(statePaths.daemonPid, JSON.stringify({ pid: process.pid, port }));
});

process.on("exit", () => {
  try {
    rmSync(statePaths.daemonPid, { force: true });
  } catch {
    // ignore
  }
});

wss.on("error", (err) => {
  console.error("[daemon] fatal:", err);
  process.exit(1);
});

function shutdown() {
  console.error("[daemon] shutting down");
  for (const client of wss.clients) {
    try {
      client.close(1001, "daemon shutting down");
    } catch {
      // ignore
    }
  }
  wss.close(() => process.exit(0));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
