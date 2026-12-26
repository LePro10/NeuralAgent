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

/** Where the parts of a picture are, in points of the app: the page plays its moments with these numbers (landing/Landing.tsx). */
const parts = (name, numbers) => {
  const file = join(MEDIA, `${name}.json`);
  // (Day and night each write their part: what is there stays.)
  const list = { ...(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}), ...Object.fromEntries(Object.entries(numbers).map(([k, v]) => [k, typeof v === "number" ? +v.toFixed(2) : v])) };
  writeFileSync(file, `${JSON.stringify(list)}\n`);
  written.add(`${name}.json`);
  console.log(`  ${name}: ${JSON.stringify(list)}`);
};

/** The colour at a place of a finished picture (shares of its width and height). */
const colour = (file, x, y) => {
  const ppm = execFileSync("dwebp", ["-quiet", "-ppm", file, "-o", "-"], { maxBuffer: 1 << 28 });
  const [head, w, h] = /^P6\s(\d+) (\d+)\s255\s/.exec(ppm.subarray(0, 40).toString("latin1"));
  const at = head.length + 3 * (Math.round(h * y) * w + Math.round(w * x));
  return `rgb(${[...ppm.subarray(at, at + 3)].join(" ")})`;
};

/** A part of the app, drawn `scale` times its size: the page is laid out as always, only this part is painted. */
async function near(page, { x, y, width, height }, scale, png) {
  const { data } = await (await page.context().newCDPSession(page)).send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, clip: { x, y, width, height, scale } });
  writeFileSync(png, Buffer.from(data, "base64"));
}

const allowButton = (page) => page.locator("button", { hasText: /^Allow/ }).first();
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "ignore", "inherit"] });
const webp = (from, name, q = 88, more = []) => {
  const out = join(MEDIA, `${name}.webp`);
  written.add(`${name}.webp`);
  run("cwebp", ["-quiet", "-q", String(q), "-sharp_yuv", "-m", "6", ...more, from, "-o", out]);
  console.log(`  ${name}.webp ${(statSync(out).size / 1024) | 0} KB`);
};

async function film(browser, base, camera, look) {
  const name = `film-${camera}-${look}`;
  const dir = join(TMP, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const page = await open(browser, base, VIEWS[camera], look, "work");
  const world = (fn, ...a) => page.evaluate(([fn, a]) => window.__naDemoFrame.world[fn](...a), [fn, a]);
  await page.screenshot({ path: join(dir, "start.png") });
  await page.evaluate(() => window.__naDemoFrame.world.clock.resume());

  const phone = camera === "phone";
  const cues = [
    [STORY.ask, () => world("cue", "ask")],
    [STORY.touch, () => phone && touch(page, "in")],
    [STORY.allow, () => phone && touch(page, "press")],
    // The window hears it from the phone, at the moment the finger lifts.
    [STORY.allow + 0.12, async () => (phone ? (await touch(page, "lift"), await allowButton(page).dispatchEvent("click")) : world("answer", "claude-house", true, "phone"))],
    [STORY.phones, () => world("cue", "phones")],
    [STORY.dark, () => world("cue", "dark")],
  ];
  const cdp = await page.context().newCDPSession(page);
  const total = Math.round(STORY.end * FPS);
  const list = [];
  for (let i = 0; i < total; i++) {
    while (cues.length && i / FPS >= cues[0][0]) await cues.shift()[1]();
    await step(page, 1000 / FPS);
    if (moves(i / FPS) || i % 3 === 0) {
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 97, optimizeForSpeed: true, clip: { x: 0, y: 0, width: VIEWS[camera].w, height: VIEWS[camera].h, scale: VIEWS[camera].dpr } });
      const file = `${String(i).padStart(4, "0")}.jpg`;
      writeFileSync(join(dir, file), Buffer.from(data, "base64"));
      list.push([file, i]);
    }
  }
  // Every picture stands until the next one.
  writeFileSync(join(dir, "list.txt"), list.map(([file, i], k) => `file '${file}'\nduration ${(((list[k + 1]?.[1] ?? total) - i) / FPS).toFixed(5)}`).join("\n") + `\nfile '${list.at(-1)[0]}'\n`);
  await page.screenshot({ path: join(dir, "end.png") });
  await page.context().close();
  const out = join(MEDIA, `${name}.mp4`);
  written.add(`${name}.mp4`);
  // The colours are named on both sides (JPEG is BT.601, a film BT.709): the film must not differ from the pictures around it.
  run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(dir, "list.txt"), "-t", String(STORY.end), "-vf", "fps=60,scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos+accurate_rnd+full_chroma_int:in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-tune", "animation", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "-an", out]);
  console.log(`  ${name}.mp4 ${(statSync(out).size / 1024) | 0} KB`);
  webp(join(dir, "start.png"), `${camera}-start-${look}`);
  webp(join(dir, "end.png"), `${camera}-end-${look}`);
  rmSync(dir, { recursive: true, force: true });
}

