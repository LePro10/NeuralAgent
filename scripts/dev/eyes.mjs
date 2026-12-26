#!/usr/bin/env node
// Eyes and hands for agents in the REAL app window on macOS (apps/desktop/src-tauri/src/eyes,
// debug builds only). See scripts/dev/README.md, "The real window".
//
//   node scripts/dev/eyes.mjs build                 bundle + service of this checkout
//   node scripts/dev/eyes.mjs up [--name a]         a test instance with a filled stage
//   node scripts/dev/eyes.mjs shot out.png          … and film, click, key, eval, audit, firsts
//   node scripts/dev/eyes.mjs down [--all]
//
// As a module: `const e = await attach("a"); await e.click("Settings"); await e.shot("x.png")`.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { DEV, ROOT, cleanEnv, connect, daemonInfo, montage, pidCommand, sleep, startDetached, stopPid, testHome, waitForFile } from "./lib.mjs";
import { compare, measure } from "./eyes/metrics.mjs";

const ID = "dev.neuralhub.neuralagent.eyes";
const BUILT = join(ROOT, "target/debug/bundle/macos/NeuralAgent Eyes.app");
/** Instances run from a copy (an APFS clone), so a rebuild does not pull the app from under them. */
const APP_DIR = `/tmp/na-eyes-app-${ROOT.split("/").at(-1)}`;
const DIST = join(ROOT, "target/na-eyes/dist");
export const homeOf = (name = "a") => testHome(`/tmp/na-eyes-${name}`);
const VERSION = JSON.parse(readFileSync(join(ROOT, "apps/desktop/src-tauri/tauri.conf.json"), "utf8")).version ?? /^version = "([^"]+)"/m.exec(readFileSync(join(ROOT, "Cargo.toml"), "utf8"))[1];
const PAGE = readFileSync(join(DEV, "eyes/page.js"), "utf8");

// ── build ──
/** Only the front end, into the folder `up --fast` loads from (seconds, no Rust). */
export function ui(out = DIST) {
  execFileSync("pnpm", ["exec", "vite", "build", "--outDir", resolve(out), "--emptyOutDir", "--logLevel", "warn"], { cwd: join(ROOT, "apps/desktop"), env: cleanEnv(), stdio: "inherit" });
}

export function build({ app = true } = {}) {
  const env = { ...cleanEnv(), CARGO_PROFILE_DEV_DEBUG: "0" };
  const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, env, stdio: "inherit" });
  run("cargo", ["build", "-p", "na-daemon", "--bin", "neuralagentd"], ROOT);
  if (!app) return;
  const conf = { identifier: ID, productName: "NeuralAgent Eyes", build: { beforeBuildCommand: `pnpm exec vite build --outDir ${DIST} --emptyOutDir`, frontendDist: DIST } };
  run("pnpm", ["tauri", "build", "--debug", "--bundles", "app", "--config", JSON.stringify(conf)], join(ROOT, "apps/desktop"));
}

function snapshot() {
  if (!existsSync(BUILT)) throw new Error(`no bundle: run \`node scripts/dev/eyes.mjs build\``);
  const exe = join(APP_DIR, "NeuralAgent Eyes.app/Contents/MacOS/neuralagent");
  const daemon = join(APP_DIR, "neuralagentd");
  const stamp = (f) => (existsSync(f) ? execFileSync("stat", ["-f", "%m %z", f], { encoding: "utf8" }) : "");
  const built = join(BUILT, "Contents/MacOS/neuralagent");
  if (stamp(built) !== stamp(exe) || stamp(join(ROOT, "target/debug/neuralagentd")) !== stamp(daemon)) {
    mkdirSync(APP_DIR, { recursive: true });
    rmSync(join(APP_DIR, "NeuralAgent Eyes.app"), { recursive: true, force: true });
    execFileSync("cp", ["-c", "-R", "-p", BUILT, APP_DIR]);
    rmSync(daemon, { force: true });
    execFileSync("cp", ["-c", "-p", join(ROOT, "target/debug/neuralagentd"), daemon]);
  }
  return { exe, daemon };
}

