// Every picture and film of the website, rendered from the real app (its /demo/ frame) and the demo's own site (public/demo/house).
// Run it after every visible change of the app, from the repo root:
//
//   pnpm site:pictures                 everything (10 to 25 minutes by the load of the machine: films are taken frame by frame)
//   pnpm site:pictures stills cards    only these groups: film | stills | cards; or a name: film-window-light
//   BASE=http://localhost:5305 ...     use a Vite that already runs (default: its own on PORT or 5291; edits do not disturb that one)
//
// Writes apps/web/src/site/media/ (films, pictures) and apps/web/public/og.png, public/og/*.png (share cards).
// Needs ffmpeg and cwebp, and playwright-core with Chromium. Best on a Mac: the pictures carry the system font.
//
// The film is one story for two cameras: the window and the phone play the same scene on the same clock (STORY below), so
// what happens on one happens on the other at the same frame. Time is faked and moved on by hand: no frame is ever late.
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = resolve(import.meta.dirname, "..");
const WEB = join(ROOT, "apps/web");
const MEDIA = join(WEB, "src/site/media");
const HOUSE = join(WEB, "public/demo/house");
const TMP = join(tmpdir(), "na-site-pictures");
const LOOKS = ["light", "dark"];
mkdirSync(MEDIA, { recursive: true });
mkdirSync(TMP, { recursive: true });

/** Everything this run has written into MEDIA. */
const written = new Set();
const want = process.argv.slice(2);
const on = (group, name) => !want.length || want.includes(group) || want.some((w) => name === w || name.startsWith(`${w}-`));

// ── the story ────────────────────────────────────────────────────────────────────────────────────────────────

/** The time on every clock of the pictures; the phone's status bar is drawn by the page (frame/Device.tsx). */
const NOON_TIME = "12:05";

/** Seconds. Scene "work" of the demo: three agents, each at the place where it waits for its cue. */
const STORY = { ask: 1.5, touch: 3.7, allow: 4.6, phones: 7.1, dark: 8.2, end: 10.6 };
const FPS = 60;
/** Where something moves (seconds): every frame is taken there. In between only spinners turn: every third. */
const MOVES = [[1.3, 3], [3.6, 6.4], [7, 9.6]];
const moves = (t) => MOVES.some(([a, b]) => t >= a && t < b);

/** The window at its natural size; the phone as an iPhone with Display Zoom (320 pt wide): its text stays readable on the page. */
const VIEWS = {
  window: { view: "desk", w: 1160, h: 690, dpr: 2, q: "&split=44" },
  // The same window on a tablet or a small notebook: narrower, so its text keeps its size (900 is the least for the desktop layout).
  narrow: { view: "desk", w: 900, h: 660, dpr: 2, q: "&split=48" },
  phone: { view: "phone", w: 320, h: 694, dpr: 3, q: "" },
};

/** The site never shows the app's travelling colours, nor the shortcut on Allow (very large, the word would look out of the middle); the caret of a field nobody types in would blink on its own. */
const QUIET = `.fg-ai-shimmer, .fg-ai-word, .fg-ai-text, .fg-agent-msg__thinking-toggle > span, .fg-tool-step__title-text, .fg-session-status__label { background: none !important; color: inherit !important; -webkit-text-fill-color: currentColor !important; animation: none !important } .cc-say--comes::after, [data-mod] .fg-ask__actions .fg-button--primary::after { content: none !important } * { caret-color: transparent !important }`;

/** The demo's site answers on the address a dev server has. */
const serveHouse = (page) =>
  page.route("http://localhost:3000/**", (r) => {
    const file = join(HOUSE, new URL(r.request().url()).pathname.slice(1).replace(/^jetty-house$/, "index.html"));
    return existsSync(file) ? r.fulfill({ path: file }) : r.fulfill({ status: 404, body: "" });
  });

