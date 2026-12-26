// A phone in a browser: WebKit as an iPhone (home screen app), Chromium as an Android phone. Taps are trusted touches;
// a drag is one too in Chromium, in WebKit (no such command) it is a series of pointer events of a finger. The
// keyboard is the one thing neither can show: `keyboard()` makes the visual viewport smaller, as both systems do.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, sleep } from "../lib.mjs";

const VERSION = /^version = "([^"]+)"/m.exec(readFileSync(join(ROOT, "Cargo.toml"), "utf8"))[1];

/** What the clock, the camera and the home bar take, upright and on the side. */
const SAFE = {
  webkit: [{ top: 59, right: 0, bottom: 34, left: 0 }, { top: 0, right: 59, bottom: 21, left: 59 }],
  chromium: [{ top: 28, right: 0, bottom: 24, left: 0 }, { top: 24, right: 0, bottom: 24, left: 28 }],
};
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const safeOf = (engine, size) => SAFE[engine][size.width > size.height ? 1 : 0];
const UA = {
  webkit: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  chromium: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36",
};

/** In the page before its own code. */
function inside({ safe, standalone, seen }) {
  // A used phone: no welcome tour over the screen.
  if (seen && !localStorage.getItem("neuralagent.seen")) localStorage.setItem("neuralagent.seen", JSON.stringify({ version: seen, tours: ["welcome"], owed: [] }));
  window.__safe = (insets) => {
    for (const [side, px] of Object.entries(insets)) document.documentElement.style.setProperty(`--safe-area-inset-${side}`, `${px}px`);
  };
  addEventListener("DOMContentLoaded", () => window.__safe(typeof safe[0] === "object" ? safe[innerWidth > innerHeight ? 1 : 0] : safe));
  if (standalone) Object.defineProperty(navigator, "standalone", { get: () => true });
  // The keyboard: what is left of the screen (iPhone: the page stays as it is, only its visible part is smaller).
  const vv = window.visualViewport;
  let kb = 0;
  const height = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(vv), "height").get;
  Object.defineProperty(vv, "height", { get: () => height.call(vv) - kb });
  window.__keyboard = (h) => ((kb = h), vv.dispatchEvent(new Event("resize")));
  // A finger made of events holds a pointer that the browser has never seen.
  const held = new Map();
  for (const [name, f] of Object.entries({
    setPointerCapture: function (id) { held.set(id, this); },
    releasePointerCapture: (id) => held.delete(id),
    hasPointerCapture: function (id) { return held.get(id) === this; },
  })) {
    const real = Element.prototype[name];
    Element.prototype[name] = function (id) { return id === 7777 ? f.call(this, id) : real.call(this, id); };
  }
  window.__finger = (type, x, y) => {
    const s = (window.__down ??= {});
    if (type === "pointerdown") s.target = document.elementFromPoint(x, y);
    const to = held.get(7777) ?? s.target;
    const at = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y };
    to?.dispatchEvent(new PointerEvent(type, { ...at, pointerId: 7777, pointerType: "touch", isPrimary: true, pressure: type === "pointerup" ? 0 : 0.5, buttons: type === "pointerup" ? 0 : 1 }));
    if (type === "pointerup") held.delete(7777);
  };
  // What the list calls itself while the app starts is no fault; what comes after is looked at frame by frame.
  let touched = 0;
  addEventListener("pointerdown", () => (touched = performance.now()), true);
  window.__watch = (look, ms) => {
    const mine = (window.__seen = []);
    const t0 = performance.now();
    const f = new Function("t", look);
    const tick = () => {
      // After the page's own observers, right before the frame is painted.
      const ro = new ResizeObserver(() => {
        ro.disconnect();
        if (window.__seen !== mine) return;
        const v = touched < t0 ? null : f(Math.round(performance.now() - touched));
        if (v !== null && v !== undefined) mine.push(v);
        if (performance.now() - t0 < ms) requestAnimationFrame(tick);
      });
      ro.observe(document.documentElement);
    };
    requestAnimationFrame(tick);
  };
}

