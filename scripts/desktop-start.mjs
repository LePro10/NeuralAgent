// Does the Linux desktop app start and show its window? Runs in CI on a virtual screen:
//   xvfb-run -a dbus-run-session -- node scripts/desktop-start.mjs [path to the app]
// The app has to be built with its own pages: `cargo build -p neuralagent-desktop --features
// tauri/custom-protocol`. It gets a home and a service of its own, never the ones of the user.
import "./net/self.mjs";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(process.env.CARGO_TARGET_DIR ?? join(ROOT, "target"), "debug");
const app = resolve(process.argv[2] ?? join(target, "neuralagent"));
const tmp = mkdtempSync(join(tmpdir(), "na-start-"));
const home = join(tmp, "home");
mkdirSync(home);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const env = {
  ...process.env,
  HOME: home,
  XDG_DATA_HOME: join(home, ".local/share"),
  XDG_CONFIG_HOME: join(home, ".config"),
  XDG_CACHE_HOME: join(home, ".cache"),
  NEURALAGENT_HOME: join(tmp, "data"),
  NEURALAGENT_DAEMON_BIN: process.env.NEURALAGENT_DAEMON_BIN ?? join(target, "neuralagentd"),
  NEURALAGENT_TELEMETRY: "0",
  // Nobody to talk to: no update check, no relay.
  NEURALAGENT_UPDATE_URL: "http://127.0.0.1:9",
  NEURALAGENT_RELAY: "http://127.0.0.1:9",
  LIBGL_ALWAYS_SOFTWARE: "1",
};
let out = "";
let ended = null;
const p = spawn(app, { env, stdio: ["ignore", "pipe", "pipe"], detached: true });
for (const s of [p.stdout, p.stderr]) s.on("data", (d) => (out += d));
p.on("error", (e) => (ended = e.message));
p.on("exit", (code, signal) => (ended ??= `exit ${code ?? signal}`));

const windows = () => {
  try {
    return execFileSync("xdotool", ["search", "--onlyvisible", "--name", "^NeuralAgent$"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return ""; // none
  }
};
const info = join(env.NEURALAGENT_HOME, "daemon.json");
let problem = "no window after 60 s";
for (let i = 0; i < 120 && !ended; i++) {
  await sleep(500);
  if (!windows()) continue;
  problem = "a window, but no running service";
  if (existsSync(info)) {
    problem = "";
    break;
  }
}
// It has to stay, too: a crash of the first page or the first timer comes a little later.
for (let i = 0; i < 16 && !ended && !problem; i++) await sleep(500);
if (ended) problem = `the app ended: ${ended}`;
else if (!problem && !windows()) problem = "the window is gone again";

const alive = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const end = async (pid, target = pid) => {
  for (const signal of ["SIGTERM", "SIGKILL"]) {
    if (alive(pid)) process.kill(target, signal);
    for (let i = 0; i < 40 && alive(pid); i++) await sleep(250);
  }
};
// The app first, then the host that keeps the service running, then the service: each would start
// the next one again.
if (p.pid) await end(p.pid, -p.pid);
for (const f of [join(env.NEURALAGENT_HOME, "host.json"), info]) if (existsSync(f)) await end(JSON.parse(readFileSync(f, "utf8")).pid);
rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
if (problem) {
  console.error(`desktop app: ${problem}\n${out.split("\n").slice(-30).join("\n")}`);
  process.exit(1);
}
console.log("desktop app: starts, shows its window, runs its service");
process.exit(0);
