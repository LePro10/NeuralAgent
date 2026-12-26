// What a phone needs to have something to talk to: a relay with the test sign-in, a test daemon that is signed in to
// it, and the stage of eyes/stage.mjs (long chats, one that asks, one working, one failed, a terminal). All under /tmp.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { cleanEnv, connect, daemonBin, DEV, httpUp, relayBin, ROOT, sleep, startDetached, stopPid, testHome, waitForFile } from "../lib.mjs";

export const HOME = testHome(process.env.NEURALAGENT_HOME ?? "/tmp/na-phone");
const FILE = join(HOME, "phone-env.json");
const DIST = `${HOME}-dist`;
const EMAIL = "owner@example.com";

/** The web remote alone (no website), in seconds. */
export async function buildRemote(dir = DIST) {
  const web = join(ROOT, "apps/web");
  const vite = await import(pathToFileURL(createRequire(join(web, "package.json")).resolve("vite")).href);
  const at = process.cwd();
  process.chdir(web);
  const real = (await vite.loadConfigFromFile({ command: "build", mode: "production" }, join(web, "vite.config.ts"))).config;
  await vite.build({ ...real, configFile: false, root: web, logLevel: "error", build: { ...real.build, reportCompressedSize: false, outDir: dir, emptyOutDir: true, rollupOptions: { ...real.build.rollupOptions, input: { app: "app/index.html" } } } });
  process.chdir(at);
  // (The relay serves a folder only if it has a front page.)
  writeFileSync(join(dir, "index.html"), "");
}

/** Starts what is not running yet. */
export async function up(port) {
  const relay = `http://127.0.0.1:${port}`;
  // One that was stopped half way up has a computer signed in twice or none: it starts anew.
  if (existsSync(FILE) && !JSON.parse(readFileSync(FILE, "utf8")).ready) await down();
  const env = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
  const web = existsSync(join(DIST, "app/index.html")) ? DIST : join(ROOT, "apps/web/dist");
  if (!existsSync(join(web, "app/index.html"))) throw new Error("no build of the web remote: run with --build");
  mkdirSync(join(`${HOME}-cli`, "user"), { recursive: true });
  mkdirSync(HOME, { recursive: true });
  const save = () => writeFileSync(FILE, JSON.stringify(env));
  const startRelay = async () => {
    env.relay = startDetached(relayBin(), [], {
      env: { RUST_LOG: "info", NA_RELAY_BIND: `127.0.0.1:${port}`, PUBLIC_URL: relay, NA_RELAY_DB: join(HOME, "relay.db"), NA_RELAY_TEST_LOGIN: "1", ADMIN_EMAILS: EMAIL, NA_RELAY_WEB: web },
      log: join(HOME, "relay.log"),
    });
    save();
    for (let i = 0; i < 100 && !(await httpUp(`${relay}/api/config`)); i++) await sleep(100);
  };
  const startDaemon = async () => {
    rmSync(join(HOME, "daemon.json"), { force: true });
    env.daemon = startDetached(daemonBin(), ["serve"], {
      env: { XDG_RUNTIME_DIR: HOME, NEURALAGENT_HOME: HOME, RUST_LOG: "info", CLAUDE_CONFIG_DIR: `${HOME}-cli/claude`, HOME: `${HOME}-cli/user`, NEURALAGENT_TELEMETRY: "0", NEURALAGENT_RELAY: relay },
      log: join(HOME, "daemon.log"),
    });
    save();
    await waitForFile(join(HOME, "daemon.json"), 30_000);
    await sleep(300);
  };
  const running = (pid) => {
    try {
      return !!pid && (process.kill(pid, 0), true);
    } catch {
      return false;
    }
  };
  if (!running(env.relay)) await startRelay();
  if (!running(env.daemon)) await startDaemon();
  const first = !existsSync(join(HOME, "stage.json"));
  if (first) {
    const c = await connect(HOME, { name: "phone-env" });
    const { url } = await c.req("remote_sign_in", { provider: "test" });
    const r = await fetch(`${url}&email=${EMAIL}&name=Owner`);
    if (!r.ok) throw new Error(`the test sign-in failed (${r.status}): build the relay with --features test-login`);
    c.close();
    execFileSync(process.execPath, [join(DEV, "eyes/stage.mjs")], { env: cleanEnv({ NEURALAGENT_HOME: HOME, NA_DAEMON_BIN: daemonBin() }), stdio: "inherit" });
  }
  process.env.NEURALAGENT_HOME = HOME;
  const kit = await import("../ask/kit.mjs");
  const stage = JSON.parse(readFileSync(join(HOME, "stage.json"), "utf8"));
  let c = await connect(HOME, { name: "phone-check", subscribe: true });
  const req = (m, p) => c.req(m, p);
  /** The one that waits asks to run these from now on (nothing: it asks nothing). */
  let from = 0;
  const asks = async (...cards) => {
    from = Date.now();
    kit.ctl(stage.S.ask, { op: "reset" });
    if (cards.length) kit.ctl(stage.S.ask, { op: "cards", cards: cards.map((c) => kit.bash(c)) });
    await sleep(300);
  };
  const sql = (q) => execFileSync("sqlite3", ["-cmd", ".timeout 3000", join(HOME, "relay.db"), q], { encoding: "utf8" }).trim();
  const again = async () => {
    c.close();
    await stopPid(env.daemon, "neuralagentd");
    await startDaemon();
    c = await connect(HOME, { name: "phone-check", subscribe: true });
  };
  env.ready = true;
  save();
  return {
    relay,
    email: EMAIL,
    /** The relay's own books: `sql("update users set …")`. */
    sql,
    forget: () => sql("delete from devices where kind='client'"),
    kit,
    S: stage.S,
    W: stage.W,
    req,
    /** The computer's state as it is now. */
    state: async () => {
      const now = await connect(HOME, { name: "phone-look", subscribe: true });
      const s = now.state();
      now.close();
      return s;
    },
    asks,
    /** What it was told since. */
    answers: () => kit.answers(stage.S.ask, from),
    /** As the stage was built. */
    reset: async () => {
      if (!running(env.relay)) await startRelay();
      if (!running(env.daemon)) await again();
    },
    relayDown: () => stopPid(env.relay, "relay"),
    relayUp: startRelay,
    /** The daemon stands still while `f` runs: a computer that does not answer. */
    frozen: async (f) => {
      process.kill(env.daemon, "SIGSTOP");
      try {
        return await f();
      } finally {
        process.kill(env.daemon, "SIGCONT");
      }
    },
    close: () => c.close(),
  };
}

export async function down() {
  if (!existsSync(FILE)) return;
  const env = JSON.parse(readFileSync(FILE, "utf8"));
  await stopPid(env.daemon, "neuralagentd");
  await stopPid(env.relay, "relay");
  for (const d of [HOME, `${HOME}-cli`]) rmSync(d, { recursive: true, force: true });
}
