// Does the app get slower the longer it is open? This makes the time visible without waiting for it:
// the built desktop UI runs against a synthetic daemon (perf/daemon.mjs) whose agents have already
// written thousands of messages, and every number below must be the same at the start and at the end.
//
//   node scripts/dev/perf.mjs                       # length and age in WebKit, about two minutes
//   node scripts/dev/perf.mjs length|age [--engine chromium]
//   node scripts/dev/perf.mjs memory                # macOS: the system's own WebView, about a minute
//   node scripts/dev/perf.mjs --build /tmp/before   # only build the UI of this checkout into a folder
//   node scripts/dev/perf.mjs --dist /tmp/before    # measure a folder built before (compare two versions)
//
// Suites
//   length  cost of a live message for conversations of 100 / 1 000 / 5 000 messages in 1 / 6 / 12 panes
//   age     one window with 12 agents (tabs, two workspaces, terminals) that is "aged": thousands of
//           live messages and tab and workspace switches, measured before and after
//   memory  the same window in the system's WebView, without a browser's inspector: does what is over
//           leave memory? (Under Playwright a page also grows by what its inspector keeps, some 50 KB
//           per message, so growth of the MB column in `age` proves nothing.) It rises at first while
//           conversations fill up to their bound; what counts is that it levels off.
//
// Columns
//   ms/msg    CPU time of the page's process per live message (script, style, layout, paint, GC),
//             minus what the page uses with nothing arriving
//   calm %    CPU of the page's process while agents work but nothing arrives (lights, spinners)
//   key       from a key press to the next painted frame while messages stream in (median / p95)
//   frame     time between frames while messages stream in (p95 / worst)
//   nodes     elements in the document
//   MB        memory of the page's process after a forced garbage collection (macOS `footprint`)
//   raf/s     animation frame callbacks per second while calm; timers/s the same for timers
//   listeners (Chromium only) event listeners after garbage collection; js MB: its JavaScript heap
//
//   profile (Chromium) where the time goes: functions by own time, and style / layout / paint, while
//           messages stream into `--panes` × `--messages` (first value of each). Builds with names.
//
//   styles  (Chromium) why the page works out its style again while messages stream in, and which
//           selectors cost most
//
// --css "…" adds a style sheet: what does one rule or one animation cost?
//
// Options: --port 1461, --panes 1,6,12, --messages 100,1000,5000, --secs 4, --json out.json,
// --shot out.png (the window at the end). Numbers are only worth something on a quiet machine.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { platform } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { launchBrowser, ROOT, sleep } from "./lib.mjs";
import { buildUi } from "./perf/build.mjs";
import { FakeDaemon } from "./perf/daemon.mjs";
import { memoryOf, openWebView } from "./perf/webview.mjs";

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    engine: { type: "string", default: "webkit" },
    dist: { type: "string" },
    build: { type: "string" },
    port: { type: "string", default: "1461" },
    panes: { type: "string", default: "1,6,12" },
    messages: { type: "string", default: "100,1000,5000" },
    secs: { type: "string", default: "4" },
    rounds: { type: "string", default: "2" },
    json: { type: "string" },
    shot: { type: "string" },
    css: { type: "string" },
  },
});
const list = (s) => s.split(",").map(Number);
const SECS = Number(o.secs);
/** Live messages per second, over all panes together (so a cell differs only in size). */
const RATE = 40;

// ───────────── the page ─────────────

/** Runs before the app: counts frames, timers and socket messages, and measures keys. */
function probe() {
  const P = (window.__perf = { got: 0, raf: 0, timers: 0, keys: [], gaps: [] });
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => raf((t) => (P.raf++, f(t)));
  for (const k of ["setTimeout", "setInterval"]) {
    const orig = window[k].bind(window);
    window[k] = (f, ms, ...a) => orig(typeof f === "function" ? (...x) => (P.timers++, f(...x)) : f, ms, ...a);
  }
  const WS = window.WebSocket;
  window.WebSocket = class extends WS {
    constructor(...a) {
      super(...a);
      this.addEventListener("message", () => P.got++);
    }
  };
  window.addEventListener(
    "keydown",
    () => {
      const t = performance.now();
      raf(() => {
        const c = new MessageChannel();
        c.port1.onmessage = () => P.keys.push(performance.now() - t);
        c.port2.postMessage(0);
      });
    },
    true,
  );
  P.frames = (on) => {
    P.watching = on;
    if (!on) return;
    P.gaps = [];
    let last = 0;
    const f = (t) => {
      if (last) P.gaps.push(t - last);
      last = t;
      if (P.watching) raf(f);
    };
    raf(f);
  };
  localStorage.setItem("neuralagent.ui", JSON.stringify({ state: { workspace: "a", worktrees: false, claudeView: true }, version: 0 }));
}

