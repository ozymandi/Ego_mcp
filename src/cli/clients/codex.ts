// Codex: ~/.codex/config.toml. Edited as text so comments and the order of
// other tables survive: only the command/args lines of
// [mcp_servers.figma-desktop] and the FIGMA_MCP_PROFILE line of its .env
// table change; other keys and sub-tables (e.g. .tools.*) stay as they are.
import { existsSync } from "node:fs";
import path from "node:path";
import type { ClientModule, Copy, Edit, Profile } from "./types.js";
import { home, readText, serverState, skillLinkEdit, skillState, writeText } from "./util.js";

const NAME = "figma-desktop";
const dir = () => path.join(home(), ".codex");
const file = () => path.join(dir(), "config.toml");
const skillLink = () => path.join(dir(), "skills", "figma-mcp");

const HEADER = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(#.*)?$/;
const unquote = (key: string) => key.split(".").map((p) => p.trim().replace(/^"(.*)"$/, "$1")).join(".");

interface Block {
  key: string; // unquoted table key, e.g. mcp_servers.figma-desktop.env
  start: number; // header line index
  end: number; // first line after the block
}

function blocks(lines: string[]): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = HEADER.exec(lines[i]);
    if (!m) continue;
    if (out.length) out[out.length - 1].end = i;
    out.push({ key: unquote(m[1]), start: i, end: lines.length });
  }
  return out;
}

const tomlStr = (s: string) => JSON.stringify(s);

/** Returns the edited text, or null when it is already right. */
export function editCodexToml(text: string, copy: Copy, profile: Profile | undefined): string {
  let lines = text.split("\n");
  const mainKey = `mcp_servers.${NAME}`;
  const cmdLine = `command = ${tomlStr(copy.node)}`;
  const argsLine = `args = [ ${tomlStr(copy.server)} ]`;

  let main = blocks(lines).find((b) => b.key === mainKey);
  if (!main) {
    // Append a fresh table at the end.
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    lines.push("", `[${mainKey}]`, cmdLine, argsLine, "");
    main = blocks(lines).find((b) => b.key === mainKey)!;
  } else {
    const body = lines.slice(main.start + 1, main.end).join("\n");
    let next = body;
    // [ \t] rather than \s: \s would swallow the blank line after the key.
    const CMD = /^[ \t]*command[ \t]*=.*$/m;
    const ARGS = /^[ \t]*args[ \t]*=[ \t]*\[[\s\S]*?\][ \t]*$/m;
    next = CMD.test(next) ? next.replace(CMD, cmdLine) : `${cmdLine}\n${next}`;
    next = ARGS.test(next)
      ? next.replace(ARGS, argsLine)
      : next.replace(cmdLine, `${cmdLine}\n${argsLine}`);
    if (next !== body) {
      lines = [...lines.slice(0, main.start + 1), ...next.split("\n"), ...lines.slice(main.end)];
    }
  }

  // FIGMA_MCP_PROFILE in [mcp_servers.figma-desktop.env]
  const envKey = `${mainKey}.env`;
  const want = profile && profile !== "full" ? `FIGMA_MCP_PROFILE = ${tomlStr(profile)}` : null;
  const env = blocks(lines).find((b) => b.key === envKey);
  if (env) {
    const idx = lines.slice(env.start + 1, env.end).findIndex((l) => /^\s*FIGMA_MCP_PROFILE\s*=/.test(l));
    if (idx >= 0) {
      const at = env.start + 1 + idx;
      if (want) lines[at] = want;
      else lines.splice(at, 1);
    } else if (want) {
      lines.splice(env.start + 1, 0, want);
    }
  } else if (want) {
    const m = blocks(lines).find((b) => b.key === mainKey)!;
    let at = m.end;
    while (at > m.start + 1 && lines[at - 1].trim() === "") at--;
    lines.splice(at, 0, "", `[${envKey}]`, want);
  }
  return lines.join("\n");
}

export function codexServerPath(text: string): string | undefined {
  const lines = text.split("\n");
  const main = blocks(lines).find((b) => b.key === `mcp_servers.${NAME}`);
  if (!main) return undefined;
  const body = lines.slice(main.start + 1, main.end).join("\n");
  const m = /^\s*args\s*=\s*\[([\s\S]*?)\]/m.exec(body);
  if (!m) return "";
  const strings = m[1].match(/"(?:[^"\\]|\\.)*"|'[^']*'/g) ?? [];
  const vals = strings.map((s) => (s.startsWith("'") ? s.slice(1, -1) : JSON.parse(s)));
  return vals.find((v: string) => /[\\/](server|cli)\.js$/i.test(v)) ?? "";
}

export const codex: ClientModule = {
  id: "codex",
  label: "Codex",
  inspect(copy) {
    const found = existsSync(dir());
    const cur = found ? readText(file()) : null;
    const p = cur ? codexServerPath(cur.text) : undefined;
    const st = p === undefined ? serverState(undefined, copy) : serverState({ args: [p] }, copy);
    return { found, where: file(), ...st, skill: found ? skillState(skillLink(), copy) : "n/a", notes: [] };
  },
  plan(copy, profile) {
    const edits: Edit[] = [];
    const cur = readText(file());
    const before = cur?.text ?? "";
    const after = editCodexToml(before, copy, profile ?? "design");
    if (after !== before) {
      const p = cur ? codexServerPath(before) : undefined;
      edits.push({
        target: file(),
        summary: p === undefined ? `add [mcp_servers.${NAME}]` : `update [mcp_servers.${NAME}]`,
        details: [
          ...(p ? [`was: ${p}`] : []),
          `now: ${copy.node} ${copy.server}`,
          `FIGMA_MCP_PROFILE = ${profile ?? "design"}`,
        ],
        backup: cur ? file() : undefined,
        apply() {
          const fresh = readText(file());
          writeText(file(), editCodexToml(fresh?.text ?? "", copy, profile ?? "design"), fresh?.crlf ?? false);
        },
      });
    }
    const l = skillLinkEdit(skillLink(), copy);
    if (l) edits.push(l);
    return edits;
  },
};
