// Does a long chat hold still under the reader? The built desktop UI against the made-up daemon of
// perf.mjs (no CLI, no files, no real data), driven like a person: wheel, clicks, keys.
//
//   node scripts/dev/chat-scroll.mjs                      # WebKit, then Chromium; about a minute and a half
//   node scripts/dev/chat-scroll.mjs reader --engine webkit
//   node scripts/dev/chat-scroll.mjs --dist /tmp/before   # another build (`perf.mjs --build /tmp/before`)
//
// Checks (all of them without names)
//   reader   960 messages, up in steps of 225 px until rows far below have made room and history was
//            loaded, then down to the end: every message on screen moves by the step and by nothing else
//            (so the one at any fixed line is the one that belongs there), and nothing is called "new"
//   phone    the same at 390 px, where the shell scrolls the chat; and it opens at its end, in every frame
//   opened   a step the reader opened stays open while short turns come and old ones leave on top
//   steps    a long run of steps without a word does not load history in a circle
//   todos    Ctrl+T shows the to-do list also when the call that wrote it has left memory
//   zoom     a chat behind a zoomed pane draws nothing, and is up to date when it comes back
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { launchBrowser, sleep } from "./lib.mjs";
import { buildUi } from "./perf/build.mjs";
import { FakeDaemon } from "./perf/daemon.mjs";

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { engine: { type: "string", default: "webkit,chromium" }, dist: { type: "string" }, port: { type: "string", default: "1462" }, shot: { type: "string" } } });
const PORT = Number(o.port);
const STEP = 225;
let failed = 0;
const say = (ok, name, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
};

/** Runs in the page: what stands where. */
function probe() {
  /** What scrolls the chat: its own box in a pane, the shell's on a phone. */
  const box = () => {
    let n = document.querySelector(".na-pane[data-focused] .cc-transcript") ?? document.querySelector(".cc-transcript");
    while (n && !/auto|scroll/.test(getComputedStyle(n).overflowY)) n = n.parentElement;
    return n;
  };
  window.__chat = {
    look() {
      const s = box();
      const top = s.getBoundingClientRect().top;
      const lines = [...s.querySelectorAll("[data-entry]")].map((el) => [el.dataset.entry, el.getBoundingClientRect().top - top]);
      return { lines, top: s.scrollTop, end: s.scrollHeight - s.clientHeight - s.scrollTop, height: s.clientHeight, rows: s.querySelectorAll(".fg-agent-turn__body > :not(.fg-agent-turn__rule), .cc-lead > *, .fg-agent-turn__head").length, jump: document.querySelector(".cc-jump")?.textContent ?? "" };
    },
    /** Two frames without a move and without a change of the list. */
    async still() {
      const s = box();
      const at = () => `${s.scrollTop} ${s.scrollHeight}`;
      const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      for (let same = 0, was = "", n = 0; same < 3 && n < 60; n++) {
        await frame();
        same = at() === was ? same + 1 : 0;
        was = at();
      }
    },
  };
  // How far from its end the chat stood, in each frame since its first message was there. (Looked at after the
  // page's own observers had their say: what stands before that is never painted.)
  window.__ends = [];
  const watch = () => {
    const ro = new ResizeObserver(() => {
      ro.disconnect();
      const s = document.querySelector(".cc-transcript [data-entry]") && box();
      if (s) window.__ends.push(Math.round(s.scrollHeight - s.clientHeight - s.scrollTop));
      if (window.__ends.length < 60) requestAnimationFrame(watch);
    });
    ro.observe(document.documentElement);
  };
  requestAnimationFrame(watch);
  localStorage.setItem("neuralagent.ui", JSON.stringify({ state: { workspace: "a", worktrees: false, claudeView: true }, version: 0 }));
}