// ── the socket ──
function open(home) {
  return new Promise((ok, no) => {
    const s = createConnection(join(home, "eyes.sock"));
    s.once("error", no);
    s.once("connect", () => {
      let buf = "";
      const waiting = [];
      s.setEncoding("utf8");
      s.on("data", (d) => {
        buf += d;
        for (let i; (i = buf.indexOf("\n")) >= 0; buf = buf.slice(i + 1)) waiting.shift()?.ok(JSON.parse(buf.slice(0, i)));
      });
      s.on("close", () => waiting.splice(0).forEach((w) => w.no(new Error("the app went away"))));
      s.removeAllListeners("error");
      s.on("error", () => {});
      const send = (cmd) =>
        new Promise((ok, no) => {
          if (!s.writable) return no(new Error("the app went away"));
          waiting.push({ ok, no });
          s.write(`${JSON.stringify(cmd)}\n`);
        });
      ok({ send, close: () => s.end() });
    });
  });
}

/** `click:Settings`, `key:cmd+k`, `type:hello`, `scroll:css=.x:400`, `resize:900x600`, `theme:light`. */
export function parseAction(spec) {
  const at = /@(\d+)$/.exec(spec);
  const body = at ? spec.slice(0, at.index) : spec;
  const i = body.indexOf(":");
  if (i < 0) throw new Error(`not an action: ${spec} (kind:target)`);
  return { kind: body.slice(0, i), arg: body.slice(i + 1), at: at ? Number(at[1]) : null };
}
export function parseKey(spec) {
  const parts = spec.length > 1 ? spec.split("+") : [spec];
  const key = parts.pop() || "+";
  return { key, mods: parts };
}