async function open(browser, base, { view, w, h, dpr, q }, look, scene) {
  const phone = view === "phone";
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, colorScheme: look, isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  page.on("pageerror", (e) => console.error("  page:", e.message));
  if (phone) await (await ctx.newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets: { top: Math.round((59 * w) / 393), bottom: Math.round((34 * w) / 393) } });
  // The app starts some movements itself, a frame after it has laid out the page: under `step` they do not run on their own clock.
  await page.addInitScript(() => {
    const { play } = Animation.prototype;
    Animation.prototype.play = function () {
      if (this.__t === undefined) play.call(this);
    };
  });
  await page.clock.install({ time: new Date(`2026-09-09T${NOON_TIME}:30`) });
  await page.clock.pauseAt(new Date(`2026-09-09T${NOON_TIME}:31`));
  await serveHouse(page);
  await page.goto(`${base}/demo/?embed=1&view=${view}&scene=${scene}&hold=1&edge=off&appearance=${look}&preview=${encodeURIComponent("http://localhost:3000/jetty-house")}${q}`);
  for (let i = 0; ; i++) {
    await page.clock.runFor(50);
    await new Promise((r) => setTimeout(r, 20));
    const ready = await page.evaluate(startedUp).catch(() => false); // Vite may load the page once more after its first look at it
    if (ready) break;
    if (i > 1200) throw new Error("the app did not start");
  }
  await page.addStyleTag({ content: QUIET });
  await page.clock.runFor(1500);
  await settle(page);
  return page;
}

/** In the page: the app has its first state and its launch layer has gone. */
function startedUp() {
  const f = window.__naDemoFrame;
  if (!f) return false;
  f.ready.then(() => (f.up = true));
  const launch = document.getElementById("na-launch");
  return !!f.up && (!launch || launch.dataset.phase === "gone");
}

/** Everything that still moves comes to its end (loops stay). */
const settle = async (page) => {
  for (let i = 0; i < 60; i++) await step(page, 1000 / FPS);
};

/** One frame on: the timers, then every CSS and WAAPI animation by the same amount. */
async function step(page, dt) {
  await page.clock.runFor(dt);
  for (const f of page.frames())
    await f
      .evaluate((dt) => {
        for (const a of document.getAnimations()) {
          // Tied to a scroll position (the sidebar's edge): it has no time to set, and an error here would stop all the others.
          if (a.timeline !== document.timeline) continue;
          if (a.__t === undefined) {
            a.__t = 0;
            a.pause();
          } else a.__t += dt;
          if (a.playState === "running") a.pause(); // started again by the app
          const end = a.effect?.getComputedTiming().endTime;
          if (Number.isFinite(end) && a.__t >= end) a.finish();
          else a.currentTime = a.__t;
        }
      }, dt)
      .catch(() => {});
}

const allowButton = (page) => page.locator("button", { hasText: /^Allow/ }).first();
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "ignore", "inherit"] });
const webp = (from, name, q = 88, more = []) => {
  const out = join(MEDIA, `${name}.webp`);
  written.add(`${name}.webp`);
  run("cwebp", ["-quiet", "-q", String(q), "-sharp_yuv", "-m", "6", ...more, from, "-o", out]);
  console.log(`  ${name}.webp ${(statSync(out).size / 1024) | 0} KB`);
};

// ── stills ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Pictures of the app: name, camera, scene, what to do first. */
const STILLS = [
  // On glass: four agents in their terminals, the question, and in the evening two finished ones and one still at work.
  { name: "glass-window", camera: { ...VIEWS.window, q: "" }, scene: "grid", glass: true, cuts: [
    { name: "glass-narrow", x: 252, y: 0, w: 908, h: 690 }, // without its sidebar, for a tablet
    { name: "glass-half", x: 0, y: 0, w: 708, h: 690 }, // its sidebar and its first two agents: the narrow window on /download/
  ] },
  { name: "glass-ask", camera: { ...VIEWS.window, dpr: 3 }, scene: "ask", crop: questionCard, inside: true, glass: true, clear: true },
  // For a phone: the four agents of that window in the app's own list there.
  { name: "glass-agents", camera: { ...VIEWS.phone, w: 360, h: 800 }, scene: "grid", go: "agents", crop: workingRows, glass: true, clear: true },
  // The phone in the evening, as glass: the pane the window of the start page ends as.
  { name: "glass-phone", camera: { ...VIEWS.phone, w: 393, h: 852 }, scene: "evening", crop: wholeScreen, glass: true, clear: true },
  // The question on the phone, in its chat (/security/), and the chat of the window (/changelog/).
  { name: "glass-question", camera: { ...VIEWS.phone, w: 393, h: 852 }, scene: "ask", go: { agent: "claude-house" }, crop: wholeScreen, glass: true, clear: true },
  { name: "glass-chat", camera: { ...VIEWS.window, dpr: 3 }, scene: "done", crop: firstPane, glass: true, clear: true },
  // The pane to start an agent in: all thirteen, as the app lists them.
  { name: "glass-next", camera: { view: "desk", w: 1160, h: 690, dpr: 3, q: "&split=44" }, scene: "next", crop: startPane, glass: true, clear: true },
];