/** The visitor's finger, drawn over the phone: it comes, presses Allow and goes. */
async function touch(page, act) {
  const b = await allowButton(page).boundingBox().catch(() => null);
  await page.evaluate(
    ([act, x, y]) => {
      let el = document.getElementById("na-touch");
      if (!el) {
        el = Object.assign(document.createElement("div"), { id: "na-touch" });
        el.style.cssText = "position:fixed;left:0;top:0;width:46px;height:46px;margin:-23px;border-radius:50%;z-index:99999;pointer-events:none;background:rgb(110 110 118 / .42);box-shadow:inset 0 0 0 1.5px rgb(255 255 255 / .6), 0 3px 10px rgb(0 0 0 / .22)";
        document.body.append(el);
      }
      if (act === "in") {
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        el.animate([{ opacity: 0, transform: "translate(64px, 110px)" }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: "none" }], { duration: 760, easing: "cubic-bezier(.3,0,.15,1)", fill: "both" });
      } else if (act === "press") el.animate([{ transform: "scale(1)" }, { transform: "scale(.78)" }], { duration: 110, easing: "ease-out", fill: "both" });
      else el.animate([{ opacity: 1, transform: "scale(.78)" }, { opacity: 0, transform: "scale(1.15)" }], { duration: 320, easing: "ease-out", fill: "both" });
    },
    [act, b ? b.x + b.width * 0.84 : 0, b ? b.y + b.height * 0.72 : 0],
  );
}

// ── stills ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Pictures of the app besides the film: name, camera, scene, what to do first. */
const STILLS = [
  // The question itself, on the phone.
  { name: "chat-ask", camera: { view: "phone", w: 360, h: 780, dpr: 3, q: "" }, scene: "ask", go: { agent: "claude-house" } },
  // The question card of the window by itself (the security page).
  { name: "ask-card", camera: { ...VIEWS.window, dpr: 3 }, scene: "ask", crop: questionCard },
  // The project on the phone: what the agents changed.
  { name: "phone-files", camera: VIEWS.phone, scene: "review" },
  // Four agents side by side in their terminals.
  { name: "grid", camera: { ...VIEWS.window, q: "" }, scene: "grid" },
  // The pane to start an agent in, with all 13; and the same with every row lit, for the light that walks down the list.
  { name: "next", camera: { view: "desk", w: 1160, h: 690, dpr: 3.2, q: "&split=44" }, scene: "next", crop: startPane, also: everyRowLit },
  // The question about an address with a foreign letter, in a pane and in a narrow one (for a phone); and that letter without its mark.
  { name: "letter", camera: { view: "desk", w: 1120, h: 690, dpr: 2, q: "&split=52" }, scene: "letter", crop: questionCard, inside: true, scale: 7, q: 86, also: plainLetter },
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
  { name: "letter-narrow", camera: { view: "desk", w: 1120, h: 690, dpr: 2, q: "&split=44" }, scene: "letter", crop: questionCard, inside: true, scale: 3.2, also: plainLetter },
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

/** `<name>-lit`: the list with each row as it looks when it is the lit one, row by row at its own place. Afterwards none is lit, as when another pane has the keyboard. */
async function everyRowLit(page, clip, name) {
  const at = { x: clip.x, y: clip.y, width: clip.width, height: clip.height };
  const rows = page.locator(".na-picks__row");
  const shots = [];
  for (let i = 0; i < (await rows.count()); i++) {
    await rows.nth(i).focus();
    await settle(page);
    const r = await rows.nth(i).boundingBox();
    const pct = (n, of) => (100 * n) / of;
    shots.push({ t: pct(r.y - clip.y, clip.height), l: pct(r.x - clip.x, clip.width), w: pct(r.width, clip.width), h: pct(r.height, clip.height), src: `data:image/png;base64,${(await page.screenshot({ clip: at })).toString("base64")}` });
  }
  await page.addStyleTag({ content: ".na-picks__row { background: none !important }" });
  await settle(page);
  const [first, second] = [await rows.nth(0).boundingBox(), await rows.nth(1).boundingBox()];
  if (name.endsWith("light")) parts("next", { w: clip.width, h: clip.height, "row-x": first.x - clip.x, "row-y": first.y - clip.y, "row-w": first.width, "row-h": first.height, step: second.y - first.y, round: parseFloat(await rows.nth(0).evaluate((e) => getComputedStyle(e).borderRadius)) });
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: Math.round(clip.width), height: Math.round(clip.height) });
  await sheet.setContent(`<body style="margin:0">${shots.map((s) => `<img src="${s.src}" style="position:absolute;inset:0;width:100%;height:100%;clip-path:inset(${s.t}% ${100 - s.l - s.w}% ${100 - s.t - s.h}% ${s.l}%)">`).join("")}`);
  const png = join(TMP, `${name}-lit.png`);
  await sheet.screenshot({ path: png });
  webp(png, `${name.replace(/-(light|dark)$/, "-lit-$1")}`, 86);
}