export async function attach(name = "a") {
  const home = homeOf(name);
  let sock = await open(home).catch(() => {
    throw new Error(`instance "${name}" is not up: node scripts/dev/eyes.mjs up --name ${name}`);
  });
  const cmd = async (c) => {
    const a = await sock.send(c);
    if (!a.ok) throw new Error(`${c.cmd}: ${a.err}`);
    return a.r;
  };
  const page = (fn, arg = {}) => cmd({ cmd: "eval", js: `return await (async () => {\n${PAGE}\nreturn await ${fn}(${JSON.stringify(arg)});\n})();`, timeout: 30000 });
  const js = (code, timeout) => cmd({ cmd: "eval", js: code, timeout });

  /** A target (name, `css=…`, `xy=x,y`) as a point. */
  async function point(target, { wait = 4000, nth = 0 } = {}) {
    const xy = /^xy=([\d.]+),([\d.]+)$/.exec(target);
    if (xy) return { x: Number(xy[1]), y: Number(xy[2]), what: target };
    let was = null;
    for (const end = Date.now() + wait; ; await sleep(was ? 16 : 100)) {
      const r = await page("find", { target, nth });
      // Nobody hits what has not come to rest: a menu's row in its first frame is somewhere else in the next one.
      if (!r.missing && ((was && Math.hypot(r.x - was.x, r.y - was.y) < 2) || Date.now() > end)) return r;
      was = r.missing ? null : r;
      if (was) continue;
      if (Date.now() > end) throw new Error(`nothing called "${target}" on the screen. There is: ${r.names.join(" | ")}`);
    }
  }

  /** The socket command of an action, its target looked up now. */
  async function command({ kind, arg }) {
    if (kind === "click" || kind === "dbl" || kind === "right" || kind === "hover") {
      const p = await point(arg);
      return { cmd: "mouse", type: kind === "hover" ? "move" : "click", x: p.x, y: p.y, count: kind === "dbl" ? 2 : 1, button: kind === "right" ? "right" : "left" };
    }
    if (kind === "key") return { cmd: "key", ...parseKey(arg) };
    if (kind === "type") return { cmd: "text", text: arg };
    if (kind === "eval") return { cmd: "eval", js: arg };
    if (kind === "theme") return { cmd: "theme", theme: arg };
    if (kind === "window") return { cmd: "window", what: arg };
    if (kind === "resize") {
      const [w, h, steps] = arg.split(/[x:]/).map(Number);
      return { cmd: "resize", w, h, steps: steps || 1 };
    }
    if (kind === "scroll") {
      const i = arg.lastIndexOf(":");
      const p = await point(arg.slice(0, i));
      return { cmd: "scroll", x: p.x, y: p.y, dy: Number(arg.slice(i + 1)), momentum: true };
    }
    if (kind === "drag") {
      const [from, to] = arg.split(">");
      const a = await point(from);
      const b = await point(to);
      return { cmd: "mouse", type: "drag", x: a.x, y: a.y, to: [b.x, b.y] };
    }
    if (kind === "wait") return { cmd: "eval", js: `new Promise((r) => setTimeout(r, ${Number(arg)}))` };
    throw new Error(`unknown action "${kind}"`);
  }

  const self = {
    name,
    home,
    cmd,
    js,
    page,
    point,
    do: async (spec) => cmd(await command(typeof spec === "string" ? parseAction(spec) : spec)),
    click: async (target, o = {}) => {
      const p = await point(target, o);
      await cmd({ cmd: "mouse", type: "click", x: p.x, y: p.y, count: o.count ?? 1, button: o.button ?? "left" });
      return p;
    },
    hover: async (target) => {
      const p = await point(target);
      await cmd({ cmd: "mouse", type: "move", x: p.x, y: p.y });
      return p;
    },
    key: (spec) => cmd({ cmd: "key", ...parseKey(spec) }),
    type: (text) => cmd({ cmd: "text", text }),
    scroll: async (target, dy, o = {}) => {
      const p = await point(target);
      return cmd({ cmd: "scroll", x: p.x, y: p.y, dy, momentum: true, ...o });
    },
    resize: (w, h, steps = 1) => cmd({ cmd: "resize", w, h, steps }),
    appearance: (theme) => cmd({ cmd: "theme", theme }),
    async wallpaper(id) {
      await js(`${id && id !== "none" ? `localStorage.setItem("neuralagent.wallpaper", ${JSON.stringify(id)})` : 'localStorage.removeItem("neuralagent.wallpaper")'}; return true;`);
      await self.reload();
    },
    async reload() {
      // (On a busy computer the old page is still there for a while: it must not count as the new one.)
      await js("window.__old = true; return true;");
      await cmd({ cmd: "reload" });
      await self.ready();
    },
    info: () => cmd({ cmd: "info" }),
    errors: () => js("window.__eyes?.errors ?? []"),
    shot: (path, crop) => cmd({ cmd: "shot", path: resolve(path), crop }),
    /** The page has something to show and its DOM has been still for a moment. */
    async ready(ms = 20000) {
      const end = Date.now() + ms;
      let last = "";
      for (let same = 0; same < 3; await sleep(150)) {
        if (Date.now() > end) throw new Error("the page did not settle");
        // The shell is there (not the launch screen) and its DOM rests.
        const now = await js('!window.__old && document.readyState === "complete" && document.visibilityState === "visible" && !!document.querySelector(".fg-shell") && (document.getElementById("root") ?? document.body).innerText.trim().length > 0 ? `${document.querySelectorAll("*").length}` : ""').catch(() => "");
        same = now && now === last ? same + 1 : 0;
        last = now;
      }
    },
    /**
     * Films for `ms` while `actions` happen (strings like `click:Agents@150`). Writes the frames,
     * frames.json and report.json into `dir` and returns the numbers.
     */
    async film(dir, { ms = 1200, actions = [], crop, png = true, every } = {}) {
      dir = resolve(dir);
      rmSync(dir, { recursive: true, force: true });
      const list = [];
      for (const spec of actions) {
        const a = parseAction(spec);
        list.push({ ...(await command(a)), at: a.at ?? 120 });
      }
      await page("watch");
      await js("window.__eyes.rec()");
      await cmd({ cmd: "film", dir, ms, crop, png, every, actions: list });
      const raf = await js("window.__eyes.stop()");
      const boxes = await page("unwatch");
      return report(dir, raf, boxes, Math.min(...list.map((a) => a.at), ms));
    },
    async audit(o) {
      return page("audit", o);
    },
    close: () => sock.close(),
    async reopen() {
      sock.close();
      sock = await open(home);
    },
  };
  return self;
}