/** For the start page, where the app stands as glass on a landscape: the window's ground is clear and its paper lets a little
    light through. The picture has no background; the page puts its own glass behind it (landing/landing.css). */
const GLASS = {
  light: "--na-paper: rgb(252 253 255 / 0.4) !important; --na-paper-field: rgb(255 255 255 / 0.5) !important; --na-paper-well: rgb(20 30 50 / 0.07) !important",
  dark: "--na-paper: rgb(12 14 22 / 0.34) !important; --na-paper-field: rgb(60 66 84 / 0.4) !important; --na-paper-well: rgb(0 0 0 / 0.3) !important",
};
const glassStyle = (look) => `:root, :root * { ${GLASS[look]}; ${look === "light" ? "--fg-label-secondary: rgb(48 53 66) !important; --color-dim: rgb(48 53 66) !important" : "--fg-label-secondary: rgb(206 212 226) !important; --color-dim: rgb(206 212 226) !important"} } ::placeholder { color: ${look === "light" ? "rgb(56 62 78)" : "rgb(206 212 226)"} !important; opacity: 1 !important } .na-dock::before, .cc-dock::before { display: none !important } .fg-composer__field.fg-material { background: ${look === "light" ? "rgb(255 255 255 / 0.55)" : "rgb(16 20 34 / 0.62)"} !important } html, body, #root, #root > div, .fg-app, .na-desk, .na-window { background: transparent !important } .na-wallpaper, .fg-app::before, .fg-app::after { display: none !important }`;

/** In the page: all of it. */
function wholeScreen() {
  return { x: 0, y: 0, width: innerWidth, height: innerHeight, radius: "0px" };
}

/** In the page (phone): the agents at work, their rows. */
function workingRows() {
  const rows = [...document.querySelectorAll("button, a, li, [role=button]")].filter((e) => /^(Idempotency keys|Refund edge|Document webhook|Webhook retries)/.test(e.textContent.trim()) && e.getBoundingClientRect().height > 40).map((e) => e.getBoundingClientRect());
  const y = Math.min(...rows.map((r) => r.y));
  return { x: 0, y, width: innerWidth, height: Math.max(...rows.map((r) => r.bottom)) - y, radius: "0px" };
}

/** In the page: everything that lies under the whole cut becomes clear, the question's own card as well: the glass of the page is its card. */
function clearGround({ x, y, width, height }) {
  for (const el of document.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    const edge = r.y <= y && r.height > 0 && r.height < height / 4; // the soft edge a phone's list scrolls under
    if (r.x > x + 2 || r.y > y + 2 || r.right < x + width - 2 || (r.bottom < y + height - 2 && !edge)) continue;
    el.setAttribute("data-clear", "");
    for (const [k, v] of [["background", "transparent"], ["box-shadow", "none"], ["backdrop-filter", "none"]]) el.style.setProperty(k, v, "important");
  }
}
/** (Its quiet words are a little stronger: they stand on tinted glass, not on paper.) */
const CLEAR = {
  light: "[data-clear]::before, [data-clear]::after { display: none !important } :root, :root * { --fg-label-secondary: rgb(58 63 76) !important; --color-dim: rgb(58 63 76) !important }",
  dark: "[data-clear]::before, [data-clear]::after { display: none !important } :root, :root * { --fg-label-secondary: rgb(196 202 216) !important; --color-dim: rgb(196 202 216) !important }",
};

