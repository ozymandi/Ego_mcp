// Runs inside the plugin's UI iframe. Holds the WebSocket connection to the
// MCP server and forwards messages between the bridge and the plugin sandbox
// via figma's postMessage channel.

interface ParentEnvelope {
  pluginMessage: unknown;
  pluginId?: string;
}

const $ = (id: string) => document.getElementById(id)!;
const statusDot = $("status-dot");
const statusText = $("status-text");
const detailsEl = $("details");
const fileEl = $("file");
const bridgeEl = $("bridge");
const buildEl = $("build");
const hintEl = $("hint");
const reconnectBtn = $("reconnect") as HTMLButtonElement;
const toggleBtn = $("toggle-log") as HTMLButtonElement;
const rawCodeBox = $("raw-code") as HTMLInputElement;
const logEl = $("log");

// The manifest only lets the plugin reach this address.
const BRIDGE_URL = "ws://localhost:7575";
const bridgeLabel = BRIDGE_URL.replace(/^wss?:\/\//, "");
bridgeEl.textContent = bridgeLabel;

let ws: WebSocket | null = null;
let reconnectTimer: number | null = null;
let manualClose = false;

function log(line: string) {
  const ts = new Date().toLocaleTimeString([], { hour12: false });
  logEl.textContent = `${ts} ${line}\n${logEl.textContent ?? ""}`.slice(0, 4000);
}

// Fits the plugin window to the content after every visible change.
function fitWindow() {
  requestAnimationFrame(() => {
    toSandbox({ kind: "resize", height: Math.ceil(document.body.scrollHeight) });
  });
}

function setStatus(state: "ok" | "warn" | "err", text: string, hint?: string) {
  statusDot.classList.remove("ok", "warn");
  if (state === "ok") statusDot.classList.add("ok");
  if (state === "warn") statusDot.classList.add("warn");
  statusText.textContent = text;
  detailsEl.hidden = state !== "ok";
  hintEl.hidden = state === "ok";
  if (hint) hintEl.textContent = hint;
  fitWindow();
}

const WAITING_HINT = `Waiting for the bridge on ${bridgeLabel}. It starts with your MCP client, or run gemma-figma-mcp doctor.`;

function toSandbox(msg: unknown) {
  parent.postMessage({ pluginMessage: msg } as ParentEnvelope, "*");
}

// `retry`: an automatic retry every 2 s; it keeps "Not connected" on screen
// instead of flashing "Connecting…".
function connect(url: string, retry = false) {
  manualClose = false;
  if (ws) {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }
  if (!retry) setStatus("warn", "Connecting…", `Connecting to ${bridgeLabel}.`);
  try {
    ws = new WebSocket(url);
  } catch (err) {
    log(`ws init failed: ${(err as Error).message}`);
    scheduleReconnect(url);
    return;
  }

  ws.addEventListener("open", () => {
    setStatus("ok", "Connected");
    log("connected");
    // Declare role to the bridge daemon. Without this, the daemon will not
    // route messages to/from this socket.
    try {
      ws!.send(JSON.stringify({ role: "plugin" }));
    } catch (err) {
      log(`role send failed: ${(err as Error).message}`);
    }
    toSandbox({ kind: "bridge-status", connected: true });
  });

  ws.addEventListener("close", (ev) => {
    setStatus("err", "Not connected", WAITING_HINT);
    log(`closed: ${ev.code} ${ev.reason || ""}`);
    toSandbox({ kind: "bridge-status", connected: false });
    if (!manualClose) scheduleReconnect(url);
  });

  ws.addEventListener("error", () => {
    log("socket error");
  });

  ws.addEventListener("message", (ev) => {
    let data: unknown;
    try {
      data = JSON.parse(typeof ev.data === "string" ? ev.data : String(ev.data));
    } catch (err) {
      log(`bad message: ${(err as Error).message}`);
      return;
    }
    // Forward the wire request to the sandbox.
    toSandbox({ kind: "request", request: data });
  });
}

function scheduleReconnect(url: string) {
  if (reconnectTimer !== null) return;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    connect(url, true);
  }, 2000);
}

// Messages from the sandbox — primarily responses for the MCP server.
window.addEventListener("message", (event) => {
  const data = (event.data as ParentEnvelope | undefined)?.pluginMessage;
  if (!data || typeof data !== "object") return;
  const msg = data as {
    kind?: string;
    response?: unknown;
    file?: string;
    editorType?: string;
    build?: string;
    rawCode?: boolean;
  };
  if (msg.kind === "response" && ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg.response));
  } else if (msg.kind === "info") {
    const editor = msg.editorType === "figjam" ? "FigJam" : msg.editorType === "dev" ? "Dev Mode" : "design";
    fileEl.textContent = `${msg.file ?? "Untitled"} · ${editor}`;
    fileEl.title = fileEl.textContent;
    buildEl.textContent = (msg.build ?? "unknown").replace(/\s+\S+$/, "");
    buildEl.title = msg.build ?? "";
    if (typeof msg.rawCode === "boolean") rawCodeBox.checked = msg.rawCode;
    fitWindow();
  }
});

rawCodeBox.addEventListener("change", () => {
  toSandbox({ kind: "set-raw-code", value: rawCodeBox.checked });
  log(rawCodeBox.checked ? "raw code allowed" : "raw code turned off");
});

toggleBtn.addEventListener("click", () => {
  const open = toggleBtn.getAttribute("aria-expanded") !== "true";
  toggleBtn.setAttribute("aria-expanded", String(open));
  logEl.hidden = !open;
  fitWindow();
});

reconnectBtn.addEventListener("click", () => {
  manualClose = true;
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  log("reconnect");
  connect(BRIDGE_URL);
});

// Auto-connect on load; ask the sandbox for file name and build.
toSandbox({ kind: "ready" });
setStatus("err", "Not connected", WAITING_HINT);
connect(BRIDGE_URL);