function report(dir, raf, boxes, at) {
  const meta = JSON.parse(readFileSync(join(dir, "frames.json"), "utf8"));
  const failed = meta.actions.filter((a) => a.error);
  if (failed.length) throw new Error(`an action failed in the film: ${failed.map((a) => a.error).join("; ")}`);
  const r = { ...measure(meta, readFileSync(join(dir, "thumbs.bin")), raf, boxes, Number.isFinite(at) ? at : 0), at };
  writeFileSync(join(dir, "report.json"), JSON.stringify(r, null, 1));
  return r;
}

/** The frames of a film that show something new, as one labelled sheet. */
export async function sheet(dir, out, { max = 24, tile = 480 } = {}) {
  const meta = JSON.parse(readFileSync(join(dir, "frames.json"), "utf8"));
  const thumbs = readFileSync(join(dir, "thumbs.bin"));
  const size = meta.tw * meta.th;
  let pick = meta.frames.map((f) => f.i).filter((i) => i === 0 || !thumbs.subarray(i * size, (i + 1) * size).equals(thumbs.subarray((i - 1) * size, i * size)));
  if (pick.length > max) pick = Array.from({ length: max }, (_, k) => pick[Math.round((k * (pick.length - 1)) / (max - 1))]);
  const files = pick.map((i) => {
    const to = join(dir, `${String(i).padStart(4, "0")} ${Math.round(meta.frames[i].t)}ms.png`);
    writeFileSync(to, readFileSync(join(dir, `${String(i).padStart(4, "0")}.png`)));
    return to;
  });
  await montage(out, files, tile);
  files.forEach((f) => rmSync(f));
  return out;
}

// ── up, down ──
function pidOf(home, file) {
  try {
    return JSON.parse(readFileSync(join(home, file), "utf8")).pid;
  } catch {
    return 0;
  }
}
const appRuns = (home) => {
  const pid = pidOf(home, "testapp.json");
  return pid && (pidCommand(pid) ?? "").includes("NeuralAgent Eyes.app") ? pid : 0;
};
const stateOf = (home) => (existsSync(join(home, "eyes-env.json")) ? JSON.parse(readFileSync(join(home, "eyes-env.json"), "utf8")) : {});
const saveState = (home, s) => writeFileSync(join(home, "eyes-env.json"), JSON.stringify(s, null, 2));

async function daemonUp(home, bin) {
  const s = stateOf(home);
  if (s.daemon && (pidCommand(s.daemon) ?? "").includes("neuralagentd")) return;
  rmSync(join(home, "daemon.json"), { force: true });
  mkdirSync(`${home}-cli/user`, { recursive: true });
  writeFileSync(`${home}-cli/user/.zshrc`, "PS1='%1~ %# '\n");
  // Discord's socket is looked for in XDG_RUNTIME_DIR first: a dead one there keeps a test off the owner's profile.
  writeFileSync(join(home, "discord-ipc-0"), "");
  const env = { XDG_RUNTIME_DIR: home, NEURALAGENT_HOME: home, RUST_LOG: "info", CLAUDE_CONFIG_DIR: `${home}-cli/claude`, HOME: `${home}-cli/user`, NEURALAGENT_TELEMETRY: "0", NEURALAGENT_RELAY: "http://127.0.0.1:9" };
  const pid = startDetached(bin, ["serve"], { env, log: join(home, "daemon.log") });
  saveState(home, { ...stateOf(home), daemon: pid });
  await waitForFile(join(home, "daemon.json"));
}

