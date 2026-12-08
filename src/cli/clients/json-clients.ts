// LM Studio and Google Antigravity: JSON configs with mcpServers.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ensureStateDir, statePaths } from "../../paths.js";
import type { ClientModule, Edit } from "./types.js";
import {
  home,
  jsonServerEdit,
  readJsonServer,
  serverState,
  skillCopyEdit,
  skillCopyState,
  stdioEntry,
} from "./util.js";

const NAME = "figma-desktop";

// ---- LM Studio ------------------------------------------------------------

const lmDir = () => path.join(home(), ".lmstudio");
const lmFile = () => path.join(lmDir(), "mcp.json");

export const LMSTUDIO_PROMPT = `You control Figma through the figma-desktop MCP tools. Act directly on requests;
do not call bridge_status first. Prefer structured tools (create_frame,
create_text, set_fill, set_auto_layout, create_instance, insert_icon) over
use_figma. In use_figma: colors are 0-1, load fonts before editing text,
return a small object with ids. After building a screen call critique_design
on its root, fix every P finding with the tool it names, run it once more,
then take one screenshot.
`;

export const lmstudio: ClientModule = {
  id: "lmstudio",
  label: "LM Studio",
  inspect(copy) {
    const found = existsSync(lmDir());
    const entry = found ? readJsonServer(lmFile(), NAME) : undefined;
    return { found, where: lmFile(), ...serverState(entry, copy), skill: "n/a", notes: [] };
  },
  plan(copy, profile) {
    const edits: Edit[] = [];
    const e = jsonServerEdit(lmFile(), NAME, stdioEntry(copy, profile ?? "core"));
    if (e) edits.push(e);
    const promptNow = existsSync(statePaths.lmstudioPrompt) ? readFileSync(statePaths.lmstudioPrompt, "utf8") : null;
    if (promptNow !== LMSTUDIO_PROMPT) edits.push({
      target: statePaths.lmstudioPrompt,
      summary: "write the system prompt to paste into LM Studio chat (it has no skills)",
      apply() {
        ensureStateDir();
        writeFileSync(statePaths.lmstudioPrompt, LMSTUDIO_PROMPT);
      },
    });
    return edits;
  },
  after() {
    return [`LM Studio: paste ${statePaths.lmstudioPrompt} into the chat's System Prompt field.`];
  },
};

// ---- Google Antigravity -----------------------------------------------------

const agDir = () => path.join(home(), ".gemini", "config");
const agFile = () => path.join(agDir(), "mcp_config.json");
const agSkill = () => path.join(agDir(), "skills", "figma-mcp");

export const antigravity: ClientModule = {
  id: "antigravity",
  label: "Google Antigravity",
  inspect(copy) {
    const found = existsSync(agDir());
    const entry = found ? readJsonServer(agFile(), NAME) : undefined;
    return {
      found,
      where: agFile(),
      ...serverState(entry, copy),
      skill: found ? skillCopyState(agSkill(), copy) : "n/a",
      notes: [],
    };
  },
  plan(copy, profile) {
    const edits: Edit[] = [];
    const e = jsonServerEdit(agFile(), NAME, stdioEntry(copy, profile ?? "design"));
    if (e) edits.push(e);
    // Antigravity does not list skills that are links (checked 2026-12-08),
    // so it gets a real copy; setup refreshes it after an update.
    const c = skillCopyEdit(agSkill(), copy);
    if (c) edits.push(c);
    return edits;
  },
};