let close = async () => {};
async function open(browser, dist, opts, more, size = { width: 1100, height: 800 }) {
  const d = await new FakeDaemon({ dist, port: PORT, walls: [{ ws: "a", tab: "main", chats: 1 }], ...opts }).start();
  more?.(d);
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, colorScheme: "light" });
  close = async () => ((close = async () => {}), await ctx.close(), await d.stop());
  const p = await ctx.newPage();
  // (Not a fault: an observer that changes a size it observes is told again in the next frame.)
  p.on("pageerror", (e) => /ResizeObserver loop/.test(e.message) || say(false, "page error", e.message.slice(0, 200)));
  await p.addInitScript(probe);
  await p.goto(`http://127.0.0.1:${PORT}/dev.html#port=${PORT}&token=perf`);
  if (size.width < 600) await p.getByText("Agent main-1").first().click();
  await p.waitForSelector(".cc-view .fg-agent-turn, .cc-lead > *", { timeout: 20_000 });
  await sleep(700);
  const sids = [...d.convs.keys()];
  return { d, p, sids, look: () => p.evaluate(() => window.__chat.look()), still: () => p.evaluate(() => window.__chat.still()), close };
}

/** One turn of the wheel; what is wrong with where everything stands now, or null. */
async function wheel(w, dy) {
  const a = await w.look();
  await w.p.mouse.wheel(0, dy);
  await w.still();
  const b = await w.look();
  const was = new Map(a.lines);
  // What was on screen before (or came next to it) and is still drawn.
  const both = b.lines.filter(([k]) => was.has(k) && was.get(k) > -a.height && was.get(k) < 2 * a.height);
  const edge = dy < 0 ? b.top < 2 : b.end < 2;
  if (!both.length) return { b, edge, wrong: "none of the messages is drawn any more" };
  const by = both.map(([k, y]) => was.get(k) - y).sort((x, y) => x - y)[both.length >> 1];
  // (Within 8 px of the end the view goes there by itself.)
  const right = edge ? by * Math.sign(dy) >= -2 && Math.abs(by) <= Math.abs(dy) + 9 : Math.abs(by - dy) <= 24;
  return { b, edge, wrong: right ? null : `moved by ${Math.round(by)} px instead of ${dy}` };
}

