// The UI check of CI, and of a change before it is done: starts its own environment, opens every
// page of the app at phone and desktop size, stops everything again. Red when a page does not
// open, throws, is empty or is wider than the screen.
//
//   pnpm check:ui [--out dir] [--port 1471] [--relay-port 8091] [--schemes light,dark]
//
// Needs `cargo build -p na-daemon` and Chromium (`pnpm exec playwright-core install chromium`).
// With a web build (`pnpm --filter @neuralagent/web build`) and a relay built with
// `--features test-login` it also signs in on the web remote and walks through it, and checks that two tabs stay signed in.
import "../net/self.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { DEV, ROOT, relayBin } from "./lib.mjs";

const { values: o } = parseArgs({
  options: {
    out: { type: "string", default: join(ROOT, "research-local/shots/check") },
    port: { type: "string", default: "1471" },
    "relay-port": { type: "string", default: "8091" },
    schemes: { type: "string", default: "light,dark" },
  },
});
const out = resolve(o.out);
const home = mkdtempSync("/tmp/na-ui-check-");
const failed = [];
const run = (name, ...args) => {
  console.log(`\n== ${name}`);
  const r = spawnSync(process.execPath, [join(DEV, args[0]), ...args.slice(1)], { cwd: ROOT, stdio: "inherit", env: { ...process.env, NEURALAGENT_HOME: home } });
  if (r.status !== 0) failed.push(name);
  return r.status === 0;
};
const shared = ["--schemes", o.schemes, "--out", out, "--engine", "chromium"];
try {
  if (run("test environment", "env.mjs", "up", "--seed", "--home", home, "--port", o.port)) {
    run("phone", "shot.mjs", "phone", "--devices", "phone,small", ...shared);
    run("every page", "shot.mjs", "pages", "--devices", "phone,desk", ...shared);
  }
} finally {
  run("stop the test environment", "env.mjs", "down", "--home", home);
  rmSync(home, { recursive: true, force: true });
  rmSync(`${home}-ws`, { recursive: true, force: true });
}
if (existsSync(join(ROOT, "apps/web/dist/app/index.html")) && existsSync(relayBin())) {
  run("web remote", "web-remote.mjs", "--relay-port", o["relay-port"], ...shared);
  run("two tabs of one browser", "web-tabs.mjs", "--relay-port", o["relay-port"], "--out", out);
} else if (process.env.CI) failed.push("web remote (no web build or relay)");
else console.log("\n== web remote: left out (no web build or relay)");
console.log(failed.length ? `\nUI check failed: ${failed.join(", ")}` : "\nUI check passed");
process.exit(failed.length ? 1 : 0);
