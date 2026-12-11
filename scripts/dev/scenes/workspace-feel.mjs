// What a still of the workspace cannot show (W4, W5, W7 of research-local/round-2026-12-10):
// focus marks after a right-click and after a menu closes, whether a menu ever scrolls (its
// scrollbar flashing on hover), and how a new tab, a tab switch and a new pane move (frames taken
// during the motion, plus frame times). Desktop only, WebKit (the Mac app's engine).
// Seed first (env.mjs up --seed). Usage: node scripts/dev/shot.mjs workspace-feel --devices desk
// Prints one line per check; `FAIL` marks a broken expectation.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { frames } from "./workspace-wall.mjs";

/** The focused element and how its focus mark is drawn. */
const focusInfo = (p) =>
  p.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return { el: "body" };
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    // An invisible helper (xterm's input textarea: opacity 0) draws no mark, whatever its outline.
    let seen = r.width > 1 && r.height > 1;
    for (let a = el; a && seen; a = a.parentElement) if (getComputedStyle(a).opacity === "0") seen = false;
    return {
      el: `${el.tagName.toLowerCase()}${el.getAttribute("role") ? `[role=${el.getAttribute("role")}]` : ""}.${[...el.classList].slice(0, 2).join(".")}`,
      outline: cs.outlineStyle === "none" ? "none" : `${cs.outlineWidth} ${cs.outlineStyle}`,
      shadow: cs.boxShadow === "none" ? "none" : "set",
      radius: cs.borderTopLeftRadius,
      visible: el.matches(":focus-visible") && seen,
    };
  });

