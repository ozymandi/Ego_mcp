#!/usr/bin/env node
// Entry point of the `gemma-figma-mcp` command.
//   gemma-figma-mcp            -> MCP server over stdio (what MCP clients run)
//   gemma-figma-mcp setup      -> register the bridge in the LLM clients
//   gemma-figma-mcp doctor     -> check the install end to end
//   gemma-figma-mcp stop       -> stop the bridge daemon (before an update)
// Any other argument also starts the server, so client configs that pass
// extra arguments keep working.

const commands: Record<string, () => Promise<{ run(args: string[]): Promise<number> }>> = {
  setup: () => import("./cli/setup.js"),
  doctor: () => import("./cli/doctor.js"),
  stop: () => import("./cli/stop.js"),
};

const name = process.argv[2];
const load = name ? commands[name] : undefined;

if (load) {
  load()
    .then((mod) => mod.run(process.argv.slice(3)))
    .then((code) => {
      // exitCode, not exit(): exiting while fetch sockets close trips a libuv
      // assertion on Windows (exit 127 instead of the real code).
      process.exitCode = code;
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
} else {
  await import("./server.js");
}
