// The copy that setup registers and doctor compares against: the package or
// clone this command runs from.
import { serverEntry, skillDir, skillsRoot } from "./common.js";
import type { Copy } from "./clients/types.js";

export function currentCopy(): Copy {
  return { node: process.execPath, server: serverEntry, skillsRoot, skillDir };
}
