#!/usr/bin/env node
// Stills of the live demo: WebP images of the real app for the website (the landing's story, /features/, /demo/, share cards).
// Starts nothing: pass the URL of a running Vite dev server (or a static server of the built site) that serves /demo/.
//
//   node scripts/site-posters.mjs http://localhost:5291
//   node scripts/site-posters.mjs http://localhost:5291 --only desk-ask,phone-list
//
// Run it again after every change of the app's look. It writes
//   apps/web/public/demo/{desk,slim,phone,short}-<name>-{light,dark}.webp   the stills (list: SHOTS below)
//   apps/web/src/site/story/targets.gen.json                     where the named things are in them (pane, Allow, menu, ...),
//                                                                in fractions of the picture: the pages place on those
// The scenes are seeded, the browser clock is fixed and the world stands still (`hold=1`), so one checkout gives the same
// stills, and a live frame that starts with the same scene continues exactly from its still.
// Everything is found by the app's own names (`data-tour`, roles, button labels). A target that is gone fails the run with
// its name: fix the selector in TARGETS (or in demo/acts.ts), nothing else.
//
// Needs playwright-core with Chromium. Uses `cwebp` when installed (brew install webp), else Chromium's encoder.
// Keep the disk in mind: screenshots stay in memory, nothing is written but the WebP files.

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

const args = process.argv.slice(2);
const flag = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const base = args.find((a, i) => !a.startsWith("--") && !(args[i - 1] ?? "").startsWith("--"));
if (!base) {
  console.error("usage: node scripts/site-posters.mjs <vite-url> [--out dir] [--only a,b] [--max-kb 190] [--max-kb-phone 80] [--seed 7]");
  process.exit(2);
}
const out = resolve(flag("out", join(root, "apps/web/public/demo")));
const only = flag("only", "")
  .split(",")
  .filter(Boolean);
const maxKbDesk = Number(flag("max-kb", "190"));
const maxKbSlim = 120;
const maxKbPhone = Number(flag("max-kb-phone", "80"));
const seed = flag("seed", "7");
const NOW = new Date("2026-10-31T10:24:00+01:00");

const RETRY = "src/routes/webhooks.ts";
/** Desk = the app at its real size in the landing's stage; slim = the small window whose first pane is as wide as a phone (the
 * stage on a phone moves along it); phone = the phone app; short = the same on a low screen (what a real phone shows of it on the page). `act` runs in the frame (DemoFrame.act). */
const VIEW = { desk: { width: 1080, height: 675, dpr: 2.5 }, slim: { width: 900, height: 520, dpr: 2.5, split: 40 }, phone: { width: 360, height: 740, dpr: 2.5 }, short: { width: 360, height: 540, dpr: 2.5 } };
/** name -> scene, where to go first, what to press, which targets to measure. */
const BASE = [
  { name: "desk-work", scene: "work", targets: ["claude", "new-agent"] },
  { name: "desk-menu", scene: "work", act: "new-agent", targets: ["menu", "new-agent"] },
  { name: "desk-ask", scene: "ask", targets: ["claude", "allow", "prompt"] },
  { name: "desk-answered", scene: "answered", targets: ["claude"] },
  { name: "desk-review", scene: "review", act: { diff: RETRY }, targets: ["sheet"] },
  { name: "desk-agents", scene: "agents", targets: [] },
  { name: "desk-files", scene: "files", targets: [] },
  { name: "slim-work", scene: "work", targets: ["claude"] },
  { name: "slim-menu", scene: "work", act: "new-agent", targets: ["menu", "new-agent"] },
  { name: "slim-ask", scene: "ask", targets: ["claude", "allow"] },
  { name: "slim-answered", scene: "answered", targets: ["claude"] },
  { name: "phone-work", scene: "work", to: "agents", targets: [] },
  { name: "phone-list", scene: "ask", to: "agents", targets: ["allow"] },
  { name: "phone-ask", scene: "ask", to: { agent: "claude-billing" }, targets: ["allow", "prompt"] },
  { name: "phone-answered", scene: "answered", to: { agent: "claude-billing" }, targets: [] },
  { name: "phone-review", scene: "review", to: { agent: "claude-billing" }, act: { diff: RETRY }, targets: [] },
  { name: "short-ask", scene: "ask", to: { agent: "claude-billing" }, targets: ["allow"] },
  { name: "short-answered", scene: "answered", to: { agent: "claude-billing" }, targets: [] },
  { name: "short-review", scene: "review", to: { agent: "claude-billing" }, act: { diff: RETRY }, targets: [] },
];
/** How a target is found in the app (runs in the page). */
const TARGETS = {
  claude: () => document.querySelector('[data-tour="pane"]'),
  "new-agent": () => document.querySelector('[data-tour="new-agent"]'),
  // "Allow", with or without a key hint behind it ("Allow ↵"), never "Allow always".
  allow: () => [...document.querySelectorAll("button")].find((b) => /^Allow(?![\s]*[a-z])/i.test(b.textContent.trim()) && b.getClientRects().length),
  /** The whole question: the nearest box around Allow that also says who asks. */
  prompt: () => {
    let el = [...document.querySelectorAll("button")].find((b) => /^Allow(?![\s]*[a-z])/i.test(b.textContent.trim()) && b.getClientRects().length);
    while (el && !/wants to/.test(el.textContent)) el = el.parentElement;
    return el;
  },
  menu: () => document.querySelector('[role="menu"]'),
  sheet: () => document.querySelector('[role="dialog"]'),
};
const SHOTS = BASE.flatMap((b) => ["light", "dark"].map((scheme) => ({ ...b, view: b.name.split("-")[0], scheme, id: b.name, name: `${b.name}-${scheme}` })));