// ───────────── processes (macOS) ─────────────

const mac = platform() === "darwin";
const cpuOf = (pid) => {
  const m = /(?:(\d+):)?(\d+):([\d.]+)/.exec(execFileSync("ps", ["-o", "cputime=", "-p", String(pid)], { encoding: "utf8" }));
  return ((Number(m[1] ?? 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000;
};
const browserPids = () =>
  execFileSync("ps", ["-axo", "pid=,comm="], { encoding: "utf8" })
    .split("\n")
    .filter((l) => /ms-playwright/.test(l))
    .map((l) => Number(l.trim().split(/\s+/)[0]));
/** Browsers that ran before ours (another test, another checkout): never measured. */
const others = new Set(mac ? browserPids() : []);
/** The page's own process: the one whose CPU time grows while the page spins. */
async function pagePid(p) {
  const pids = browserPids().filter((x) => !others.has(x));
  // (A process of someone else's browser may end in between.)
  const cpu = (x) => { try { return cpuOf(x); } catch { return NaN; } };
  const a = new Map(pids.map((x) => [x, cpu(x)]));
  await p.evaluate(() => {
    const end = performance.now() + 400;
    while (performance.now() < end);
  });
  const best = pids.map((x) => [cpu(x) - a.get(x), x]).filter(([c]) => c >= 0).sort((x, y) => y[0] - x[0])[0];
  if (!best || best[0] < 250) throw new Error("cannot find the page's process");
  return best[1];
}
const footprint = (pid) => {
  const m = /Footprint:\s*([\d.]+)\s*(KB|MB|GB)/.exec(execFileSync("footprint", [String(pid)], { encoding: "utf8" }));
  return m ? Number(m[1]) * { KB: 1 / 1024, MB: 1, GB: 1024 }[m[2]] : NaN;
};

// ───────────── one window ─────────────

class Window {
  static async open(browser, dist, opts) {
    const w = new Window();
    w.d = await new FakeDaemon({ dist, port: Number(o.port), ...opts }).start();
    w.ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "light" });
    w.p = await w.ctx.newPage();
    w.errors = [];
    w.p.on("pageerror", (e) => w.errors.push(e.message.slice(0, 200)));
    await w.p.addInitScript(probe);
    await w.p.goto(`http://127.0.0.1:${o.port}/dev.html#port=${o.port}&token=perf`);
    await w.p.waitForSelector(".na-pane .cc-view", { timeout: 20_000 });
    if (o.css) await w.p.addStyleTag({ content: o.css });
    w.pid = mac ? await pagePid(w.p) : null;
    if (o.engine === "chromium") {
      w.cdp = await w.ctx.newCDPSession(w.p);
      await w.cdp.send("Performance.enable");
    }
    await sleep(1500);
    return w;
  }
  async close() {
    await this.ctx.close();
    await this.d.stop();
  }
  /** Everything sent so far has arrived and is on screen. */
  async settled() {
    const want = this.d.sent;
    this.base ??= (await this.p.evaluate(() => window.__perf.got)) - want;
    await this.p.waitForFunction((n) => window.__perf.got >= n, want + Math.min(0, this.base), { timeout: 120_000, polling: 50 });
    await this.p.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))));
  }
  /** Live messages as they come over days, as fast as the page takes them. */
  async fastForward(sids, target) {
    const left = () => sids.filter((s) => this.d.convs.get(s).msgs.length < target);
    for (let l = left(); l.length; l = left()) {
      for (const s of l) for (let i = 0; i < 10; i++) this.d.live(s);
      await this.settled();
    }
  }
  cpu() {
    return this.pid ? cpuOf(this.pid) : 0;
  }
  async gc() {
    for (let i = 0; i < 2; i++) {
      await this.p.requestGC();
      await sleep(250);
    }
  }
  /** Sends `RATE` messages a second round robin while a key is pressed now and then. */
  async stream(sids, secs = SECS) {
    await this.gc();
    const c0 = this.cpu();
    const r0 = await this.p.evaluate(() => ({ raf: window.__perf.raf, timers: window.__perf.timers }));
    await sleep(2000);
    const r1 = await this.p.evaluate(() => ({ raf: window.__perf.raf, timers: window.__perf.timers }));
    const calm = (this.cpu() - c0) / 2000;
    // Typing: the field of the focused pane.
    const field = this.p.locator(".na-pane[data-focused] textarea.fg-composer__input, .na-pane[data-focused] textarea").first();
    await field.focus();
    await this.p.evaluate(() => ((window.__perf.keys = []), window.__perf.frames(true)));
    const c1 = this.cpu();
    const t1 = performance.now();
    let sent = 0;
    let k = 0;
    const total = RATE * secs;
    const typing = (async () => {
      for (let i = 0; i < secs * 8; i++) {
        await this.p.keyboard.press(i % 6 === 5 ? "Space" : "abcdefgh"[i % 8]);
        await sleep(90);
      }
    })();
    while (k < total) {
      const due = Math.min(total, Math.floor(((performance.now() - t1) / 1000) * RATE));
      for (; k < due; k++) sent += this.d.drip(sids[k % sids.length]);
      await sleep(5);
    }
    await this.settled();
    const ms = performance.now() - t1;
    const busy = this.cpu() - c1;
    await typing;
    const got = await this.p.evaluate(() => (window.__perf.frames(false), { keys: window.__perf.keys, gaps: window.__perf.gaps }));
    const at = (a, q) => a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] ?? NaN;
    // The field is empty again for the next run.
    await field.fill("");
    return {
      perMsg: Math.max(0, busy - calm * ms) / Math.max(1, sent),
      calm: calm * 100,
      key: at(got.keys, 0.5),
      key95: at(got.keys, 0.95),
      frame95: at(got.gaps, 0.95),
      frameMax: at(got.gaps, 1),
      raf: (r1.raf - r0.raf) / 2,
      timers: (r1.timers - r0.timers) / 2,
    };
  }
  async size() {
    await this.gc();
    const nodes = await this.p.evaluate(() => document.getElementsByTagName("*").length);
    const out = { nodes, mb: this.pid && mac ? footprint(this.pid) : NaN };
    if (this.cdp) {
      const m = Object.fromEntries((await this.cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
      Object.assign(out, { listeners: m.JSEventListeners, allNodes: m.Nodes, js: m.JSHeapUsedSize / 2 ** 20 });
    }
    return out;
  }
}

const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : "-");
const f0 = (x) => (Number.isFinite(x) ? x.toFixed(0) : "-");
const row = (name, s, z) =>
  [name.padEnd(34), `${f1(s.perMsg)}`.padStart(7), `${f0(s.calm)}`.padStart(6), `${f0(s.key)}/${f0(s.key95)}`.padStart(9), `${f0(s.frame95)}/${f0(s.frameMax)}`.padStart(9), f0(z.nodes).padStart(7), f0(z.mb).padStart(6), f0(s.raf).padStart(6), f1(s.timers).padStart(8), z.listeners !== undefined ? `${f0(z.listeners).padStart(9)} ${f0(z.js).padStart(6)}` : ""].join(" ");