/** Starts the window only (the service must run). `boot`: a film of the start itself. */
export async function startApp(name, { boot } = {}) {
  const home = homeOf(name);
  if (appRuns(home)) return;
  const s = stateOf(home);
  const { exe, daemon } = snapshot();
  for (const f of ["testapp.json", "eyes.sock"]) rmSync(join(home, f), { force: true });
  const env = {
    HOME: process.env.HOME,
    USER: process.env.USER,
    SHELL: "/bin/zsh",
    PATH: process.env.PATH,
    LANG: "en_US.UTF-8",
    TMPDIR: process.env.TMPDIR ?? "/tmp",
    NEURALAGENT_HOME: home,
    NEURALAGENT_EYES: "1",
    NEURALAGENT_EYES_SIZE: s.size ?? "1440x900",
    NEURALAGENT_NO_HOST: "1",
    NEURALAGENT_DAEMON_BIN: daemon,
    NEURALAGENT_TELEMETRY: "0",
    NEURALAGENT_RELAY: "http://127.0.0.1:9",
    NEURALAGENT_UPDATE_URL: "http://127.0.0.1:9",
    ...(s.glass ? { NEURALAGENT_GLASS: s.glass } : {}),
    ...(s.front ? { NEURALAGENT_EYES_FRONT: "1" } : {}),
    ...(s.dist ? { NEURALAGENT_EYES_DIST: s.dist } : {}),
    ...(boot ? { NEURALAGENT_EYES_BOOT: JSON.stringify(boot) } : {}),
  };
  const log = join(home, "app.log");
  const { openSync } = await import("node:fs");
  const fd = openSync(log, "a");
  const child = spawn(exe, [], { env, detached: true, stdio: ["ignore", fd, fd] });
  child.unref();
  for (let i = 0; i < 600 && !existsSync(join(home, "eyes.sock")); i++) await sleep(50);
  if (!existsSync(join(home, "eyes.sock"))) throw new Error(`the app did not open its socket; see ${log} and ${home}/logs/app.log`);
}

export async function stopApp(name) {
  const home = homeOf(name);
  const pid = appRuns(home);
  if (!pid) return;
  try {
    const e = await attach(name);
    await e.cmd({ cmd: "quit" });
    e.close();
  } catch {
    /* it may be gone already */
  }
  for (let i = 0; i < 50 && pidCommand(pid); i++) await sleep(100);
  if (pidCommand(pid)) await stopPid(pid, "NeuralAgent Eyes.app");
}

/** A device that has been used: no welcome tour over the screen, no first notice in the sidebar. */
export async function notNew(e) {
  await e.js(`localStorage.setItem("neuralagent.seen", JSON.stringify({ version: ${JSON.stringify(VERSION)}, tours: ["welcome"], owed: [] })); localStorage.setItem("na-usage-notice", "1"); return true;`);
  await e.reload();
}

export async function up(name = "a", { stage = "full", dist, size, theme = "dark", wallpaper, front = false, glass, tour = false } = {}) {
  const home = homeOf(name);
  const fresh = !existsSync(join(home, "eyes-env.json"));
  mkdirSync(join(home, "logs"), { recursive: true });
  if (fresh) {
    writeFileSync(join(home, "store.id"), `${name}-${Date.now()}-${Math.random()}`);
    writeFileSync(join(home, "voice.json"), '{"dictation":false,"wake_word":false,"duck":false}\n');
  }
  saveState(home, { ...stateOf(home), dist: dist ? resolve(dist) : null, size: size ?? "1440x900", front, ...(glass === undefined ? {} : { glass: glass ? "1" : "0" }) });
  const { daemon } = snapshot();
  await daemonUp(home, daemon);
  if (stage === "full" && !existsSync(join(home, "stage.json"))) {
    execFileSync(process.execPath, [join(DEV, "eyes/stage.mjs")], { env: cleanEnv({ NEURALAGENT_HOME: home, NA_DAEMON_BIN: daemon }), stdio: "inherit" });
  } else if (stage !== "full") {
    const c = await connect(home, { subscribe: true });
    await c.req("settings_set", { settings: { ...c.state().settings, discord_presence: "off" } });
    c.close();
  }
  await startApp(name);
  const e = await attach(name);
  await e.ready();
  // A filled stage is a device that has been used: no welcome tour over the screen.
  if (stage === "full" && fresh && !tour) await notNew(e);
  if (theme) await e.appearance(theme);
  if (wallpaper !== undefined) await e.wallpaper(wallpaper);
  return e;
}