let chromium;
try {
  ({ chromium } = await import("playwright-core"));
} catch {
  console.error("playwright-core is missing: run `pnpm install` at the repo root.");
  process.exit(1);
}

const hasCwebp = spawnSync("cwebp", ["-version"], { encoding: "utf8" }).status === 0;

let encodes = 0;
/** Encode PNG bytes to WebP below `maxKb`: lower the quality, then the size, until it fits. */
async function encode(png, page, maxKb) {
  const tmp = join(tmpdir(), `na-poster-${process.pid}-${(encodes += 1)}`);
  mkdirSync(tmp, { recursive: true });
  const src = join(tmp, "in.png");
  const dst = join(tmp, "out.webp");
  writeFileSync(src, png);
  try {
    if (hasCwebp) {
      const run = (q, scale) => {
        const a = ["-quiet", "-q", String(q), "-m", "6", "-sharp_yuv"];
        if (scale < 1) a.push("-resize", String(Math.round(png.readUInt32BE(16) * scale)), "0");
        const r = spawnSync("cwebp", [...a, src, "-o", dst], { encoding: "utf8" });
        if (r.status !== 0) throw new Error(`cwebp failed: ${r.stderr}`);
        return readFileSync(dst);
      };
      // Quality first at full size, then smaller pictures at a middling quality.
      for (const [q, scale] of [[86, 1], [80, 1], [74, 1], [68, 1], [62, 1], [56, 1], [50, 1], [56, 0.9], [56, 0.8], [56, 0.7]]) {
        const data = run(q, scale);
        if (data.length <= maxKb * 1024) return { data, q, scale };
      }
      return { data: run(50, 0.6), q: 50, scale: 0.6 };
    }
    // No cwebp: let Chromium do it.
    const b64 = Buffer.from(png).toString("base64");
    const res = await page.evaluate(
      async ({ b64, maxBytes }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        let best = null;
        for (const q of [0.86, 0.78, 0.7, 0.62, 0.54, 0.46]) {
          const c = document.createElement("canvas");
          c.width = img.naturalWidth;
          c.height = img.naturalHeight;
          c.getContext("2d").drawImage(img, 0, 0);
          const blob = await new Promise((r) => c.toBlob(r, "image/webp", q));
          best = { q, buf: new Uint8Array(await blob.arrayBuffer()) };
          if (best.buf.length <= maxBytes) break;
        }
        return { q: best.q, data: Array.from(best.buf) };
      },
      { b64, maxBytes: maxKb * 1024 },
    );
    return { data: Buffer.from(res.data), q: res.q, scale: 1 };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const rects = {};
let failed = 0;

async function shoot(shot) {
  const v = VIEW[shot.view];
  const phone = shot.view === "phone" || shot.view === "short";
  const ctx = await browser.newContext({
    viewport: { width: v.width, height: v.height },
    deviceScaleFactor: v.dpr,
    isMobile: phone,
    hasTouch: phone,
    colorScheme: shot.scheme,
    reducedMotion: "reduce",
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/ReadPixels|GPU stall/.test(m.text()) && errors.push(m.text()));
  try {
    await page.clock.setFixedTime(NOW);
    await page.goto(`${base.replace(/\/$/, "")}/demo/?embed=1&view=${phone ? "phone" : shot.view}&scene=${shot.scene}&seed=${seed}&hold=1&split=${v.split ?? ""}&traffic=0&edge=alerts&appearance=${shot.scheme}`, { waitUntil: "load" });
    await page.waitForFunction(() => window.__naDemoFrame, null, { timeout: 30000 });
    await page.evaluate(() => window.__naDemoFrame.ready);
    if (shot.to) await page.evaluate((to) => window.__naDemoFrame.navigate(to), shot.to);
    // The app's own launch layer and its first layout.
    await page.waitForFunction(() => ((l) => !l || l.dataset.phase === "gone")(document.getElementById("na-launch")), null, { timeout: 15000 });
    await page.waitForTimeout(1600);
    if (shot.targets.includes("allow") && shot.name.includes("-ask")) await page.evaluate(() => window.__naDemoFrame.act("ask"));
    if (shot.act && !(await page.evaluate((a) => window.__naDemoFrame.act(a), shot.act))) throw new Error(`act ${JSON.stringify(shot.act)}: not on screen (demo/acts.ts)`);
    await page.evaluate(() => document.fonts?.ready);
    await page.waitForTimeout(shot.act ? 1500 : 700);
    for (const t of shot.targets) {
      const r = await page.evaluate(`((el) => { if (!el) return null; const r = el.getBoundingClientRect(); return [r.x / innerWidth, r.y / innerHeight, r.width / innerWidth, r.height / innerHeight].map((n) => Math.round(n * 1e4) / 1e4); })((${TARGETS[t]})())`);
      if (!r) throw new Error(`target "${t}" is not on screen (TARGETS in this script)`);
      if (shot.scheme === "light") (rects[shot.id] ??= {})[t] = r;
    }
    const png = await page.screenshot({ type: "png" });
    const maxKb = { desk: maxKbDesk, slim: maxKbSlim, phone: maxKbPhone, short: maxKbPhone }[shot.view];
    const enc = await encode(png, page, maxKb);
    writeFileSync(join(out, `${shot.name}.webp`), enc.data);
    const big = enc.data.length > maxKb * 1024;
    if (big) failed++;
    console.log(`${shot.name.padEnd(22)} ${(enc.data.length / 1024).toFixed(1).padStart(6)} kB  q${enc.q}${enc.scale < 1 ? ` x${enc.scale.toFixed(1)}` : ""}${big ? "  TOO BIG" : ""}${errors.length ? `  errors: ${errors.slice(0, 3).join(" | ").slice(0, 300)}` : ""}`);
  } catch (e) {
    failed++;
    console.error(`${shot.name}: ${e.message}`);
  } finally {
    await ctx.close();
  }
}

try {
  // Two at a time: the whole set in about a minute without filling the machine.
  const todo = SHOTS.filter((s) => !only.length || only.some((o) => s.name === o || s.id === o));
  await Promise.all([0, 1].map(async () => { for (let s; (s = todo.shift()); ) await shoot(s); }));
} finally {
  await browser.close();
}
const gen = join(root, "apps/web/src/site/story/targets.gen.json");
mkdirSync(dirname(gen), { recursive: true });
let known = {};
try { known = JSON.parse(readFileSync(gen, "utf8")); } catch { /* first run */ }
const next = Object.fromEntries(BASE.map((b) => [b.name, rects[b.name] ?? known[b.name] ?? {}]));
writeFileSync(gen, `{\n${Object.entries(next).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")}\n}\n`);
process.exit(failed ? 1 : 0);
