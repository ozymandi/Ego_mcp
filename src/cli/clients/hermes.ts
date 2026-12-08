// Hermes Agent: config.yaml in %LOCALAPPDATA%\hermes (Desktop on Windows) or
// ~/.hermes (CLI). Edited with the yaml document API so comments and other
// servers (e.g. the hosted `figma` server) stay as they are.
import { existsSync } from "node:fs";
import path from "node:path";
import YAML, { isMap, isSeq } from "yaml";
import { PROFILES } from "../../profiles.js";
import { samePath } from "../common.js";
import type { ClientModule, Copy, Edit, Profile } from "./types.js";
import { home, readText, serverState, writeText } from "./util.js";

const NAME = "gemma_figma";

function hermesDir(): string {
  const candidates = [
    ...(process.platform === "win32" && process.env.LOCALAPPDATA ? [path.join(process.env.LOCALAPPDATA, "hermes")] : []),
    path.join(home(), ".hermes"),
  ];
  return candidates.find((d) => existsSync(path.join(d, "config.yaml"))) ?? candidates.find((d) => existsSync(d)) ?? candidates[0];
}
const file = () => path.join(hermesDir(), "config.yaml");

/** An external_dirs entry that is a copy of this bridge's skills folder. */
function isBridgeSkills(dir: string, copy: Copy): boolean {
  if (samePath(dir, copy.skillsRoot)) return true;
  if (existsSync(path.join(dir, "figma-mcp", "SKILL.md"))) return true;
  // A stale entry from an old checkout that no longer exists on this machine.
  return !existsSync(dir) && /figma/i.test(dir) && /[\\/]skills[\\/]?$/i.test(dir);
}

export function editHermesYaml(text: string, copy: Copy, profile: Profile): { text: string; notes: string[] } {
  const doc = YAML.parseDocument(text || "{}\n");
  const notes: string[] = [];
  if (doc.errors.length) throw new Error(`config.yaml does not parse: ${doc.errors[0].message}`);

  const base = ["mcp_servers", NAME];
  const had = doc.hasIn(base);
  if (!had) {
    doc.setIn(base, doc.createNode({ command: copy.node, args: [copy.server], lazy: true, timeout: 120 }));
  } else {
    doc.setIn([...base, "command"], copy.node);
  }
  const args = doc.createNode([copy.server]);
  if (isSeq(args)) args.flow = true;
  doc.setIn([...base, "args"], args);

  if (profile === "full") {
    if (doc.hasIn([...base, "tools", "include"])) doc.deleteIn([...base, "tools", "include"]);
    const tools = doc.getIn([...base, "tools"]);
    if (isMap(tools) && tools.items.length === 0) doc.deleteIn([...base, "tools"]);
  } else {
    const list = doc.createNode([...PROFILES[profile]]);
    if (isSeq(list)) list.flow = true;
    doc.setIn([...base, "tools", "include"], list);
  }

  const dirsPath = ["skills", "external_dirs"];
  const cur = doc.getIn(dirsPath);
  const values: string[] = isSeq(cur) ? cur.items.map((n) => String((n as { value?: unknown }).value ?? n)) : [];
  const keep = values.filter((v) => !isBridgeSkills(v, copy) || samePath(v, copy.skillsRoot));
  for (const v of values) if (!keep.includes(v)) notes.push(`removes old skills entry ${v}`);
  if (!keep.some((v) => samePath(v, copy.skillsRoot))) keep.push(copy.skillsRoot);
  const changed = keep.length !== values.length || keep.some((v, i) => v !== values[i]);
  if (changed) {
    if (isSeq(cur)) {
      cur.items = cur.items.filter((n) => keep.includes(String((n as { value?: unknown }).value ?? n)));
      for (const v of keep) if (!values.includes(v)) cur.add(doc.createNode(v));
    } else {
      doc.setIn(dirsPath, doc.createNode(keep));
    }
  }
  return { text: doc.toString({ lineWidth: 0 }), notes };
}

function readEntry(text: string): unknown {
  try {
    return YAML.parse(text)?.mcp_servers?.[NAME];
  } catch {
    return undefined;
  }
}

function skillListed(text: string, copy: Copy): "current" | "other" | "missing" {
  let dirs: unknown;
  try {
    dirs = YAML.parse(text)?.skills?.external_dirs;
  } catch {
    return "missing";
  }
  if (!Array.isArray(dirs)) return "missing";
  if (dirs.some((d) => typeof d === "string" && samePath(d, copy.skillsRoot))) return "current";
  return dirs.some((d) => typeof d === "string" && isBridgeSkills(d, copy)) ? "other" : "missing";
}

export const hermes: ClientModule = {
  id: "hermes",
  label: "Hermes Agent",
  inspect(copy) {
    const found = existsSync(hermesDir());
    const cur = found ? readText(file()) : null;
    const notes: string[] = [];
    if (cur) {
      try {
        if (YAML.parse(cur.text)?.mcp_servers?.figma) notes.push("also has the hosted Figma server `figma` (left as is)");
      } catch {
        notes.push("config.yaml does not parse");
      }
    }
    return {
      found,
      where: file(),
      ...serverState(cur ? readEntry(cur.text) : undefined, copy),
      skill: cur ? skillListed(cur.text, copy) : found ? "missing" : "n/a",
      notes,
    };
  },
  plan(copy, profile) {
    const p = profile ?? "core";
    const cur = readText(file());
    const before = cur?.text ?? "";
    const { text: after, notes } = editHermesYaml(before, copy, p);
    if (after === before) return [];
    const old = cur ? readEntry(before) : undefined;
    const edit: Edit = {
      target: file(),
      summary: `${old ? "update" : "add"} mcp_servers.${NAME}, tools.include (${p}), skills.external_dirs`,
      details: [`server: ${copy.node} ${copy.server}`, `skills: ${copy.skillsRoot}`, ...notes],
      backup: cur ? file() : undefined,
      apply() {
        const fresh = readText(file());
        writeText(file(), editHermesYaml(fresh?.text ?? "", copy, p).text, fresh?.crlf ?? false);
      },
    };
    return [edit];
  },
  after() {
    return ["Hermes: start a new session so it loads the server and the figma-mcp skill."];
  },
};