/** `<name>-i`: the odd letter as it looks without the mark, which takes a little room of its own. */
async function plainLetter(page, clip, name) {
  const box = (sel) => page.locator(sel).first().boundingBox();
  const mark = await box(".na-exact mark");
  const text = await page.evaluate(() => {
    const line = document.createRange();
    line.selectNodeContents(document.querySelector(".fg-ask__input code"));
    return (({ x, width, height }) => ({ x, width, height }))(line.getBoundingClientRect());
  });
  if (text.height > 24) throw new Error("the command must stand in one line");
  await page.addStyleTag({ content: ".na-exact mark { all: unset !important }" });
  await settle(page);
  const bare = await box(".na-exact mark");
  if (name.endsWith("light"))
    parts(name.replace(/-light$/, ""), { w: clip.width, h: clip.height, round: parseFloat(clip.radius), "text-x": text.x - clip.x, "text-end": text.x + text.width - clip.x, "mark-x": mark.x - clip.x, "mark-y": mark.y - clip.y, "mark-w": mark.width, "mark-h": mark.height, advance: bare.width });
  const png = join(TMP, `${name}-i.png`);
  await near(page, { x: bare.x, y: mark.y, width: bare.width, height: mark.height }, 8, png);
  webp(png, name.replace(/-(light|dark)$/, "-i-$1"), 90);
}

/** In the page: where the whole question card stands, with the field under it. */
function questionCard() {
  let el = [...document.querySelectorAll("button")].find((b) => /^Allow/.test(b.textContent.trim()));
  while (el && !(/wants to/.test(el.textContent) && el.querySelector("textarea, input[type=text], [contenteditable]"))) el = el.parentElement;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, radius: getComputedStyle(el).borderRadius };
}