const suites = {
  async reader(browser, dist) {
    const w = await open(browser, dist, { messages: 960, promptEvery: 14 });
    await w.p.mouse.move(700, 350);
    const go = async (name, dy, steps, done) => {
      const wrong = [];
      const news = new Set();
      let rows = 0;
      let n = 0;
      let r;
      for (; n < steps; n++) {
        r = await wheel(w, dy);
        if (r.wrong) wrong.push(`step ${n + 1} ${r.wrong}`);
        if (/new/.test(r.b.jump)) news.add(r.b.jump);
        rows = Math.max(rows, r.b.rows);
        if (done(r, rows)) break;
      }
      say(!wrong.length, `reader ${name}`, `${wrong.length} of ${n + (n < steps)} steps wrong, up to ${rows} rows drawn${wrong.length ? `; ${wrong.slice(0, 3).join("; ")}` : ""}`);
      say(!news.size, `reader ${name}: nothing arrived`, news.size ? `the button said ${[...news].slice(0, 4).join(", ")}` : "");
      return { r, rows };
    };
    let full = 0;
    const up = await go("up", -STEP, 150, (r, rows) => rows >= 230 && ++full > 25);
    if (up.rows < 230) say(false, "reader", `only ${up.rows} rows were drawn, that is not the case to check`);
    // What does arrive now is counted.
    const jump = () => w.p.evaluate(() => document.querySelector(".cc-jump")?.textContent ?? "");
    const sid = w.sids[0];
    const before = w.d.convs.get(sid).msgs.length;
    for (let i = 0; i < 8; i++) w.d.live(sid);
    await sleep(400);
    const prompts = w.d.convs.get(sid).msgs.slice(before).filter((m) => m.id.startsWith("u")).length;
    const said = Number(/(\d+) new/.exec(await jump())?.[1] ?? 0);
    // Each prompt is one entry and so is the turn that follows; two prompts in a row have none between them.
    say(said >= prompts && said <= prompts * 2 && said > 0, "reader: what arrived is counted", `${prompts} prompts came, the button says "${await jump()}"`);
    // Down again: the button's count is right to be there now.
    const wrong = [];
    let n = 0;
    for (; n < 200; n++) {
      const r = await wheel(w, STEP);
      if (r.wrong) wrong.push(`step ${n + 1} ${r.wrong}`);
      if (r.b.end < 2 && r.b.jump === "") break;
    }
    say(!wrong.length && n > 60 && n < 200, "reader down", `${wrong.length} of ${n + 1} steps wrong${wrong.length ? `; ${wrong.slice(0, 3).join("; ")}` : ""}`);
    if (o.shot) await w.p.screenshot({ path: o.shot });
    await w.close();
  },

  async phone(browser, dist) {
    const w = await open(browser, dist, { messages: 960, promptEvery: 14 }, null, { width: 390, height: 800 });
    // (The shell itself settles the last few pixels in its first frames, fluid-goo 0.22.1.)
    const off = (await w.p.evaluate(() => window.__ends)).filter((e) => e > 12);
    say(!off.length, "phone: opens at its end", off.length ? `${off.length} frames further up, by up to ${Math.max(...off)} px` : "");
    await w.p.mouse.move(195, 350);
    for (const [name, dy, most] of [["up", -STEP, 220], ["down", STEP, 300]]) {
      const wrong = [];
      let n = 0;
      let rows = 0;
      for (let full = 0; n < most; n++) {
        const r = await wheel(w, dy);
        if (r.wrong) wrong.push(`step ${n + 1} ${r.wrong}`);
        rows = Math.max(rows, r.b.rows);
        if (dy < 0 ? rows >= 230 && ++full > 40 : r.b.end < 2 && r.edge) break;
      }
      say(!wrong.length && rows > 230, `phone ${name}`, `${wrong.length} of ${n + 1} steps wrong, up to ${rows} rows drawn${wrong.length ? `; ${wrong.slice(0, 3).join("; ")}` : ""}`);
    }
    await w.close();
  },

  async opened(browser, dist) {
    for (const [name, opts, rounds] of [["short turns", { messages: 60, promptEvery: 4 }, 12], ["a run that grows and folds", { messages: 3, promptEvery: 1e9, steps: true }, 8], ["edits that grow and fold", { messages: 3, promptEvery: 1e9, steps: "Edit" }, 10]]) {
      const w = await open(browser, dist, opts);
      const sid = w.sids[0];
      const step = await w.p.locator(".cc-transcript .fg-tool-step button[aria-expanded=false]:visible").last().elementHandle();
      const what = await step.evaluate((el) => el.closest(".fg-tool-step").textContent.slice(0, 60));
      await step.click();
      // By its words: an element drawn anew is the same step to the reader.
      const isOpen = () => w.p.evaluate((t) => [...document.querySelectorAll(".cc-transcript .fg-tool-step")].some((el) => el.textContent.startsWith(t.slice(0, 40)) && el.querySelector("button[aria-expanded=true]") && el.checkVisibility() && el.getBoundingClientRect().height > 40), what);
      await sleep(500);
      const first = await isOpen();
      let shut = 0;
      for (let i = 1; i <= rounds && !shut; i++) {
        w.d.live(sid);
        await sleep(350);
        if (!(await isOpen())) shut = i;
      }
      say(first && !shut, `opened: ${name}`, !first ? "could not open a step" : shut ? `closed by itself after ${shut} rounds` : `still open after ${rounds} rounds`);
      await w.close();
    }
  },

  async steps(browser, dist) {
    const w = await open(browser, dist, { messages: 400, promptEvery: 1e9, steps: true });
    const sid = w.sids[0];
    await sleep(500);
    const before = w.d.calls.cv_history ?? 0;
    const most = 700;
    for (let i = 0; i < most / 2; i++) {
      w.d.live(sid);
      if (i % 5 === 0) await sleep(40);
    }
    await sleep(500);
    const asked = (w.d.calls.cv_history ?? 0) - before;
    say(asked <= 3, "steps", `${asked} requests for history while ${most} messages came`);
    // Someone who does scroll up still gets it.
    await w.p.mouse.move(700, 350);
    for (let i = 0; i < 6; i++) await wheel(w, -STEP);
    await sleep(300);
    say((w.d.calls.cv_history ?? 0) > before + asked, "steps: scrolling up loads older ones", `${(w.d.calls.cv_history ?? 0) - before - asked} requests`);
    await w.close();
  },

  async todos(browser, dist) {
    const todos = [{ content: "Read the parser", status: "completed" }, { content: "Write the test for it", status: "in_progress", active: "Writing the test for it" }];
    const w = await open(browser, dist, { messages: 700, promptEvery: 1e9 }, (d) => {
      const meta = d.meta;
      d.meta = (sid) => ({ ...meta(sid), todos });
    });
    const seen = () => w.p.evaluate(() => [...document.querySelectorAll(".cc-transcript, .cc-dock")].some((e) => /Read the parser/.test(e.innerText)));
    await w.p.locator("textarea").first().focus();
    const closed = await seen();
    await w.p.keyboard.press("Control+t");
    await sleep(600);
    const open1 = await seen();
    if (o.shot) await w.p.screenshot({ path: o.shot.replace(/(\.png)?$/, "-todos.png") });
    await w.p.keyboard.press("Control+t");
    await sleep(600);
    say(!closed && open1 && !(await seen()), "todos", `Ctrl+T ${open1 ? "shows" : "does not show"} the list, again ${(await seen()) ? "does not fold it" : "folds it"}`);
    await w.close();
  },

  async zoom(browser, dist) {
    const w = await open(browser, dist, { messages: 60, promptEvery: 8, walls: [{ ws: "a", tab: "main", chats: 3 }] }, (d) => {
      d.state.layouts.a.tabs[0].zoomed = "p-main-a.main.c0";
    });
    const [front, back] = w.sids;
    await w.p.evaluate(() => {
      window.__n = [0, 0];
      document.querySelectorAll(".na-tile").forEach((t) => new MutationObserver((r) => (window.__n[t.dataset.behind === undefined ? 0 : 1] += r.length)).observe(t.querySelector(".cc-transcript"), { childList: true, subtree: true, characterData: true }));
    });
    for (let i = 0; i < 12; i++) for (const s of w.sids) (w.d.live(s), await sleep(15));
    await sleep(400);
    const [shown, behind] = await w.p.evaluate(() => window.__n);
    say(shown > 0 && behind === 0, "zoom", `${shown} changes in the zoomed chat, ${behind} in the ones behind it`);
    const tab = w.d.state.layouts.a.tabs[0];
    w.d.state.layouts = { a: { ...w.d.state.layouts.a, tabs: [{ ...tab, zoomed: undefined }] } };
    w.d.event({ e: "layout_set", workspace_id: "a", layout: w.d.state.layouts.a });
    await sleep(700);
    const newest = w.d.convs.get(back).msgs.filter((m) => m.id.startsWith("u")).at(-1).id;
    say(await w.p.evaluate((k) => !!document.querySelector(`[data-entry="${k}"]`), newest), "zoom: back on the wall it is up to date", front === back ? "?" : "");
    await w.close();
  },
};

const dist = o.dist ?? (await buildUi(join(mkdtempSync("/tmp/na-scroll-"), "dist")));
for (const engine of o.engine.split(",")) {
  const t = performance.now();
  console.log(`\n${engine}`);
  const browser = await launchBrowser(engine);
  try {
    for (const s of positionals.length ? positionals : Object.keys(suites)) {
      await suites[s](browser, dist).catch((e) => say(false, s, String(e.message ?? e).slice(0, 300)));
      await close();
    }
  } finally {
    await browser.close();
  }
  console.log(`${Math.round((performance.now() - t) / 1000)} s`);
}
process.exit(failed ? 1 : 0);
