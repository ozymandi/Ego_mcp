// gemma-figma-mcp setup — registers this copy of the bridge in the LLM
// clients installed for the current user.
//
//   --dry-run          show the plan, change nothing
//   --yes, -y          apply without asking
//   --only a,b         only these clients (hermes, claude, codex, lmstudio,
//                      antigravity, custom)
//   --profile p        core | design | full for every client (default per client:
//                      Hermes and LM Studio core, Codex and Antigravity design,
//                      Claude Code full)
import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { migrateLegacyState, packageRoot, statePaths } from "../paths.js";
import { isProfileName, type ProfileName } from "../profiles.js";
import { clients } from "./clients/index.js";
import type { ClientModule, Edit } from "./clients/types.js";
import { backupFile } from "./clients/util.js";
import { flagValue, hasFlag, manifestPath } from "./common.js";
import { currentCopy } from "./copy.js";

const KNOWN = [...clients.map((c) => c.id), "custom"];

async function ask(question: string): Promise<boolean> {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const a = (await rl.question(`${question} [y/N] `)).trim().toLowerCase();
    return a === "y" || a === "yes" || a === "т" || a === "так";
  } finally {
    rl.close();
  }
}

function customSnippet(): string {
  const copy = currentCopy();
  return [
    "Custom agent (stdio MCP server):",
    `  command: ${copy.node}`,
    `  args:    ["${copy.server}"]`,
    `  env:     { FIGMA_MCP_PROFILE: "core" | "design" | "full" }   (optional)`,
    "",
    "  // @modelcontextprotocol/sdk client, Node",
    "  const transport = new StdioClientTransport({",
    `    command: ${JSON.stringify(copy.node)},`,
    `    args: [${JSON.stringify(copy.server)}],`,
    `    env: { ...process.env, FIGMA_MCP_PROFILE: "design" },`,
    "  });",
    `  Skill text for the system prompt: ${path.join(copy.skillDir, "SKILL.md")}`,
  ].join("\n");
}

export async function run(args: string[]): Promise<number> {
  const dryRun = hasFlag(args, "--dry-run", "-n");
  const yes = hasFlag(args, "--yes", "-y");
  const onlyRaw = flagValue(args, "--only");
  const only = onlyRaw ? onlyRaw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean) : null;
  const profileRaw = flagValue(args, "--profile");
  let profile: ProfileName | undefined;
  if (profileRaw !== undefined) {
    if (!isProfileName(profileRaw)) {
      console.error(`--profile must be core, design or full (got "${profileRaw}")`);
      return 2;
    }
    profile = profileRaw;
  }
  if (only) {
    const unknown = only.filter((o) => !KNOWN.includes(o));
    if (unknown.length) {
      console.error(`Unknown client(s): ${unknown.join(", ")}. Known: ${KNOWN.join(", ")}`);
      return 2;
    }
  }

  const copy = currentCopy();
  console.log(`gemma-figma-mcp setup${dryRun ? " (dry run)" : ""}`);
  console.log(`  this copy : ${packageRoot}`);
  console.log(`  server    : ${copy.node} ${copy.server}`);
  if (!existsSync(copy.server)) {
    console.error(`\n${copy.server} does not exist. Build first: npm install (in a clone).`);
    return 1;
  }

  // One-time copy of token and workspaces from the package/clone root.
  const moved = migrateLegacyState(packageRoot, dryRun);
  for (const m of moved) console.log(`  ${dryRun ? "would copy" : "copied"}: ${m.from} -> ${m.to}`);
  if (!existsSync(statePaths.env) && !process.env.FIGMA_TOKEN && !(dryRun && moved.some((m) => m.file === "env"))) {
    console.log(`  token     : not set. Put FIGMA_TOKEN=<your token> in ${statePaths.env}`);
  }
  console.log("");

  // Plan
  const selected: ClientModule[] = clients.filter((c) => !only || only.includes(c.id));
  const plans: { client: ClientModule; edits: Edit[] }[] = [];
  for (const c of selected) {
    const i = c.inspect(copy);
    if (!i.found) {
      console.log(`${c.label}: not found (${i.where})`);
      continue;
    }
    let edits: Edit[];
    try {
      edits = c.plan(copy, profile);
    } catch (err) {
      console.log(`${c.label}: cannot plan: ${(err as Error).message}`);
      continue;
    }
    if (edits.length === 0) {
      console.log(`${c.label}: up to date`);
    } else {
      console.log(`${c.label}:`);
      for (const e of edits) {
        console.log(`  - ${e.target}: ${e.summary}${e.risky ? "  (asks separately)" : ""}`);
        for (const d of e.details ?? []) console.log(`      ${d}`);
      }
      plans.push({ client: c, edits });
    }
    for (const n of i.notes) console.log(`  note: ${n}`);
  }

  const auto = plans.flatMap((p) => p.edits).filter((e) => !e.manual);
  if (auto.length && !dryRun) {
    console.log("");
    const go = yes || (await ask(`Apply ${auto.length} change(s)? Each changed file is backed up first.`));
    if (!go) {
      console.log(process.stdin.isTTY ? "Nothing changed." : "Nothing changed (not a terminal: re-run with --yes to apply).");
      return 0;
    }
    for (const { client, edits } of plans) {
      for (const e of edits) {
        if (e.manual) continue;
        if (e.risky && !(await ask(`${client.label}: ${e.summary}?`))) {
          console.log(`  skipped: ${e.target}`);
          continue;
        }
        try {
          const b = e.backup ? backupFile(e.backup) : null;
          await e.apply();
          console.log(`  done: ${client.label}: ${e.summary}${b ? `  (backup ${path.basename(b)})` : ""}`);
        } catch (err) {
          console.log(`  FAILED: ${client.label}: ${e.summary}: ${(err as Error).message}`);
        }
      }
      for (const line of client.after?.(copy) ?? []) console.log(`  ${line}`);
    }
  } else if (dryRun && auto.length) {
    console.log(`\nDry run: ${auto.length} change(s) planned, nothing written.`);
  }

  if (only?.includes("custom")) console.log(`\n${customSnippet()}`);

  console.log(`\nFigma plugin (once per machine): Plugins > Development > Import plugin from manifest...`);
  console.log(`  ${manifestPath}`);
  return 0;
}