/** Square marks on screen: any element with an outline (or the context-open ring) and no radius. */
const squareMarks = (p) =>
  p.evaluate(() =>
    [...document.querySelectorAll("body *")]
      .filter((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const onScreen = r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
        return onScreen && cs.opacity !== "0" && cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 && parseFloat(cs.borderTopLeftRadius) === 0;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join(".")}`),
  );

/** While `fn` runs: the most any menu panel (or a scroller inside it) could scroll, and its scrollbar width. */
async function menuScroll(p, fn) {
  await p.evaluate(() => {
    window.__ms = { over: 0, bar: 0, scrollers: new Set() };
    const run = (window.__msRun = (window.__msRun ?? 0) + 1);
    const tick = () => {
      if (window.__msRun !== run) return;
      for (const m of document.querySelectorAll("[role=menu]")) {
        for (const el of [m, ...m.querySelectorAll("*"), m.parentElement].filter(Boolean)) {
          const oy = getComputedStyle(el).overflowY;
          if (oy !== "auto" && oy !== "scroll") continue;
          const over = el.scrollHeight - el.clientHeight;
          const bar = el.offsetWidth - el.clientWidth;
          if (over > 0) window.__ms.scrollers.add(`${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join(".")}`);
          window.__ms.over = Math.max(window.__ms.over, over);
          window.__ms.bar = Math.max(window.__ms.bar, bar);
        }
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await fn();
  return p.evaluate(() => {
    window.__msRun++;
    return { over: window.__ms.over, bar: window.__ms.bar, scrollers: [...window.__ms.scrollers] };
  });
}

/** Hover every item of the open menu, top to bottom. */
async function hoverItems(p, sleep) {
  const items = p.locator("[role=menu] [role=menuitem], [role=menu] [role=menuitemradio], [role=menu] [role=menuitemcheckbox]");
  const n = await items.count();
  for (let i = 0; i < n; i++) {
    const b = await items.nth(i).boundingBox();
    if (b) await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await sleep(90);
  }
  return n;
}

/** Stills during a motion: `fn` starts it, a still every `every` ms. */
async function film(p, shot, name, fn, { count = 5, every = 60, clip } = {}) {
  await fn();
  for (let i = 0; i < count; i++) {
    await shot(`${name}-${i}`, clip ? { clip } : undefined);
    await new Promise((r) => setTimeout(r, every));
  }
}

export default async ({ p, shot, sleep, phone, home, args }) => {
  if (phone) return console.log("workspace-feel: desktop only");
  const only = args.length ? new Set(args) : null;
  const want = (k) => !only || only.has(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
  p.on("console", (m) => (m.type() === "error" || m.type() === "warning") && errors.push(`${m.type()}: ${m.text().slice(0, 160)}`));
  const { W } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  await p.evaluate((id) => {
    const key = "neuralagent.ui";
    const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
    cur.state = { ...cur.state, workspace: id };
    localStorage.setItem(key, JSON.stringify(cur));
  }, W["customer-portal-redesign-2026"]);
  await p.reload();
  await sleep(2600);
  const bar = { x: 0, y: 0, width: 1440, height: 110 };
  const log = (k, v) => console.log(`${k} ${typeof v === "string" ? v : JSON.stringify(v)}`);

  // W4: a right-click on a tab, the menu open, then closed by Escape and by a click elsewhere.
  if (want("focus")) {
    const tab = p.locator("[role=tab]").first();
    await tab.click({ button: "right" });
    await sleep(450);
    await shot("w4-01-context-open", { clip: bar });
    const ring = await p.evaluate(() => {
      const el = document.querySelector("[data-fg-context-open]");
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { el: `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join(".")}`, outline: cs.outlineStyle === "none" ? "none" : `${cs.outlineWidth} ${cs.outlineStyle}`, radius: cs.borderTopLeftRadius };
    });
    log("w4 context ring", ring ?? "none");
    if (ring && ring.outline !== "none" && parseFloat(ring.radius) === 0) log("FAIL w4", "square ring around the right-clicked element");
    await p.keyboard.press("Escape");
    await sleep(450);
    log("w4 after Escape: focus", await focusInfo(p));
    log("w4 after Escape: square marks", await squareMarks(p));
    await shot("w4-02-after-escape", { clip: bar });
    await tab.click({ button: "right" });
    await sleep(450);
    await p.mouse.click(700, 500);
    await sleep(450);
    log("w4 after click away: focus", await focusInfo(p));
    log("w4 after click away: square marks", await squareMarks(p));
    await shot("w4-03-after-click-away", { clip: bar });
    // A plain click on a tab, then the keyboard: the ring shows only for the keyboard, rounded.
    await tab.click();
    await sleep(300);
    log("w4 after tab click: focus", await focusInfo(p));
    log("w4 after tab click: square marks", await squareMarks(p));
    // WebKit's Tab skips buttons (as Safari and the app's WebView do unless the Mac's keyboard
    // navigation is on); Option-Tab reaches them.
    const alt = p.context().browser()?.browserType().name() === "webkit" ? "Alt+" : "";
    for (const key of ["Shift+Tab", "Shift+Tab", "Tab", "Tab", "Tab", "Tab"].map((k) => alt + k)) {
      await p.keyboard.press(key);
      await sleep(200);
      const kb = await focusInfo(p);
      log(`w4 keyboard ${key}: focus`, kb);
      if (kb.visible && kb.outline === "none" && kb.shadow === "none") log("FAIL w4", "keyboard focus without a ring");
      if (kb.visible && kb.outline !== "none" && parseFloat(kb.radius) === 0) log("FAIL w4", `square keyboard ring on ${kb.el}`);
    }
    await shot("w4-04-keyboard", { clip: bar });
    await p.mouse.click(700, 500);
    await sleep(300);
    // ⌘N: a new pane with the launcher; its first agent has the keyboard (Enter starts it), and
    // says so with a rounded ring; ⌘W closes the pane again.
    await p.keyboard.press("Meta+n");
    await sleep(900);
    const launch = await focusInfo(p);
    log("w4 ⌘N launcher: focus", launch);
    if (launch.visible && launch.outline !== "none" && parseFloat(launch.radius) === 0) log("FAIL w4", "square ring on the launcher");
    await shot("w4-05-launcher-keys");
    await p.keyboard.press("Meta+w");
    await sleep(600);
  }

  // W7: the menus never scroll (no scrollbar to flash), from the toolbar and from a pane.
  if (want("menus")) {
    const check = async (name, open) => {
      await open();
      await sleep(500);
      const where = await p.evaluate(() => {
        const m = document.querySelector("[role=menu]");
        if (!m) return null;
        const up = [];
        for (let el = m; el && el !== document.body; el = el.parentElement) up.push(`${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 2).join(".")}`);
        return { chain: up.slice(0, 5), h: Math.round(m.getBoundingClientRect().height), sh: m.scrollHeight };
      });
      log(`w7 ${name} menu`, where ?? "none");
      let n = 0;
      const ms = await menuScroll(p, async () => {
        n = await hoverItems(p, sleep);
      });
      log(`w7 ${name} hover ${n} items`, ms);
      if (ms.over > 0 || ms.bar > 0) log("FAIL w7", `${name}: the menu scrolls (${ms.over}px, bar ${ms.bar}px)`);
      await shot(`w7-${name}`);
      await p.keyboard.press("Escape");
      await sleep(500);
    };
    await check("layout", () => p.locator("[aria-label=Layout]").first().click());
    await check("tab", () => p.locator("[role=tab]").first().click({ button: "right" }));
    const pane = p.locator(".na-pane").first();
    await check("pane", async () => {
      const b = await pane.boundingBox();
      if (b) await p.mouse.move(b.x + b.width / 2, b.y + 18);
      await sleep(300);
      await pane.getByRole("button", { name: "More" }).first().click();
    });
    // Smooth open and close: stills while the Layout menu opens and while it closes.
    await film(p, shot, "w7-open", () => p.locator("[aria-label=Layout]").first().click(), { count: 4, every: 50 });
    await sleep(400);
    await film(p, shot, "w7-close", () => p.keyboard.press("Escape"), { count: 4, every: 50 });
    await sleep(400);
  }

  // W5: a new tab, switching tabs, a new pane: stills during the motion and frame times.
  if (want("motion")) {
    const wall = { x: 0, y: 0, width: 1440, height: 900 };
    const before = await p.locator("[role=tab]").count();
    // Frame times first, with no stills taken (a screenshot stalls the page itself).
    const measure = async (name, act) => {
      log(`w5 ${name} frames`, await frames(p, async () => {
        await act();
        await sleep(800);
      }));
      await sleep(300);
    };
    // "New tab" opens a dialog (workspace/NewTab.tsx); "Empty tab" gives the launcher pane.
    await measure("new tab", async () => {
      await p.getByRole("button", { name: "New tab" }).first().click();
      await p.getByRole("button", { name: "Empty tab" }).click();
    });
    await shot("w6-launcher");
    await measure("switch tab", () => p.locator("[role=tab]").first().click());
    await measure("switch back", () => p.locator("[role=tab]").last().click());
    await measure("split", () => p.keyboard.press("Meta+d"));
    // Then stills during the same motions.
    await film(p, shot, "w5-switch", () => p.locator("[role=tab]").first().click(), { count: 5, every: 40, clip: wall });
    await sleep(600);
    await film(p, shot, "w5-switch-back", () => p.locator("[role=tab]").last().click(), { count: 5, every: 40, clip: wall });
    await sleep(600);
    await film(p, shot, "w5-split", () => p.keyboard.press("Meta+\\"), { count: 5, every: 40, clip: wall });
    await sleep(600);
    // Clean up: close the new tab (its panes are launchers, nothing to confirm).
    const tabs = p.locator("[role=tab]");
    if ((await tabs.count()) > before) {
      await tabs.last().click({ button: "right" });
      await sleep(400);
      await p.getByRole("menuitem", { name: "Close tab" }).click();
      await sleep(500);
      const confirm = p.getByRole("button", { name: "Stop and close" });
      if (await confirm.count()) await confirm.click();
      await sleep(400);
    }
    log("w5 tabs left", await p.locator("[role=tab]").count());
  }
  log("console", errors.length ? errors : "clean");
};
