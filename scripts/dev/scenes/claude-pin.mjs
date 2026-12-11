// Does the Claude chat stay pinned to the bottom when you send? Against a REAL Claude CLI (see
// claude-live.mjs for the env): sends `n` short messages in a row from the bottom, then scrolls up
// and sends once more. A sampler in the page records every frame whether the "scroll down" button
// shows and how far the view is from the end; the run fails when the button ever shows while
// the reader did not scroll up, or when a send from higher up does not bring the view down.
//
//   node scripts/dev/shot.mjs claude-pin focus=1 n=5 --home /tmp/na-rc --port 1482 --devices desk --schemes dark
// Args: focus=<n> (pane to use), n=<messages> (default 5), ws=<name>.
import { readState } from "../lib.mjs";

async function openChat({ p, sleep, home, wsName }) {
  const st = readState(home);
  const ws = (st.workspaces ?? []).find((w) => !wsName || w.name === wsName) ?? st.workspaces?.[0];
  await p.evaluate(
    ([id]) => {
      const key = "neuralagent.ui";
      const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
      cur.state = { ...cur.state, workspace: id, claudeView: true };
      localStorage.setItem(key, JSON.stringify(cur));
      localStorage.setItem("na-usage-notice", "1");
    },
    [ws?.id],
  );
  await p.reload();
  await sleep(3000);
  const chat = p.getByRole("tab", { name: "Chat" }).first();
  if (await chat.count()) await chat.click().catch(() => {});
  await sleep(2000);
}