export async function down(name, { purge = false } = {}) {
  const home = homeOf(name);
  await stopApp(name);
  const s = stateOf(home);
  if (s.daemon) await stopPid(s.daemon, "neuralagentd");
  if (purge) {
    rmSync(home, { recursive: true, force: true });
    rmSync(`${home}-cli`, { recursive: true, force: true });
  }
}

/** A fresh start of the window (the service and its agents stay), ready to be used. */
export async function restart(name, { forget = false, boot } = {}) {
  await stopApp(name);
  // A new web storage: as on the very first start (theme, wallpaper, remembered screens).
  if (forget) writeFileSync(join(homeOf(name), "store.id"), `${name}-${Date.now()}`);
  if (boot) rmSync(boot.dir, { recursive: true, force: true });
  await startApp(name, { boot });
  if (boot) for (let i = 0; i < 300 && !existsSync(join(boot.dir, "frames.json")); i++) await sleep(100);
  const e = await attach(name);
  await e.ready();
  return e;
}

/**
 * The same action cold (first time after a fresh start) and warm (third time), filmed. `pre`: how
 * to get there, `back`: how to undo it between the times.
 */
export async function firsts(name, action, { dir, pre = [], back = [], ms = 1500, forget = false, theme = "dark", wallpaper } = {}) {
  dir = resolve(dir);
  let e = await restart(name, { forget });
  if (theme) await e.appearance(theme);
  if (wallpaper !== undefined) await e.wallpaper(wallpaper);
  const settle = () => sleep(700);
  const go = async (list) => {
    for (const a of list) {
      await e.do(a);
      await settle();
    }
  };
  await go(pre);
  await sleep(800);
  const cold = await e.film(join(dir, "cold"), { ms, actions: [`${action}@120`] });
  for (let i = 0; i < 2; i++) {
    await settle();
    await go(back);
    if (i === 1) break;
    await e.do(action);
    await settle();
    await go(back);
  }
  const warm = await e.film(join(dir, "warm"), { ms, actions: [`${action}@120`] });
  await sheet(join(dir, "cold"), join(dir, "cold.png"));
  await sheet(join(dir, "warm"), join(dir, "warm.png"));
  const differs = compare(cold, warm);
  writeFileSync(join(dir, "firsts.json"), JSON.stringify({ action, pre, back, differs, cold, warm }, null, 1));
  e.close();
  return { differs, cold, warm, dir };
}