export class Phone {
  static async open(browser, env, { size, scheme = "dark", signIn = true, seen = true, standalone = true, safe = true } = {}) {
    const engine = browser.browserType().name();
    const ctx = await browser.newContext({ viewport: size, serviceWorkers: "block", isMobile: true, hasTouch: true, deviceScaleFactor: 2, colorScheme: scheme, userAgent: UA[engine] });
    await ctx.addInitScript(inside, { safe: safe ? SAFE[engine] : NONE, standalone: standalone && engine === "webkit", seen: seen && VERSION });
    const p = new Phone();
    Object.assign(p, { browser, env, ctx, engine, errors: [], size, scheme, safe });
    p.page = await ctx.newPage();
    p.page.setDefaultTimeout(8000);
    p.page.on("pageerror", (e) => !/ResizeObserver loop/.test(e.message) && p.errors.push(e.message.slice(0, 300)));
    p.page.on("console", (m) => m.type() === "error" && !/ResizeObserver loop/.test(m.text()) && p.errors.push(m.text().slice(0, 300)));
    if (engine === "chromium") p.cdp = await ctx.newCDPSession(p.page);
    await p.page.goto(`${env.relay}/app/`);
    if (signIn) await p.signIn();
    return p;
  }
  async signIn() {
    await this.page.fill("#test-email", this.env.email);
    await this.tap("Test sign-in");
    await this.tap(/Online/);
    await this.page.waitForSelector(".na-agent-row", { timeout: 20_000 });
  }
  /** (An account has room for twenty devices: this one leaves no trace.) */
  close() {
    this.env.forget();
    return this.ctx.close();
  }
  async js(f, arg) {
    try {
      return await this.page.evaluate(f, arg);
    } catch (e) {
      // (The page went on to the next one in between.)
      if (!/context was destroyed|navigation/.test(e.message)) throw e;
      await this.page.waitForLoadState();
      return this.page.evaluate(f, arg);
    }
  }
  $(name) {
    if (typeof name === "string" && name.startsWith("css=")) return this.page.locator(name.slice(4)).first();
    const by = { name, exact: typeof name === "string" };
    const p = this.page;
    return ["button", "link", "tab", "menuitem", "menuitemradio", "menuitemcheckbox", "radio", "switch", "textbox", "searchbox"].map((r) => p.getByRole(r, by)).reduce((a, b) => a.or(b)).first();
  }
  shown(name) {
    return this.$(name).isVisible();
  }
  /** Where the middle of it is, once it is there. */
  async at(name) {
    const l = this.$(name);
    await l.waitFor({ state: "visible" });
    const b = await l.boundingBox();
    if (!b) throw new Error(`${name} has no place on the screen`);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b };
  }
  /** A finger on it, as soon as it is where it is (what still moves, a finger would miss). What lies over it is a fault. */
  async tap(name) {
    const l = this.$(name);
    let was = {};
    for (const end = Date.now() + 8000; ; await sleep(30)) {
      const { x, y } = await this.at(name);
      const moves = !(Math.hypot(x - was.x, y - was.y) <= 2);
      was = { x, y };
      if (moves) continue;
      const over = await l.evaluate((el, [x, y]) => {
        const hit = document.elementFromPoint(x, y);
        if (hit && (el.contains(hit) || hit.contains(el))) return "";
        // (Below the edge or under a bar: one scrolls there.)
        if (!hit || hit.closest(".fg-tabbar, .fg-navbar, .fg-mobile-shell__dock")) el.scrollIntoView({ block: "center" });
        return hit?.outerHTML.slice(0, 120) ?? "nothing (off the screen)";
      }, [x, y]);
      if (!over) return this.page.touchscreen.tap(x, y);
      if (Date.now() > end) throw new Error(`${name} cannot be touched, this lies over it: ${over}`);
    }
  }
  async press(x, y) {
    await this.page.touchscreen.tap(x, y);
  }
  async finger(type, x, y) {
    if (!this.cdp) return this.js(([t, x, y]) => window.__finger(t, x, y), [type, x, y]);
    const name = { pointerdown: "touchStart", pointermove: "touchMove", pointerup: "touchEnd" }[type];
    return this.cdp.send("Input.dispatchTouchEvent", { type: name, touchPoints: type === "pointerup" ? [] : [{ x, y }] });
  }
  /** From one point to another; `hold`: the finger stays on the glass (lift it with `lift()`). */
  async drag([x0, y0], [x1, y1], { steps = 12, ms = 160, hold = false } = {}) {
    await this.finger("pointerdown", x0, y0);
    for (let i = 1; i <= steps; i++) {
      await this.finger("pointermove", x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps);
      await sleep(ms / steps);
    }
    this.last = [x1, y1];
    if (!hold) await this.lift();
  }
  lift() {
    return this.finger("pointerup", ...(this.last ?? [0, 0]));
  }
  keyboard(h) {
    return this.js((h) => window.__keyboard(h), h);
  }
  /** Looks at the page once per frame while `act` happens; null counts as "not there". `look` is a function's body; `t`: ms since the finger came down. */
  async frames(look, act, ms = 1200) {
    await this.js(([l, m]) => window.__watch(l, m), [look, ms + 4000]);
    await act();
    await sleep(ms);
    return this.js(() => {
      const s = window.__seen;
      window.__seen = null;
      return s;
    });
  }
  async resize(size) {
    if (size.width === this.size.width && size.height === this.size.height) return;
    this.size = size;
    await this.page.setViewportSize(size);
    if (this.safe) await this.js((s) => window.__safe(s), safeOf(this.engine, size));
    await sleep(150);
  }
  /** The Agents list, with nothing over it and the keyboard gone. */
  async home() {
    await this.keyboard(0);
    // (An agent on its way out is as good as gone.)
    if (await this.js(() => location.hash === "#/agents")) await this.page.waitForSelector("[data-space=agent]", { state: "detached", timeout: 3000 }).catch(() => {});
    if (!(await this.js(() => location.hash === "#/agents" && !document.querySelector("[role=dialog],[role=menu],[data-space=agent]")))) {
      await this.js(() => localStorage.setItem("neuralagent.phoneNav", "null"));
      await this.page.goto(`${this.env.relay}/app/?r=${Date.now()}#/agents`);
    }
    await this.page.waitForSelector(".na-agent-row", { timeout: 20_000 });
    await this.js(() => document.querySelector("[data-space=tabs] .fg-pane__scroller")?.scrollTo(0, 0));
  }
  async open(title) {
    if (!(await this.shown(new RegExp(`^${title}`)))) await this.tap(/^Show \d+ more/);
    await this.tap(new RegExp(`^${title}`));
    await this.page.waitForSelector("[data-space=agent]");
  }
  back() {
    return this.tap(/^Back to/);
  }
  shot(path) {
    return this.page.screenshot({ path });
  }
}
