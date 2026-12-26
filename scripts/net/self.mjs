// `import "./net/self.mjs"` as a script's first import: the script runs under the network guard, however
// it was started (see guard.mjs, also for the switch).
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (!process.env.NA_NET_LOG && process.env.NA_NET !== "open") {
  const guard = fileURLToPath(new URL("guard.mjs", import.meta.url));
  const r = spawnSync(process.execPath, [guard, process.execPath, ...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}