/** Every frame: the focused chat's distance from the end and whether the jump button shows. */
function sampler() {
  const log = [];
  window.__pin = { log, mark: (m) => log.push({ t: performance.now(), mark: m }) };
  let last = "";
  const tick = () => {
    const v = document.querySelector(".cc-view[data-focused]");
    const s = v?.querySelector(".cc-scroll");
    if (s) {
      const dist = Math.round(s.scrollHeight - s.scrollTop - s.clientHeight);
      const jump = !!v.querySelector(".cc-jump");
      const row = { top: Math.round(s.scrollTop), h: s.scrollHeight, c: s.clientHeight, dist, jump };
      const key = JSON.stringify(row);
      if (key !== last) log.push({ t: performance.now(), ...row });
      last = key;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Who moves the scroller: every scrollTop write, scrollTo, scrollIntoView and focus inside it. */
function tracer() {
  const log = window.__pin.log;
  const inside = (el) => !!el?.closest?.(".cc-view[data-focused] .cc-scroll");
  const at = () => (new Error().stack ?? "").split("\n").slice(2, 7).map((l) => l.trim().replace(/https?:\/\/[^/]+\//, "").slice(0, 120)).join(" < ");
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, "scrollTop");
  Object.defineProperty(Element.prototype, "scrollTop", {
    configurable: true,
    get() { return desc.get.call(this); },
    set(v) {
      if (this.matches?.(".cc-view[data-focused] .cc-scroll")) log.push({ t: performance.now(), call: `scrollTop=${Math.round(v)}`, at: at() });
      desc.set.call(this, v);
    },
  });
  for (const name of ["scrollTo", "scrollBy", "scrollIntoView"]) {
    const orig = Element.prototype[name];
    Element.prototype[name] = function (...a) {
      if (this.matches?.(".cc-view[data-focused] .cc-scroll") || inside(this)) log.push({ t: performance.now(), call: `${name} ${this.className?.toString().slice(0, 40)}`, at: at() });
      return orig.apply(this, a);
    };
  }
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (...a) {
    if (inside(this)) log.push({ t: performance.now(), call: `focus ${this.tagName} ${this.className?.toString().slice(0, 40)}`, at: at() });
    return focus.apply(this, a);
  };
}

const busyOf = (p) => p.evaluate(() => !!document.querySelector(".cc-view[data-focused] [aria-label*='Stop'], .cc-view[data-focused] [aria-label*='Interrupt']"));

export default async function scene({ p, shot, sleep, args, home }) {
  const o = Object.fromEntries(args.map((a) => (a.includes("=") ? [a.slice(0, a.indexOf("=")), a.slice(a.indexOf("=") + 1)] : [a, "1"])));
  const n = Number(o.n ?? 5);
  await openChat({ p, sleep, home, wsName: o.ws });
  if (o.focus) {
    // The pane's field (ended panes have none, and a layer may cover the conversation).
    await p.locator(".cc-view").nth(Number(o.focus)).locator("textarea").first().click();
    await sleep(600);
  }
  // Start at the end.
  await p.evaluate(() => {
    const s = document.querySelector(".cc-view[data-focused] .cc-scroll");
    s?.scrollTo(0, s.scrollHeight);
  });
  await sleep(500);
  await p.evaluate(sampler);
  if (o.trace) await p.evaluate(tracer);
  const field = p.locator(".cc-view[data-focused] textarea").first();
  const send = async (text) => {
    await field.click();
    await field.fill(text);
    await p.evaluate((m) => window.__pin.mark(m), `send ${text}`);
    await field.press("Enter");
  };
  for (let i = 1; i <= n; i++) {
    await send(`Reply with just the word ok (${i})`);
    // Until the answer is in (or 25 s).
    const t0 = Date.now();
    await sleep(800);
    while ((await busyOf(p)) && Date.now() - t0 < 25_000) await sleep(300);
    await sleep(1200);
    if (i === 1) await shot("1-after-first");
  }
  await shot("2-after-all");
  // Scroll up like a reader (wheel), then send: the view must come down.
  const box = await p.locator(".cc-view[data-focused] .cc-scroll").boundingBox();
  await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.evaluate(() => window.__pin.mark("wheel up"));
  for (let k = 0; k < 6; k++) {
    await p.mouse.wheel(0, -250);
    await sleep(60);
  }
  await sleep(800);
  await shot("3-scrolled-up");
  await send("Reply with just the word ok (up)");
  await sleep(1500);
  await shot("4-sent-from-up");
  const t0 = Date.now();
  while ((await busyOf(p)) && Date.now() - t0 < 25_000) await sleep(300);
  await sleep(1500);
  await shot("5-answered");

  const log = await p.evaluate(() => window.__pin.log);
  const up = log.findIndex((r) => r.mark === "wheel up");
  const before = log.slice(0, up);
  const bad = before.filter((r) => r.jump);
  console.log(`claude-pin: ${before.filter((r) => r.mark).length} sends, ${before.length} samples before scrolling up`);
  if (bad.length) {
    const first = before.indexOf(bad[0]);
    console.log(`claude-pin: FAIL the jump button showed ${bad.length}× while pinned; around the first:`);
    for (const r of before.slice(Math.max(0, first - 12), first + 4)) console.log("  ", JSON.stringify({ ...r, t: Math.round(r.t) }).slice(0, 700));
  } else console.log("claude-pin: ok, the jump button never showed while at the bottom");
  const off = before.filter((r) => !r.mark && !r.call && r.dist > 8);
  console.log(`claude-pin: frames off the end while pinned: ${off.length}${off.length ? ` (${off.map((r) => r.dist).join(", ")} px)` : ""}`);
  const after = log.slice(up);
  const lastRow = [...after].reverse().find((r) => !r.mark);
  const sentUp = after.findIndex((r) => r.mark?.startsWith("send"));
  const shownAfterSend = after.slice(sentUp + 1).filter((r) => !r.mark);
  console.log(`claude-pin: after scrolling up and sending: end dist=${lastRow?.dist} jump=${lastRow?.jump}; first rows after the send:`);
  for (const r of shownAfterSend.slice(0, 4)) console.log("  ", JSON.stringify({ ...r, t: Math.round(r.t) }));
}
