// Checks every tool's input schema against the subset of JSON Schema that
// Gemini function declarations accept (Google Antigravity, Gemini CLI).
// Usage: node scripts/check-gemini-schemas.mjs   (after npm run build:server)
//
// Gemini takes an OpenAPI 3.0 style subset: type (one string), format,
// description, nullable, enum, properties, required, items (one schema),
// minItems/maxItems, minimum/maximum, minLength/maxLength, pattern, anyOf.
// Not accepted: $ref/$defs, const, exclusiveMinimum/Maximum, type arrays,
// tuple items, additionalProperties, oneOf/allOf/not, patternProperties,
// propertyNames.
// Free-form maps (an object with additionalProperties and no properties) are
// warnings: the strict OpenAPI subset rejects them, while clients that send
// Gemini the full JSON Schema (parametersJsonSchema) accept them; check the
// tools that use them live in the client.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BANNED = ["$ref", "$defs", "definitions", "const", "exclusiveMinimum", "exclusiveMaximum", "oneOf", "allOf", "not", "patternProperties", "propertyNames", "$schema", "if", "then", "else", "dependentSchemas"];

function listTools() {
  const home = mkdtempSync(path.join(os.tmpdir(), "gemma-figma-mcp-gemini-"));
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join(root, "dist", "server.js")], {
      env: { ...process.env, FIGMA_TOKEN: "schema-check", FIGMA_BRIDGE_AUTOSTART: "0", FIGMA_MCP_HOME: home, FIGMA_MCP_PROFILE: "full" },
      stdio: ["pipe", "pipe", "ignore"],
    });
    let buf = "";
    const done = (v, err) => {
      p.kill();
      rmSync(home, { recursive: true, force: true });
      err ? reject(err) : resolve(v);
    };
    p.stdout.on("data", (d) => {
      buf += d;
      for (const line of buf.split("\n")) {
        try {
          const m = JSON.parse(line);
          if (m.id === 2) done(m.result.tools);
        } catch {
          // partial line
        }
      }
    });
    const send = (o) => p.stdin.write(JSON.stringify(o) + "\n");
    send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "gemini-check", version: "0" } } });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    setTimeout(() => done(null, new Error("server did not answer tools/list")), 20000);
  });
}

function walk(schema, at, out, warn, top) {
  if (!schema || typeof schema !== "object") return;
  for (const k of BANNED) if (k in schema) out.push(`${at}: ${k}`);
  if (Array.isArray(schema.type)) out.push(`${at}: type is an array (${schema.type.join("|")})`);
  if (Array.isArray(schema.items)) out.push(`${at}: tuple items`);
  const props = Object.keys(schema.properties ?? {});
  if (!top && schema.type === "object" && props.length === 0) {
    warn.push(`${at}: free-form map (object without properties)`);
  } else if ("additionalProperties" in schema) {
    out.push(`${at}: additionalProperties`);
  }
  for (const [k, v] of Object.entries(schema.properties ?? {})) walk(v, `${at}.${k}`, out, warn, false);
  if (schema.items && !Array.isArray(schema.items)) walk(schema.items, `${at}[]`, out, warn, false);
  for (const [i, v] of (schema.anyOf ?? []).entries()) walk(v, `${at}<anyOf ${i}>`, out, warn, false);
}

const tools = await listTools();
let bad = 0;
const warns = [];
for (const t of tools) {
  const out = [];
  walk(t.inputSchema, t.name, out, warns, true);
  if (out.length) {
    bad++;
    for (const o of out) console.log(`FAIL ${o}`);
  }
}
for (const w of warns) console.log(`warn ${w}`);
console.log(`
${tools.length} tools checked: ${bad} with schema features Gemini rejects, ${warns.length} free-form map(s) to check live.`);
process.exit(bad ? 1 : 0);