/** In the page: the first pane of the project. */
function firstPane() {
  const el = [...document.querySelectorAll(".na-pane")].sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x)[0];
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, radius: getComputedStyle(el).borderRadius };
}

/** In the page: on glass every word has to be read over water, stone and sky. What is too pale (by day) or too dim (at night) for a contrast of
    4.5:1 on the frosted landscape goes on in its own colour until it is not. What has a solid ground of its own stays. */
function readable(look) {
  const dark = look === "dark";
  const goal = dark ? 0.66 : 0.045;
  const c = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  const read = (css) => {
    c.clearRect(0, 0, 1, 1);
    c.fillStyle = css;
    c.fillRect(0, 0, 1, 1);
    return [...c.getImageData(0, 0, 1, 1).data];
  };
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const solid = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) if (read(getComputedStyle(e).backgroundColor)[3] > 190) return true;
    return false;
  };
  const todo = [];
  for (const el of document.querySelectorAll("body *")) {
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    if (!own || solid(el)) continue;
    let [r, g, b] = read(getComputedStyle(el).color.replace(/\/ [\d.]+\)|, [\d.]+\)$/, (m) => (m.startsWith("/") ? ")" : m)));
    // (A colour stays a colour when it gets darker.)
    const top = Math.max(r, g, b);
    if (!dark && lum(r, g, b) > goal) [r, g, b] = [r, g, b].map((v) => Math.max(0, top - (top - v) * 1.5));
    for (let i = 0; i < 60 && (dark ? lum(r, g, b) < goal : lum(r, g, b) > goal); i++) [r, g, b] = [r, g, b].map((v) => (dark ? v + (255 - v) * 0.06 : v * 0.95));
    todo.push([el, `rgb(${[r, g, b].map(Math.round).join(" ")})`]);
  }
  for (const [el, colour] of todo) {
    el.style.setProperty("color", colour, "important");
    el.style.setProperty("-webkit-text-fill-color", colour, "important");
    for (let e = el; e && e !== document.body; e = e.parentElement) if (+getComputedStyle(e).opacity < 1 && +getComputedStyle(e).opacity > 0.25) e.style.setProperty("opacity", "1", "important");
  }
}

/** In the page: the pane with the list of agents. */
function startPane() {
  const el = document.querySelector(".na-launch").closest(".na-pane");
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, radius: getComputedStyle(el).borderRadius };
}

/** In the page: where the whole question card stands, with the field under it. */
function questionCard() {
  let el = [...document.querySelectorAll("button")].find((b) => /^Allow/.test(b.textContent.trim()));
  while (el && !(/wants to/.test(el.textContent) && el.querySelector("textarea, input[type=text], [contenteditable]"))) el = el.parentElement;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, radius: getComputedStyle(el).borderRadius };
}

