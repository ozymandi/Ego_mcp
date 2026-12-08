// Checks that every registered tool is in a profile (core/design) or marked
// full-only in src/profiles.ts, and writes scripts/eval/profiles.json from
// the same lists. Runs at the end of `npm run build`.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { PROFILES, FULL_ONLY } = await import(pathToFileURL(path.join(root, "dist", "profiles.js")).href);

// Collect registrations without starting the server's stdio loop.
const names = [];
McpServer.prototype.registerTool = function (name) {
  names.push(name);
  return { enable() {}, disable() {}, update() {}, remove() {} };
};
McpServer.prototype.connect = async function () {};
process.env.FIGMA_TOKEN = "profile-check";
process.env.FIGMA_BRIDGE_AUTOSTART = "0";
// Never touch the user's state folder from a build step.
const tmpHome = mkdtempSync(path.join(os.tmpdir(), "gemma-figma-mcp-profiles-"));
process.env.FIGMA_MCP_HOME = tmpHome;
// Present files stop the one-time copy from a clone's root into tmpHome.
writeFileSync(path.join(tmpHome, ".env"), "FIGMA_TOKEN=profile-check\n");
writeFileSync(path.join(tmpHome, "workspaces.json"), '{"workspaces":{}}');
process.on("exit", () => rmSync(tmpHome, { recursive: true, force: true }));
delete process.env.FIGMA_MCP_PROFILE;
await import(pathToFileURL(path.join(root, "dist", "server.js")).href);

const known = new Set([...PROFILES.core, ...PROFILES.design, ...FULL_ONLY]);
const unknownArch = PROFILES.architecture.filter((n) => !names.includes(n));
if (unknownArch.length) {
  console.error(`profiles: architecture lists tools that do not exist: ${unknownArch.join(", ")}`);
  process.exit(1);
}
const registered = new Set(names);
const missing = names.filter((n) => !known.has(n));
const stale = [...known].filter((n) => !registered.has(n));
// Rewrite only when the lists changed, so a build leaves the tree clean.
const profilesFile = path.join(root, "scripts", "eval", "profiles.json");
const profilesJson = JSON.stringify({ core: [...PROFILES.core], design: [...PROFILES.design], architecture: [...PROFILES.architecture], full: null }, null, 2) + "\n";
const current = existsSync(profilesFile) ? readFileSync(profilesFile, "utf8").replace(/\r\n/g, "\n") : null;
if (current !== profilesJson) writeFileSync(profilesFile, profilesJson);
console.log(`profiles: ${names.length} tools; core ${PROFILES.core.length}, design ${PROFILES.design.length}, architecture ${PROFILES.architecture.length}, full-only ${FULL_ONLY.length}`);
if (stale.length) console.log(`profiles: listed but not registered: ${stale.join(", ")}`);
if (missing.length) {
  console.error(`profiles: tools in no profile (add them to src/profiles.ts): ${missing.join(", ")}`);
  process.exit(1);
}
process.exit(0);
