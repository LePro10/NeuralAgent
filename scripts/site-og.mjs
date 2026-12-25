// Generates the four 1200x630 share cards (apps/web/public/og.png, og/download.png, og/changelog.png, og/app.png) from the real
// app stills in apps/web/public/demo, on the site's lake in the system fonts. Run from the repo root:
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
  { out: "public/og.png", l1: "Run your coding agents", l2: "side by side.", stills: ["desk-work"] },
  { out: "public/og/download.png", l1: "Download NeuralAgent.", l2: "", stills: ["desk-agents"] },
  { out: "public/og/changelog.png", l1: "What is new", l2: "in NeuralAgent.", stills: ["desk-review"] },
  { out: "public/og/app.png", l1: "Your agents,", l2: "from your phone.", stills: ["phone-list", "phone-ask"] },
];

// The card is the page's first screen: the lake at dawn, the words in the sky, the app standing in front (light scheme).
const html = (c) => {
  const phone = c.stills[0].startsWith("phone");
  return `<!doctype html><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; overflow: hidden; position: relative; background: url(${url("public/lake/wide-light.webp")}) center 30% / cover; color: #1d1d1f; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif; }
.h { position: absolute; left: 72px; top: ${phone ? 200 : 46}px; font-size: ${phone ? 60 : 68}px; line-height: 1.05; font-weight: 600; letter-spacing: -0.04em; white-space: nowrap; }
.h span { display: ${phone ? "block" : "inline"}; }
.brand { position: absolute; left: 72px; top: ${phone ? 350 : 130}px; font-size: 28px; letter-spacing: -0.015em; }
.shot { position: absolute; overflow: hidden; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.12), 0 30px 70px -10px rgba(8,16,32,.45); }
.shot img { display: block; width: 100%; }
.desk .shot { left: 72px; top: 196px; width: 1056px; border-radius: 20px; }
.phone .shot { top: 60px; width: 270px; border-radius: 33px; left: 876px; box-shadow: 0 0 0 6px #111, 0 30px 70px -10px rgba(4,10,24,.6); }
.phone .shot + .shot { left: 566px; top: 130px; }
</style>
<div class="h"><span>${c.l1}</span> <span>${c.l2}</span></div>
<div class="brand">NeuralAgent, agent.neuralhub.dev</div>
<div class="${phone ? "phone" : "desk"}">${c.stills.map((n) => `<div class="shot"><img src="${url(`public/demo/${n}-light.webp`)}"></div>`).join("")}</div>`;
};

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