const HEAD = ["".padEnd(34), " ms/msg", "calm %", "      key", "    frame", "  nodes", "    MB", " raf/s", "timers/s", o.engine === "chromium" ? "listeners  js MB" : ""].join(" ");

// ───────────── suites ─────────────

const results = { engine: o.engine, length: [], age: [], memory: [] };
const errors = [];

async function length(browser, dist) {
  console.log(`\nlength (${o.engine}): the cost of a live message\n${HEAD}`);
  for (const panes of list(o.panes)) {
    const w = await Window.open(browser, dist, { walls: [{ ws: "a", tab: "main", chats: panes }], messages: 100 });
    const sids = [...w.d.convs.keys()];
    for (const n of list(o.messages)) {
      const t = performance.now();
      await w.fastForward(sids, n);
      const ff = performance.now() - t;
      const s = await w.stream(sids);
      const z = await w.size();
      results.length.push({ panes, messages: n, ...s, ...z, ff });
      console.log(row(`${panes} pane${panes > 1 ? "s" : ""}, ${n} messages`, s, z));
    }
    errors.push(...w.errors);
    if (o.shot) await w.p.screenshot({ path: o.shot });
    await w.close();
  }
}

/** 12 agents over 4 tabs in 2 workspaces and 2 shells: everything the app keeps mounted at once. */
const HOUSE = [
  { ws: "a", tab: "main", chats: 4 },
  { ws: "a", tab: "two", chats: 3, terminals: 1 },
  { ws: "b", tab: "main", chats: 3 },
  { ws: "b", tab: "two", chats: 2, terminals: 1 },
];

