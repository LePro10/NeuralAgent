// Toasts (packages/ui overlays/Toast.tsx, styles/toasts.css): the one toast stack, where it sits on
// the desktop (top trailing, under the toolbar) and the phone (under the bar), and the one-time
// anonymous-usage notice (lib/usageNotice.ts), which must never cover a control.
// Places: `agents`, `workspace`, `files` (phone sizes: the search row sits under the toaster),
// `collapsed` (desktop, sidebar tucked away: the usual place or nothing) and `first` (a true first
// start: the notice waits for the welcome tour). A waiting notice must show once the page is calm. Prints how many stacks are mounted (must
// be 1), whether the notice is up and what is under it (must be nothing).
// Seed first (env.mjs up --seed).
// Usage: node scripts/dev/shot.mjs toasts [agents|workspace|files|collapsed|first]
import { readFileSync } from "node:fs";
import { join } from "node:path";

const probe = () => {
  const r = (el) => (el ? (({ x, y, width, height }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(width), h: Math.round(height) }))(el.getBoundingClientRect()) : null);
  const toast = document.querySelector(".fg-toast:not(.is-behind)");
  const box = r(toast);
  const control = "button, a[href], input, textarea, select, [role=button], [role=tab], [role=menuitem], [role=toolbar], .na-pane__head";
  const under = [];
  if (box) {
    for (const [x, y] of [[box.x + 8, box.y + 8], [box.x + box.w - 8, box.y + 8], [box.x + box.w / 2, box.y + box.h / 2], [box.x + 8, box.y + box.h - 8], [box.x + box.w - 8, box.y + box.h - 8]]) {
      const hit = document.elementsFromPoint(x, y).find((e) => !e.closest(".fg-toaster"));
      const c = hit?.closest(control);
      if (c) under.push((c.getAttribute("aria-label") || c.textContent || c.tagName).trim().slice(0, 40));
    }
  }
  const tour = [...document.querySelectorAll(".fg-tour__panel")].some((e) => e.getClientRects().length > 0);
  const place = document.documentElement.hasAttribute("data-na-notice") ? "sidebar" : "usual";
  return { toasters: document.querySelectorAll(".fg-toaster").length, notice: !!toast, place, tour, under };
};

export default async ({ p, shot, sleep, phone, home, args }) => {
  const where = args[0] ?? "agents";
  const { W } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  const warnings = [];
  p.on("console", (m) => m.type() === "warning" && warnings.push(m.text().slice(0, 140)));
  await sleep(1500);
  // The notice comes once, 8 s after the first start that knows the setting: forget that it came.
  // `first` forgets everything (a true first start: the welcome tour comes up on the workspace).
  await p.evaluate(
    ({ where, ws }) => {
      if (where === "first") localStorage.clear();
      localStorage.removeItem("na-usage-notice");
      if (where !== "workspace") return;
      const key = "neuralagent.ui";
      const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
      cur.state = { ...cur.state, workspace: ws };
      localStorage.setItem(key, JSON.stringify(cur));
    },
    { where, ws: W["customer-portal-redesign-2026"] },
  );
  if (where === "first") {
    // As a fresh browser profile loads it (the way scenes/tour.mjs starts a first run).
    const dev = await p.evaluate(() => sessionStorage.getItem("na.devParams"));
    const base = p.url().split("#")[0];
    await p.goto("about:blank");
    await p.goto(`${base}#${dev}&app=0.7.0&update=`);
    await sleep(3200);
  } else {
    await p.reload();
    await sleep(1500);
  }
  if (where === "files") await p.evaluate((ws) => (location.hash = `#/files/${ws}`), W["api-server"]);
  // A first start: the welcome tour comes up when a workspace is opened (as a person does).
  if (where === "first" && !phone) {
    await p.locator('[data-tour="workspaces"] li button', { hasText: "product-docs" }).first().click().catch((e) => console.log(`toasts: no workspace row (${e.message.split("\n")[0]})`));
    await sleep(2500);
    console.log(`toasts: desk first, tour ${JSON.stringify(await p.evaluate(probe))}`);
  }
  if (where === "collapsed" && !phone) await p.getByRole("button", { name: /sidebar/i }).first().click().catch((e) => console.log(`toasts: no sidebar toggle (${e.message.split("\n")[0]})`));
  await sleep(9000);
  await shot(`01-${where}`);
  console.log(`toasts: ${phone ? "phone" : "desk"} ${where} ${JSON.stringify(await p.evaluate(probe))}`);
  if (warnings.length) console.log(`toasts: warnings ${warnings.join(" | ")}`);
  if (where === "first") {
    // End the tour: the waiting notice comes up within a few seconds.
    const panel = p.locator(".fg-tour__panel");
    const skip = panel.getByRole("button", { name: /Skip|Done|Close/ }).first();
    await ((await skip.count()) ? skip.click() : p.keyboard.press("Escape")).catch(() => {});
    await sleep(6500);
    await shot("02-first-after-tour");
    console.log(`toasts: desk first after the tour ${JSON.stringify(await p.evaluate(probe))}`);
    return;
  }
  if (where === "agents" || where === "collapsed") return;
  // Leave for calmer pages: the waiting notice comes up on the first one with room (it retries
  // every 5 s and stays 12 s).
  const pages = phone ? [["home", () => p.evaluate(() => (location.hash = "#/"))]] : [
    ["agents", () => p.locator(".fg-nav__item", { hasText: /^Agents/ }).first().click()],
    ["usage", () => p.locator(".fg-nav__item", { hasText: /^Usage/ }).first().click()],
  ];
  for (const [name, open] of pages) {
    await open().catch((e) => console.log(`toasts: no ${name} (${e.message.split("\n")[0]})`));
    await sleep(6500);
    await shot(`02-${where}-then-${name}`);
    console.log(`toasts: ${phone ? "phone" : "desk"} ${where} then ${name} ${JSON.stringify(await p.evaluate(probe))}`);
  }
};
