import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PluginBridge } from "./bridge.js";
import { J } from "./canvas-helpers.js";
import { ok, fail } from "./result.js";

// Version checkpoints. Every exec already ends its own undo step in the
// plugin (one tool call = one Ctrl+Z); save_version adds a named point to the
// file's version history before large edits.

export function registerSafetyTools(server: McpServer, bridge: PluginBridge): void {
  server.registerTool(
    "save_version",
    {
      title: "Save a version checkpoint",
      description:
        "Write a named version to the file's version history before a large edit (rebuilding or deleting more than one top-level frame). The designer can restore it from File > Show version history.",
      inputSchema: {
        title: z.string().trim().min(1).max(200).describe('Short name, e.g. "Before header rebuild".'),
        description: z.string().max(2000).optional(),
      },
    },
    async ({ title, description }) => {
      try {
        return ok(
          await bridge.send("exec", {
            code: `
              const v = await figma.saveVersionHistoryAsync(${J(title)}${description ? `, ${J(description)}` : ""});
              return { version_id: v.id, title: ${J(title)}, file: figma.root.name };
            `,
          }),
        );
      } catch (err) {
        return fail(err);
      }
    },
  );
}
