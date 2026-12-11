// Generates the four 1200x630 share cards (apps/web/public/og.png, og/download.png, og/changelog.png, og/app.png) from the real
// app posters in apps/web/public/demo, set on the site's light ground in the system fonts. Run from the repo root:
//   node scripts/site-og.mjs      (run it in the release routine after the posters changed)
// Needs playwright-core (already a root dev dependency) and a Chromium. The copy lives in CARDS below: keep it in step with the
// hero headline and the page titles.
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync, statSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = process.env.REPO_ROOT || resolve(dirname(new URL(import.meta.url).pathname), "..");
const WEB = resolve(ROOT, "apps/web");
const MIME = { webp: "image/webp" };
// Posters go in as data URLs, so the card renders the same wherever the temp file sits.
const url = (p) => `data:${MIME[p.split(".").pop()]};base64,${readFileSync(resolve(WEB, p)).toString("base64")}`;

const CARDS = [
  { out: "public/og.png", l1: "Many agents.", l2: "One calm place.", poster: "public/demo/desk-hero-light.webp", kind: "desk" },
  { out: "public/og/download.png", l1: "Download NeuralAgent.", l2: "Free and open source.", poster: "public/demo/desk-agents-light.webp", kind: "desk" },
  { out: "public/og/changelog.png", l1: "What is new", l2: "in NeuralAgent.", poster: "public/demo/desk-files-light.webp", kind: "desk" },
  { out: "public/og/app.png", l1: "Your agents,", l2: "from any screen.", poster: "public/demo/phone-hero-light.webp", kind: "phone" },
];

// The card is the page in light: the kit's window colour, ink, the accent pane of the mark, system fonts (SF on a Mac), and a
// poster of the real app (light scheme) cropped from the top left.
const html = (c) => `<!doctype html><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; overflow: hidden; position: relative; background: #f4f5f8; color: #1d1d1f; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif; }
.wash { position: absolute; inset: 0; background: radial-gradient(60% 80% at 100% 0%, rgba(120,190,235,.35), transparent 70%), radial-gradient(50% 70% at 70% 110%, rgba(255,160,120,.22), transparent 70%); }
.brand { position: absolute; left: 72px; top: 64px; display: flex; align-items: center; gap: 14px; font-size: 28px; font-weight: 600; letter-spacing: -0.02em; }
.brand svg { width: 36px; height: 36px; }
.h { position: absolute; left: 72px; top: 196px; width: 560px; font-size: 80px; line-height: 1.02; font-weight: 650; letter-spacing: -0.045em; }
.h span { display: block; }
.url { position: absolute; left: 72px; bottom: 58px; font: 500 24px/1 ui-monospace, "SF Mono", Menlo, monospace; color: #6e6e73; }
.shot { position: absolute; border-radius: 20px; overflow: hidden; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.08), 0 30px 70px rgba(30,40,70,.28); }
.shot img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: top left; }
.desk .shot { left: 650px; top: 150px; width: 760px; height: 475px; }
.phone .shot { left: 790px; top: 64px; width: 290px; height: 628px; border-radius: 38px; }
.phone .shot2 { left: 1110px; top: 150px; }
</style>
<div class="wash"></div>
<div class="brand"><svg viewBox="0 0 64 64" fill="#1d1d1f"><rect x="8" y="8" width="10" height="48" rx="3"/><rect x="46" y="8" width="10" height="48" rx="3"/><rect x="20" y="9" width="12" height="14" rx="3"/><rect x="26" y="25" width="12" height="14" rx="3" fill="#0a6fdf"/><rect x="32" y="41" width="12" height="14" rx="3"/></svg>NeuralAgent</div>
<div class="h"><span>${c.l1}</span><span>${c.l2}</span></div>
<div class="url">agent.neuralhub.dev</div>
<div class="${c.kind}"><div class="shot"><img src="${url(c.poster)}"></div>${c.kind === "phone" ? `<div class="shot shot2"><img src="${url("public/demo/phone-agents-light.webp")}"></div>` : ""}</div>`;

const br = await chromium.launch();
const p = await br.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const c of CARDS) {
  const out = resolve(WEB, c.out);
  mkdirSync(dirname(out), { recursive: true });
  const tmp = resolve(tmpdir(), "na-og-card.html");
  writeFileSync(tmp, html(c));
  await p.goto(pathToFileURL(tmp).href);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(300);
  await p.screenshot({ path: out, type: "png" });
  rmSync(tmp);
  console.log(c.out, Math.round(statSync(out).size / 1024) + " KB");
}
await br.close();
