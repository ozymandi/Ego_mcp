// gemma-figma-mcp stop — stops the bridge daemon, e.g. before an update.
// Kills only a process it can identify as the daemon: the pid the daemon
// wrote to its pid file, or a node process running .../dist/daemon.js that
// listens on the bridge port (daemons started by older builds).
import { rmSync } from "node:fs";
import { statePaths } from "../paths.js";
import {
  bridgePort,
  commandLine,
  isAlive,
  listenerPid,
  looksLikeDaemon,
  portOpen,
  readPidFile,
  sleep,
} from "./common.js";

export async function run(_args: string[]): Promise<number> {
  const fromFile = readPidFile();
  const port = fromFile?.port ?? bridgePort();

  let pid: number | null = null;
  let how = "";
  if (fromFile && isAlive(fromFile.pid)) {
    pid = fromFile.pid;
    how = `pid file ${statePaths.daemonPid}`;
  } else {
    const listener = listenerPid(port);
    if (listener !== null) {
      const cmd = commandLine(listener);
      if (!looksLikeDaemon(cmd)) {
        console.log(
          `Port ${port} is held by process ${listener}, which is not a bridge daemon:\n  ${cmd ?? "(command line not readable)"}\nNot stopping it.`,
        );
        return 1;
      }
      pid = listener;
      how = `port ${port} (${cmd})`;
    }
  }

  if (pid === null) {
    rmSync(statePaths.daemonPid, { force: true });
    console.log(`No bridge daemon is running (port ${port} is ${(await portOpen(port)) ? "open" : "closed"}).`);
    return 0;
  }

  try {
    process.kill(pid);
  } catch (err) {
    console.log(`Could not stop process ${pid}: ${(err as Error).message}`);
    return 1;
  }
  for (let i = 0; i < 25 && (await portOpen(port)); i++) await sleep(200);
  rmSync(statePaths.daemonPid, { force: true });
  if (await portOpen(port)) {
    console.log(`Stopped process ${pid} (found by ${how}), but port ${port} is still open.`);
    return 1;
  }
  console.log(`Stopped the bridge daemon (pid ${pid}, found by ${how}); port ${port} is closed.`);
  console.log("MCP clients start it again when their Figma server starts, or on bridge_status.");
  return 0;
}
