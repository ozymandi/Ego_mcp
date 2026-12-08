// Claude Code: the server is registered at user scope through the `claude`
// CLI (its own file format stays its business); the skill is linked into
// ~/.claude/skills/figma-mcp.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ClientModule, Copy, Edit, Profile } from "./types.js";
import { home, serverState, skillLinkEdit, skillState } from "./util.js";

const NAME = "figma-desktop";
// CLAUDE_CONFIG_DIR moves both the settings folder and .claude.json.
const claudeDir = () => process.env.CLAUDE_CONFIG_DIR?.trim() || path.join(home(), ".claude");
const claudeJson = () =>
  process.env.CLAUDE_CONFIG_DIR?.trim()
    ? path.join(process.env.CLAUDE_CONFIG_DIR.trim(), ".claude.json")
    : path.join(home(), ".claude.json");
const skillLink = () => path.join(claudeDir(), "skills", "figma-mcp");

function userEntry(): unknown {
  try {
    return JSON.parse(readFileSync(claudeJson(), "utf8"))?.mcpServers?.[NAME];
  } catch {
    return undefined;
  }
}

function sameRegistration(copy: Copy, profile: Profile | undefined): boolean {
  const e = userEntry() as { command?: string; args?: string[]; env?: Record<string, string> } | undefined;
  if (!e || serverState(e, copy).server !== "current") return false;
  const want = profile && profile !== "full" ? profile : undefined;
  return (e.env?.FIGMA_MCP_PROFILE || undefined) === want;
}

/** How to run the claude CLI here, or null when it is not on the PATH. */
function claudeCli(): { cmd: string; shell: boolean } | null {
  const isWin = process.platform === "win32";
  const r = spawnSync(isWin ? "where" : "which", ["claude"], { encoding: "utf8" });
  if (r.status !== 0) return null;
  const first = r.stdout.split(/\r?\n/).find((l) => l.trim())?.trim();
  if (!first) return null;
  return { cmd: first, shell: isWin && /\.(cmd|bat)$/i.test(first) };
}

function addArgs(copy: Copy, profile: Profile | undefined): string[] {
  const env = profile && profile !== "full" ? ["-e", `FIGMA_MCP_PROFILE=${profile}`] : [];
  // The name goes before -e: -e takes every value that follows it.
  return ["mcp", "add", NAME, "--scope", "user", ...env, "--", copy.node, copy.server];
}

const quote = (a: string) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);

function gitIgnoreNote(): string | null {
  const dir = claudeDir();
  if (!existsSync(path.join(dir, ".git"))) return null;
  let ignore = "";
  try {
    ignore = readFileSync(path.join(dir, ".gitignore"), "utf8");
  } catch {
    // no .gitignore
  }
  return /^\s*\/?skills\/figma-mcp\/?\s*$/m.test(ignore)
    ? null
    : "~/.claude is a git repository and its .gitignore has no 'skills/figma-mcp' line; add it so the linked skill is not committed";
}

export const claude: ClientModule = {
  id: "claude",
  label: "Claude Code",
  inspect(copy) {
    const found = existsSync(claudeJson()) || existsSync(claudeDir());
    const note = gitIgnoreNote();
    return {
      found,
      where: claudeJson(),
      ...serverState(userEntry(), copy),
      skill: found ? skillState(skillLink(), copy) : "n/a",
      notes: note ? [note] : [],
    };
  },
  plan(copy, profile) {
    const edits: Edit[] = [];
    if (!sameRegistration(copy, profile)) {
      const cli = claudeCli();
      const args = addArgs(copy, profile);
      const shown = `claude ${args.map(quote).join(" ")}`;
      const had = Boolean(userEntry());
      if (cli) {
        edits.push({
          target: "claude mcp (user scope)",
          summary: `${had ? "re-register" : "register"} ${NAME}`,
          details: [shown],
          apply() {
            const run = (a: string[]) =>
              spawnSync(cli.cmd, cli.shell ? a.map(quote) : a, { encoding: "utf8", shell: cli.shell });
            // Remove first whether or not we saw an entry; a missing one is fine.
            run(["mcp", "remove", "--scope", "user", NAME]);
            const r = run(args);
            if (r.status !== 0) throw new Error(`claude mcp add failed: ${(r.stderr || r.stdout).trim()}`);
          },
        });
      } else {
        edits.push({
          target: "claude mcp (user scope)",
          summary: `the claude command is not on the PATH; run this yourself`,
          details: [had ? `claude mcp remove --scope user ${NAME}` : "", shown].filter(Boolean),
          manual: true,
          apply() {},
        });
      }
    }
    const l = skillLinkEdit(skillLink(), copy);
    if (l) edits.push(l);
    return edits;
  },
};