/** Where "house-noon" begins: a little left of the cut between day and night. */
const NOON = 0.4;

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
      // (`also` takes more pictures of the same moment and may put the page into another state first.)
      if (s.name === "next") await s.also(page, clip, `${s.name}-${look}`);
      if (s.scale) await near(page, clip, s.scale, png);
      else await page.screenshot({ path: png, omitBackground: !!s.glass, clip: clip ? { x: clip.x, y: clip.y, width: clip.width, height: clip.height } : undefined });
      if (s.also && s.name !== "next") await s.also(page, clip, `${s.name}-${look}`);
      await page.context().close();
      webp(png, `${s.name}-${look}`, s.q);
      for (const c of s.cuts ?? []) webp(png, `${c.name}-${look}`, s.q, ["-crop", ...[c.x, c.y, c.w, c.h].map((n) => String(n * s.camera.dpr))]);
      // The ground of the command, as it is in the finished picture: right of the mark's line, where nothing stands.
      if (s.also === plainLetter) parts(s.name, { [`well-${look}`]: colour(join(MEDIA, `${s.name}-${look}.webp`), (clip.width - 30) / clip.width, 65 / clip.height) });
    }
  // The site the agents worked on.
  for (const h of [
    { name: "house-split", url: "?split", w: 1280, h: 760, dpr: 2, q: 84 },
    { name: "house-split-medium", url: "?split", w: 860, h: 600, dpr: 2, q: 84 },
    { name: "house-split-narrow", url: "?split", w: 560, h: 700, dpr: 2.5, q: 82 },
    // The right half once more by day: evening comes over it.
    { name: "house-noon", url: "", w: 1280, h: 760, dpr: 2, q: 80, half: true },
    { name: "house-noon-medium", url: "", w: 860, h: 600, dpr: 2, q: 80, half: true },
    { name: "house-noon-narrow", url: "", w: 560, h: 700, dpr: 2.5, q: 78, half: true },
  ]) {
    if (!on("stills", h.name)) continue;
    const ctx = await browser.newContext({ viewport: { width: h.w, height: h.h }, deviceScaleFactor: h.dpr, isMobile: h.w < 500 });
    const page = await ctx.newPage();
    if (h.w < 500) await (await ctx.newCDPSession(page)).send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 48, bottom: 28 } });
    await page.goto(`${base}/demo/house/index.html${h.url}`);
    await page.waitForTimeout(1500);
    const png = join(TMP, `${h.name}.png`);
    await page.screenshot({ path: png, clip: h.half ? { x: h.w * NOON, y: 0, width: h.w * (1 - NOON), height: h.h } : undefined });
    await ctx.close();
    webp(png, h.name, h.q);
  }
}

// ── share cards ──────────────────────────────────────────────────────────────────────────────────────────────

/** 1200 x 630, by day: the site's own words, window and phone (taken from the start page), only placed anew. */
const CARDS = [
  { out: "og.png", lines: ["Give them the work.", "Go outside."], window: "window-start-light", phone: "phone-start-light" },
  { out: "og/download.png", lines: ["Download", "NeuralAgent."], window: "window-end-light", phone: "phone-end-light" },
  { out: "og/changelog.png", lines: ["What is new", "in NeuralAgent."], window: "grid-light" },
  { out: "og/app.png", lines: ["Your agents,", "from your phone."], phone: "chat-ask-light" },
];

async function cards(browser, base) {
  mkdirSync(join(WEB, "public/og"), { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, colorScheme: "light", reducedMotion: "reduce" });
  for (const c of CARDS) {
    if (!on("cards", c.out.replace(/^og\/|\.png$/g, ""))) continue;
    await page.goto(base);
    await page.waitForTimeout(1500);
    await page.evaluate(async (c) => {
      const take = (sel, name) => {
        if (!name) return null;
        const el = document.querySelector(sel).cloneNode(true);
        el.className = sel.slice(1);
        const img = Object.assign(new Image(), { src: `/src/site/media/${name}.webp` });
        el.querySelector("picture").replaceWith(img);
        el.querySelectorAll("video, .rest").forEach((e) => e.remove());
        return el;
      };
      const win = take(".win", c.window);
      const phone = take(".phone", c.phone);
      const say = document.createElement("h1");
      say.innerHTML = c.lines.join("<br>");
      const name = document.querySelector(".bar__home").cloneNode(true);
      document.body.replaceChildren(...[win, phone, name, say].filter(Boolean));
      document.body.style.cssText = "position:relative;width:1200px;height:630px;overflow:hidden";
      name.style.cssText = "position:absolute;left:64px;top:50px;display:flex;align-items:center;gap:11px;font:600 25px var(--sans);letter-spacing:-.022em;color:var(--ink)";
      say.style.cssText = "position:absolute;left:62px;top:104px;font-size:74px;line-height:1.02;letter-spacing:-.042em;white-space:nowrap";
      if (win) win.style.cssText = `position:absolute;left:64px;top:300px;width:${phone ? 960 : 1072}px`;
      if (phone) phone.style.cssText = `position:absolute;right:64px;top:37px;width:270px`;
      await Promise.all([...document.images].map((i) => i.decode()));
    }, c);
    await page.waitForTimeout(300);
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
  for (const camera of Object.keys(VIEWS)) for (const look of LOOKS) if (on("film", `film-${camera}-${look}`)) await film(browser, base, camera, look);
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