// ── the command line ──
const brief = (r) => ({ ...r, flashes: r.flashes.length > 6 ? [...r.flashes.slice(0, 6), `… ${r.flashes.length - 6} more`] : r.flashes, jumps: r.jumps.slice(0, 6) });
async function main() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: "string", default: "a" },
      stage: { type: "string", default: "full" },
      fast: { type: "boolean", default: false },
      dist: { type: "string" },
      size: { type: "string" },
      theme: { type: "string", default: "dark" },
      wallpaper: { type: "string" },
      front: { type: "boolean", default: false },
      glass: { type: "string" },
      tour: { type: "boolean", default: false },
      all: { type: "boolean", default: false },
      purge: { type: "boolean", default: false },
      crop: { type: "string" },
      ms: { type: "string" },
      do: { type: "string", multiple: true, default: [] },
      pre: { type: "string", multiple: true, default: [] },
      back: { type: "string", multiple: true, default: [] },
      out: { type: "string" },
      forget: { type: "boolean", default: false },
      sheet: { type: "boolean", default: false },
      double: { type: "boolean", default: false },
      right: { type: "boolean", default: false },
    },
  });
  const [cmd, ...a] = positionals;
  const crop = o.crop?.split(",").map(Number);
  const print = (v) => console.log(typeof v === "string" ? v : JSON.stringify(v, null, 1));
  if (cmd === "build") return build();
  if (cmd === "ui") return ui(a[0]);
  if (cmd === "up") {
    const e = await up(o.name, { stage: o.stage, dist: o.dist ?? (o.fast ? DIST : undefined), size: o.size, theme: o.theme, wallpaper: o.wallpaper, front: o.front, glass: o.glass === undefined ? undefined : o.glass !== "0", tour: o.tour });
    print(`up: "${o.name}", home ${e.home}, ${JSON.stringify(await e.info())}`);
    return e.close();
  }
  if (cmd === "down") {
    const { readdirSync } = await import("node:fs");
    const names = o.all ? readdirSync("/tmp").map((d) => /^na-eyes-([\w]+)$/.exec(d)?.[1]).filter((n) => n && existsSync(`/tmp/na-eyes-${n}/eyes-env.json`)) : [o.name];
    for (const n of names) await down(n, { purge: o.purge });
    return print(`down: ${names.join(", ")}`);
  }
  if (cmd === "firsts") {
    const r = await firsts(o.name, a[0], { dir: o.out ?? `/tmp/na-eyes-${o.name}-firsts`, pre: o.pre, back: o.back, ms: Number(o.ms ?? 1500), forget: o.forget, theme: o.theme, wallpaper: o.wallpaper });
    return print({ differs: r.differs, cold: brief(r.cold), warm: brief(r.warm), pictures: [`${r.dir}/cold.png`, `${r.dir}/warm.png`] });
  }
  if (cmd === "restart") {
    // `restart <dir>`: with a film of the start itself.
    const boot = a[0] ? { dir: resolve(a[0]), ms: Number(o.ms ?? 4000), ...(crop ? { crop } : {}) } : undefined;
    (await restart(o.name, { forget: o.forget, boot })).close();
    return void (boot && console.log(`sheet: ${await sheet(boot.dir, join(boot.dir, "sheet.png"))}`));
  }
  const e = await attach(o.name);
  if (cmd === "shot") print(await e.shot(a[0] ?? "/tmp/na-eyes-shot.png", crop));
  else if (cmd === "film") {
    const dir = a[0] ?? `/tmp/na-eyes-${o.name}-film`;
    print(brief(await e.film(dir, { ms: Number(o.ms ?? 1200), actions: o.do, crop })));
    print(o.sheet ? `sheet: ${await sheet(dir, join(dir, "sheet.png"))}` : `frames: ${dir}`);
  } else if (cmd === "click") print((await e.click(a[0], { count: o.double ? 2 : 1, button: o.right ? "right" : "left" })).what);
  else if (cmd === "hover") print((await e.hover(a[0])).what);
  else if (cmd === "key") await e.key(a[0]);
  else if (cmd === "type") await e.type(a.join(" "));
  else if (cmd === "scroll") await e.scroll(a[0], Number(a[1]));
  else if (cmd === "drag") await e.do({ kind: "drag", arg: `${a[0]}>${a[1]}` });
  else if (cmd === "eval") print(await e.js(a.join(" ")));
  else if (cmd === "window") await e.cmd({ cmd: "window", what: a[0] });
  else if (cmd === "resize") await e.resize(...a[0].split("x").map(Number), Number(a[1] ?? 1));
  else if (cmd === "appearance") await e.appearance(a[0]);
  else if (cmd === "wallpaper") await e.wallpaper(a[0]);
  else if (cmd === "reload") await e.reload();
  else if (cmd === "info") print(await e.info());
  else if (cmd === "errors") print(await e.errors());
  else if (cmd === "audit") {
    const r = await e.audit();
    if (o.out) writeFileSync(o.out, JSON.stringify(r, null, 1));
    for (const f of r.found) console.log(`${f.kind}\t${f.what}\t${f.detail}`);
    console.log(`${r.found.length} findings in ${r.window.join("x")}`);
  } else {
    console.error("usage: eyes.mjs build|ui|up|down|restart|shot|film|firsts|click|hover|key|type|scroll|drag|eval|resize|window|appearance|wallpaper|reload|info|errors|audit (README)");
    process.exitCode = 2;
  }
  e.close();
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  await main().then(
    () => process.exit(process.exitCode ?? 0),
    (err) => (console.error(String(err.message ?? err)), process.exit(1)),
  );
}
