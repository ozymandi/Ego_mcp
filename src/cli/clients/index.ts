// Clients that setup registers and doctor checks, in setup order
// (Hermes first: the designer's priority client).
import { claude } from "./claude.js";
import { codex } from "./codex.js";
import { hermes } from "./hermes.js";
import { antigravity, lmstudio } from "./json-clients.js";
import type { ClientModule } from "./types.js";

export const clients: ClientModule[] = [hermes, claude, codex, lmstudio, antigravity];