async function age(browser, dist) {
  console.log(`\nage (${o.engine}): 12 agents in 4 tabs of 2 workspaces, 2 shells\n${HEAD}`);
  const w = await Window.open(browser, dist, { walls: HOUSE, messages: 300 });
  const sids = [...w.d.convs.keys()];
  const go = async (ws, tab) => {
    await w.p.locator(`.na-desk [role="tab"], .na-desk button, .na-desk a`).filter({ hasText: `Project ${ws}` }).first().click();
    await w.p.waitForFunction((n) => document.querySelector(".na-bar__slot")?.textContent.includes(n), "main");
    if (tab) await w.p.getByRole("tab", { name: tab }).first().click();
  };
  /** Switches through every wall, `n` times, with messages arriving meanwhile. */
  const walk = async (n) => {
    for (let i = 0; i < n; i++) {
      const [ws, tab] = [["a", "main"], ["a", "two"], ["b", "main"], ["b", "two"]][i % 4];
      await go(ws, tab);
      for (const s of sids) w.d.drip(s);
      for (const s of Object.values(w.d.state.sessions)) if (s.profile_id === "shell") w.d.term(s.id);
    }
    await go("a", "main");
    await w.settled();
  };
  await walk(8);
  const measure = async (name) => {
    const s = await w.stream(sids);
    const z = await w.size();
    results.age.push({ name, ...s, ...z });
    console.log(row(name, s, z));
  };
  await measure("fresh");
  const rounds = Number(o.rounds);
  for (let r = 1; r <= rounds; r++) {
    await w.fastForward(sids, 300 + r * 600);
    await walk(60);
    await measure(`+${r * 600} messages each, +${r * 60} switches`);
  }
  errors.push(...w.errors);
  if (o.shot) await w.p.screenshot({ path: o.shot.replace(/(\.png)?$/, "-age.png") });
  await w.close();
}