async function stills(browser, base) {
  for (const s of STILLS)
    for (const look of LOOKS) {
      if (!on("stills", `${s.name}-${look}`)) continue;
      const page = await open(browser, base, s.camera, look, s.scene);
      if (s.go) await page.evaluate((to) => window.__naDemoFrame.navigate(to), s.go);
      await page.clock.runFor(1500);
      await settle(page);
      if (s.glass) {
        await page.addStyleTag({ content: glassStyle(look) });
        await settle(page);
        await page.evaluate(readable, look);
        // Where its papers lie: the page frosts the landscape there and nowhere else (site/landing/landing.css, --x --y --w --h).
        if (process.env.RECTS) console.log(await page.evaluate(() => [...document.querySelectorAll("*")].filter((e) => /rgba\(252, 253, 255|rgba\(12, 14, 22/.test(getComputedStyle(e).backgroundColor)).map((e) => { const r = e.getBoundingClientRect(); return `${e.className.toString().slice(0, 50)} ${r.x} ${r.y} ${r.width} ${r.height} r${getComputedStyle(e).borderRadius}`; }).join("\n")));
      }
      const png = join(TMP, `${s.name}.png`);
      const clip = s.crop && (await page.evaluate(s.crop));
      // Without its hairline, which would be a thick grey line so near: the page draws its own.
      if (s.inside) Object.assign(clip, { x: clip.x + 1, y: clip.y + 1, width: clip.width - 2, height: clip.height - 2, radius: `${parseFloat(clip.radius) - 1}px` });
      if (s.clear) {
        await page.addStyleTag({ content: CLEAR[look] });
        await page.evaluate(clearGround, clip);
        await settle(page);
      }
      if (clip) console.log(`  ${s.name}: ${clip.width} x ${clip.height}, corners ${clip.radius}`);
      await page.screenshot({ path: png, omitBackground: !!s.glass, clip: clip ? { x: clip.x, y: clip.y, width: clip.width, height: clip.height } : undefined });
      await page.context().close();
      webp(png, `${s.name}-${look}`, s.q);
      for (const c of s.cuts ?? []) webp(png, `${c.name}-${look}`, s.q, ["-crop", ...[c.x, c.y, c.w, c.h].map((n) => String(n * s.camera.dpr))]);
    }
}

// ── share cards ──────────────────────────────────────────────────────────────────────────────────────────────

/** 1200 x 630, by day: the top of a page itself, its name, words and window, without what is there to be pressed. */
const CARDS = [
  { out: "og.png", page: "" },
  { out: "og/download.png", page: "download/" },
  { out: "og/changelog.png", page: "changelog/", words: ["What’s new.", "Every release of NeuralAgent, in plain words."] },
  { out: "og/app.png", page: "security/", words: ["Your agents, <br>from your phone.", "One of them needs a yes? Give it from anywhere."] },
];
const CARD_CSS = `.bar nav, .bar .pill, .bar button, .bar details { display: none !important; }
  .bar { padding-block: 12px !important; } .bar__home { zoom: 1.35; }
  h1 { font-size: 68px !important; } .home h1 { font-size: 74px !important; }
  .lead { font-size: 26px !important; line-height: 1.35 !important; } .lead ~ * { display: none !important; }`;

async function cards(browser, base) {
  mkdirSync(join(WEB, "public/og"), { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: "light", reducedMotion: "reduce" });
  for (const c of CARDS) {
    if (!on("cards", c.out.replace(/^og\/|\.png$/g, ""))) continue;
    await page.goto(`${base}/${c.page}`);
    await page.addStyleTag({ content: CARD_CSS });
    await page.evaluate((words) => {
      if (!words) return;
      document.querySelector("h1").innerHTML = words[0];
      document.querySelector(".lead").textContent = words[1];
    }, c.words);
    await page.evaluate(() => dispatchEvent(new Event("resize")));
    await page.waitForTimeout(1800);
    const out = join(WEB, "public", c.out);
    await page.screenshot({ path: out });
    console.log(`  ${c.out} ${(statSync(out).size / 1024) | 0} KB`);
  }
  await page.close();
}

// ── run ──────────────────────────────────────────────────────────────────────────────────────────────────────

let vite;
let base = process.env.BASE;
if (!base) {
  // No reload in the middle of a film: this server does not watch the files.
  const { createServer } = await import(pathToFileURL(join(WEB, "node_modules/vite/dist/node/index.js")).href);
  vite = await createServer({ root: WEB, configFile: join(WEB, "vite.config.ts"), logLevel: "error", cacheDir: join(TMP, "vite"), server: { port: 5291, strictPort: true, hmr: false, watch: null } });
  await vite.listen();
  base = "http://localhost:5291";
}
const browser = await chromium.launch();
try {
  await stills(browser, base);
  await cards(browser, base);
} finally {
  await browser.close();
  await vite?.close();
}
if (!want.length) {
  const left = readdirSync(MEDIA).filter((f) => !written.has(f));
  if (left.length) console.log(`  not rendered by this script, so used by no page (delete them): ${left.join(", ")}`);
}
