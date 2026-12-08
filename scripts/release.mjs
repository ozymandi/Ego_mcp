// Builds and packs the release asset, then checks it the way users install it.
//
//   npm run release              build, pack .release/gemma-figma-mcp.tgz, install it
//                                into a temporary global prefix and probe it; publishes nothing
//   npm run release -- --publish same, then `gh release create v<version> --latest` with the asset
//   npm run release -- --publish --name "Харон"   release title "v<version> — Харон"
//
// Users install with:
//   npm install -g https://github.com/ozymandi/Ego_mcp/releases/latest/download/gemma-figma-mcp.tgz
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const publish = process.argv.includes("--publish");
const nameAt = process.argv.indexOf("--name");
const releaseName = nameAt > 0 ? process.argv[nameAt + 1] : undefined;
if (nameAt > 0 && !releaseName) throw new Error("--name needs a value");
const ASSET = "gemma-figma-mcp.tgz";
const REQUIRED = [
  "dist/cli.js",
  "dist/server.js",
  "dist/daemon.js",
  "plugin/manifest.json",
  "plugin/dist/code.js",
  "plugin/dist/ui.html",
  "skills/figma-mcp/SKILL.md",
];

const isWin = process.platform === "win32";
// npm is a .cmd shim on Windows, which needs a shell and breaks on spaces in
// arguments; run its JS entry with node instead (set when started by npm run).
const npmCli = process.env.npm_execpath;
function sh(cmd, args, opts = {}) {
  if (cmd === "npm" && npmCli) [cmd, args] = [process.execPath, [npmCli, ...args]];
  else if (cmd === "npm") throw new Error("Run this through npm: npm run release");
  const r = spawnSync(cmd, args, { cwd: root, stdio: "pipe", encoding: "utf8", ...opts });
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(" ")} failed (${r.status}):\n${r.stdout}\n${r.stderr}`);
  }
  return r.stdout.trim();
}

function probe(entry, env) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [entry], { stdio: ["pipe", "pipe", "pipe"], env });
    let buf = "";
    let err = "";
    const waiting = new Map();
    let id = 0;
    p.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        try {
          const m = JSON.parse(line);
          waiting.get(m.id)?.(m);
        } catch {
          // not a JSON-RPC line
        }
      }
    });
    p.stderr.on("data", (d) => (err += d));
    const rpc = (method, params) =>
      new Promise((res) => {
        const n = ++id;
        waiting.set(n, res);
        p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
      });
    const timer = setTimeout(() => {
      p.kill();
      reject(new Error(`server did not answer within 20 s:\n${err.slice(-800)}`));
    }, 20000);
    (async () => {
      await rpc("initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "release-check", version: "0" },
      });
      p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
      const list = await rpc("tools/list", {});
      clearTimeout(timer);
      p.kill();
      resolve(list.result?.tools?.length ?? 0);
    })().catch(reject);
  });
}

const outDir = path.join(root, ".release");
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

console.log("Building and packing (npm pack runs the build)...");
const packed = sh("npm", ["pack", "--pack-destination", outDir]).split(/\r?\n/).pop();
const asset = path.join(outDir, ASSET);
renameSync(path.join(outDir, packed), asset);
console.log(`Packed ${path.relative(root, asset)}`);

const tmp = mkdtempSync(path.join(os.tmpdir(), "gemma-figma-mcp-release-"));
try {
  const prefix = path.join(tmp, "prefix");
  console.log(`Installing into a temporary global prefix: ${prefix}`);
  sh("npm", ["install", "-g", "--prefix", prefix, "--no-audit", "--no-fund", asset]);
  const installed = isWin
    ? path.join(prefix, "node_modules", pkg.name)
    : path.join(prefix, "lib", "node_modules", pkg.name);
  const missing = REQUIRED.filter((f) => !existsSync(path.join(installed, f)));
  if (missing.length) throw new Error(`Installed package is missing: ${missing.join(", ")}`);
  console.log(`Files present: ${REQUIRED.length}/${REQUIRED.length}`);

  const env = {
    ...process.env,
    FIGMA_TOKEN: "release-check",
    FIGMA_BRIDGE_AUTOSTART: "0",
    FIGMA_MCP_HOME: path.join(tmp, "state"),
  };
  const tools = await probe(path.join(installed, "dist", "cli.js"), env);
  if (!tools) throw new Error("Installed server listed no tools");
  console.log(`Installed server answers tools/list: ${tools} tools`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const tag = `v${pkg.version}`;
if (!publish) {
  console.log(`\nCheck passed. Nothing published. To publish ${tag}: npm run release -- --publish`);
  process.exit(0);
}

if (sh("git", ["status", "--porcelain"])) throw new Error("Working tree has changes; commit them before publishing.");
const head = sh("git", ["rev-parse", "HEAD"]);
if (!sh("git", ["branch", "-r", "--contains", head])) throw new Error("HEAD is not pushed; push it before publishing.");
const existing = spawnSync("gh", ["release", "view", tag], { cwd: root, stdio: "ignore" });
if (existing.status === 0) throw new Error(`Release ${tag} already exists; bump the version in package.json.`);

console.log(`Publishing ${tag}...`);
const url = sh("gh", [
  "release", "create", tag, asset,
  "--target", head,
  "--title", releaseName ? `${tag} — ${releaseName}` : tag,
  "--latest",
  "--notes", `Install or update: npm install -g https://github.com/ozymandi/Ego_mcp/releases/latest/download/${ASSET}`,
]);
console.log(url);
