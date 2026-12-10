// The macOS window buttons over the sidebar head (W10), checked without a real window.
//
//   node scripts/dev/shot.mjs desk-lights [sys] --devices desk
//
// The browser has no window buttons, so the scene sets `data-lights` (what the Tauri build sets on
// macOS) and draws three 14 px dots where AppKit puts them for the `trafficLightPosition` in
// apps/desktop/src-tauri/tauri.conf.json. Measured on macOS with tao's inset: the close button's
// centre is (x + 7, y − 2), the next ones 23 px further right. `sys` also drops `corner-shape`,
// as the system WebKit of the app does not have it (round corners at scale 1).
// It prints the geometry: dots, the sidebar panel's corner, the brand row, the collapsed toolbar.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "../lib.mjs";

const win = JSON.parse(readFileSync(join(ROOT, "apps/desktop/src-tauri/tauri.conf.json"), "utf8"))
  .app.windows[0];
const at = win.trafficLightPosition;
const centre = at ? { x: at.x + 7, y: at.y - 2 } : { x: 16, y: 16 };
const dots = [0, 1, 2].map((i) => ({ x: centre.x + i * 23, y: centre.y }));

export default async ({ p, sleep, shot, args }) => {
  await sleep(2500);
  await p.evaluate(({ dots, sys }) => {
    document.querySelector(".na-desk")?.setAttribute("data-lights", "");
    if (sys) {
      const s = document.createElement("style");
      s.textContent = ":root{--fg-corner-shape:round!important;--fg-corner-scale:1!important}";
      document.head.append(s);
    }
    const colours = ["#ff5f57", "#febc2e", "#28c840"]; // token-ok (macOS's own button colours)
    for (const [i, d] of dots.entries()) {
      const e = document.createElement("i");
      e.className = "na-test-light";
      e.style.cssText = `position:fixed;z-index:99999;left:${d.x - 7}px;top:${d.y - 7}px;width:14px;height:14px;border-radius:50%;background:${colours[i]};box-shadow:inset 0 0 0 .5px rgb(0 0 0 / .2);pointer-events:none`; // token-ok
      document.body.append(e);
    }
  }, { dots, sys: args.includes("sys") });
  await sleep(400);
  const measure = () =>
    p.evaluate(() => {
      const box = (s) => {
        const e = document.querySelector(s);
        if (!e) return null;
        const r = e.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      };
      const panel = document.querySelector(".fg-shell__sidebar-panel");
      return {
        panel: box(".fg-shell__sidebar-panel"),
        radius: panel && getComputedStyle(panel).borderTopLeftRadius,
        shape: panel && getComputedStyle(panel).getPropertyValue("corner-shape"),
        mark: box(".na-side__brand svg, .na-side__brand img"),
        brand: box(".na-side__brand"),
        search: box(".na-side__search"),
        lights: box(".na-bar__lights"),
        toggle: box(".fg-shell__toggle"),
      };
    });
  console.log("lights", JSON.stringify({ config: at ?? null, dots }));
  console.log("open", JSON.stringify(await measure()));
  await shot("head", { clip: { x: 0, y: 0, width: 330, height: 150 } });
  const toggle = p.locator(".fg-shell__toggle").first();
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  await sleep(900);
  console.log("collapsed", JSON.stringify(await measure()));
  await shot("collapsed", { clip: { x: 0, y: 0, width: 330, height: 150 } });
  if (await toggle.isVisible().catch(() => false)) await toggle.click();
  await sleep(600);
};