/** Rounds of live messages and switches in the system's WebView; memory and the time of a switch after each. */
async function memory(dist) {
  if (!mac) return console.log("\nmemory: macOS only (it runs in the system's WebView)");
  console.log(`\nmemory (system WebView): 12 agents in 4 tabs of 2 workspaces\n${"".padEnd(34)} heap MB  all MB   nodes  switch ms (median / worst)`);
  const d = await new FakeDaemon({ dist, port: Number(o.port), walls: HOUSE, messages: 120 }).start();
  const w = await openWebView(`http://127.0.0.1:${o.port}/dev.html#port=${o.port}&token=perf`, `localStorage.setItem("neuralagent.ui", ${JSON.stringify(JSON.stringify({ state: { workspace: "a", worktrees: false, claudeView: true }, version: 0 }))})`);
  const sids = [...d.convs.keys()];
  const shells = Object.values(d.state.sessions).filter((s) => s.profile_id === "shell");
  const go = (ws, tab) =>
    w.js(`const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      const at = [...document.querySelectorAll(".na-desk .fg-nav__item")].find((e) => e.textContent.includes("Project ${ws}"));
      if (at && !at.matches("[aria-current], .is-active, [data-active]")) at.click();
      await frame();
      [...document.querySelectorAll('[role="tab"]')].find((e) => e.textContent.trim() === "${tab}")?.click();
      await frame(); await frame(); return 1;`);
  try {
    await sleep(3000);
    let n = 0;
    for (let round = 0; round <= 5; round++) {
      const ms = [];
      for (let i = 0; round > 0 && i < 24; i++, n++) {
        for (const s of sids) d.live(s);
        for (const s of shells) d.term(s.id);
        const t = performance.now();
        await go(...HOUSE.map((h) => [h.ws, h.tab])[n % 4]);
        ms.push(performance.now() - t);
      }
      await sleep(1500);
      await w.gc(); // what waits for the collector is not a leak: without this two runs differ by 200 MB
      const m = memoryOf(w.pid);
      const nodes = Number(await w.js(`return document.getElementsByTagName("*").length`));
      ms.sort((a, b) => a - b);
      results.memory.push({ switches: n, ...m, nodes, median: ms[ms.length >> 1], worst: ms.at(-1) });
      console.log(`${(n ? `${n} switches, ${n * sids.length} steps` : "opened").padEnd(34)} ${f0(m.heap).padStart(7)} ${f0(m.all).padStart(7)} ${f0(nodes).padStart(7)}  ${ms.length ? `${f0(ms[ms.length >> 1])} / ${f0(ms.at(-1))}` : ""}`);
    }
  } finally {
    w.close();
    await d.stop();
  }
}

/** Self time per function and per kind of browser work while messages stream in. */
async function profile(browser, dist) {
  const panes = list(o.panes)[0];
  const n = list(o.messages)[0];
  const w = await Window.open(browser, dist, { walls: [{ ws: "a", tab: "main", chats: panes }], messages: 100 });
  const sids = [...w.d.convs.keys()];
  await w.fastForward(sids, n);
  await w.cdp.send("Profiler.enable");
  await w.cdp.send("Profiler.setSamplingInterval", { interval: 200 });
  const m = async () => Object.fromEntries((await w.cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
  const a = await m();
  await w.cdp.send("Profiler.start");
  const s = await w.stream(sids);
  const { profile: pr } = await w.cdp.send("Profiler.stop");
  const b = await m();
  console.log(`\nprofile: ${panes} panes, ${n} messages, ${RATE} messages/s\n${HEAD}\n${row("", s, await w.size())}`);
  for (const k of ["TaskDuration", "ScriptDuration", "RecalcStyleDuration", "LayoutDuration"]) console.log(`${k.padEnd(22)} ${f1(((b[k] - a[k]) / (b.Timestamp - a.Timestamp)) * 100)} %`);
  const self = new Map();
  const total = new Map();
  const by = new Map(pr.nodes.map((x) => [x.id, x]));
  const parent = new Map();
  for (const x of pr.nodes) for (const c of x.children ?? []) parent.set(c, x.id);
  const name = (x) => `${x.callFrame.functionName || "(anonymous)"} ${x.callFrame.url.split("/").pop()}:${x.callFrame.lineNumber + 1}`;
  let all = 0;
  pr.samples.forEach((id, i) => {
    const t = (pr.timeDeltas[i] ?? 0) / 1000;
    all += t;
    self.set(name(by.get(id)), (self.get(name(by.get(id))) ?? 0) + t);
    const seen = new Set();
    for (let x = id; x; x = parent.get(x)) {
      const k = name(by.get(x));
      if (!seen.has(k)) total.set(k, (total.get(k) ?? 0) + t);
      seen.add(k);
    }
  });
  for (const [title, m2] of [["own time", self], ["with callees", total]]) {
    console.log(`\n${title} (ms of ${f0(all)})`);
    for (const [k, v] of [...m2].sort((x, y) => y[1] - x[1]).slice(0, 40)) console.log(`${f0(v).padStart(7)}  ${k}`);
  }
  await w.close();
}

/**
 * Why the page works out its style again: how many elements each time, what asked for it, and the selectors that
 * cost most (Chromium's own trace). A message should touch its own few elements, not the window.
 */
async function styles(browser, dist) {
  const panes = list(o.panes)[0];
  const w = await Window.open(browser, dist, { walls: [{ ws: "a", tab: "main", chats: panes }], messages: 100 });
  const sids = [...w.d.convs.keys()];
  await w.fastForward(sids, list(o.messages)[0]);
  const events = [];
  w.cdp.on("Tracing.dataCollected", (e) => events.push(...e.value));
  const cats = ["devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.invalidationTracking", "disabled-by-default-blink.debug"];
  await w.cdp.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { includedCategories: cats } });
  await w.stream(sids);
  const over = new Promise((r) => w.cdp.once("Tracing.tracingComplete", r));
  await w.cdp.send("Tracing.end");
  await over;
  const runs = events.filter((e) => e.name === "UpdateLayoutTree" && e.dur);
  const ms = runs.map((e) => e.dur / 1000).sort((a, b) => a - b);
  const count = runs.map((e) => e.args?.elementCount ?? 0).sort((a, b) => a - b);
  const mid = (a, q) => a[Math.min(a.length - 1, Math.floor(a.length * q))] ?? 0;
  console.log(`\nstyles: ${panes} panes, ${runs.length} runs, ${f0(ms.reduce((a, b) => a + b, 0))} ms; a run ${f1(mid(ms, 0.5))} / ${f1(mid(ms, 0.95))} ms, elements ${mid(count, 0.5)} / ${mid(count, 0.95)} (median / p95)`);
  const table = (title, m, head) => {
    console.log(`\n${title}`);
    for (const [k, v] of [...m].sort((a, b) => b[1] - a[1]).slice(0, head)) console.log(`${f0(v).padStart(8)}  ${k.slice(0, 200)}`);
  };
  const why = new Map();
  for (const e of events) {
    const d = e.args?.data;
    if (!d || !/Invalidat/.test(e.name) || !/Style|Schedule/.test(e.name)) continue;
    const k = [e.name.replace("InvalidationTracking", ""), d.reason, d.extraData, d.changedClass, d.changedAttribute, d.changedPseudo, d.invalidatedSelectorId, d.nodeName].filter(Boolean).join(" · ");
    why.set(k, (why.get(k) ?? 0) + 1);
  }
  table("what asked for it (times)", why, 45);
  const cost = new Map();
  for (const e of events)
    for (const t of e.args?.selector_stats?.selector_timings ?? []) {
      const k = `${t.selector}  [tried ${t.match_attempts}, hit ${t.match_count}]`.replace(/ {2}\[.*/, "");
      const c = cost.get(k) ?? [0, 0, 0];
      cost.set(k, [c[0] + t["elapsed (us)"], c[1] + t.match_attempts, c[2] + t.match_count]);
    }
  table("selectors (µs, tried/hit)", new Map([...cost].map(([k, c]) => [`${k}   ${c[1]}/${c[2]}`, c[0]])), 40);
  await w.close();
}

if (o.build) {
  await buildUi(o.build);
  console.log(`built ${o.build}`);
} else {
  const dist = o.dist ?? (await buildUi(join(mkdtempSync("/tmp/na-perf-"), "dist"), !positionals.includes("profile")));
  const suites = positionals.length ? positionals : ["length", "age"];
  const t0 = performance.now();
  if (suites.includes("profile") || suites.includes("styles")) o.engine = "chromium";
  if (suites.includes("memory")) await memory(dist);
  const browser = suites.some((s) => s !== "memory") ? await launchBrowser(o.engine) : null;
  try {
    if (suites.includes("profile")) await profile(browser, dist);
    if (suites.includes("styles")) await styles(browser, dist);
    if (suites.includes("length")) await length(browser, dist);
    if (suites.includes("age")) await age(browser, dist);
  } finally {
    await browser?.close();
  }
  if (errors.length) console.log(`\npage errors:\n${[...new Set(errors)].join("\n")}`);
  if (o.json) writeFileSync(o.json, JSON.stringify(results, null, 1));
  console.log(`\n${f0((performance.now() - t0) / 1000)} s`);
}
