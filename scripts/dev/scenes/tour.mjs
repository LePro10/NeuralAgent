// The welcome tour and "What's new" (components/tour, lib/tours.ts, lib/whatsNew.ts).
// Usage: node scripts/dev/shot.mjs tour <case> --devices small,desk --schemes dark,light
// Cases (one per run; each starts from a fresh browser profile = a first run):
//   first     first start: the tour waits for a workspace (desktop) / the tab bar (phone), then
//             every step, Back, Next; ends with Esc. Then: a second start shows nothing.
//   outside   first start, the tour ends by a click outside; desktop also checks that the
//             spotlight follows the sidebar (window 1200 → 1000 px wide tucks it away).
//   empty     first start on a computer without workspaces (start the test daemon for it with
//             `env.mjs up --home /tmp/na-rd-t2 --port <same> --no-vite` and pass `--home /tmp/na-rd-t2`):
//             welcome screen, no tour; a workspace added from the daemon and opened, then the tour.
//   news      update 0.6.0 → 0.7.0 (has New): What's new, then "Show me" runs the tour.
//   bugfix    update 0.7.0 → 0.7.1 (only Fixed): nothing, recorded quietly.
//   offline   update 0.6.0 → 0.7.0 with the notes out of reach: nothing, nothing recorded; the
//             next start with notes shows them.
//   replay    Settings → About → "Take the tour again" (desktop dialog / phone Settings tab).
//   offer     update offer (0.8.0) over the open Settings dialog (desktop), sheet (phone).
//   reduced   first start with reduced motion.
//   skipdone  Skip on the first step, then (fresh) every step and Done; prints the record each time.
//   current   "What's new in 0.7.0" (sidebar version / Settings → About), service still on 0.6.0.
//   web       web remote: a newer build, the toast's "What's new", the offer with Reload.
//   sizes     desktop window 900 and 1920 px wide (the narrow one starts with the sidebar tucked away).
// Prints `warn:` lines for console warnings (Fluid Goo's dev warnings) and the record it left.
import { mkdirSync, readFileSync } from "node:fs";
import { parseChangelog } from "../../changelog.mjs";

const SEEN = "neuralagent.seen";

/** The real CHANGELOG.md with "Unreleased" as 0.7.0 and a fix-only 0.7.1 on top, as a data: URL. */
function changelogUrl() {
  const all = parseChangelog(readFileSync(new URL("../../../CHANGELOG.md", import.meta.url), "utf8"));
  const versions = all.map((e) => (e.unreleased ? { ...e, version: "0.7.0", date: "2026-12-10", unreleased: false } : e));
  versions.unshift({ version: "0.7.1", date: "2026-12-12", unreleased: false, summary: "", groups: [{ title: "Fixed", items: ["The tour no longer waits after a window turns narrow."] }] });
  return `data:application/json;base64,${Buffer.from(JSON.stringify({ versions })).toString("base64")}`;
}

export default async ({ p, shot, tap, sleep, phone, args, req }) => {
  const kase = args[0] ?? "first";
  const warns = [];
  p.on("console", (m) => (m.type() === "warning" || m.type() === "error") && warns.push(`${m.type()}: ${m.text().slice(0, 220)}`));
  p.on("pageerror", (e) => warns.push(`pageerror: ${e.message.slice(0, 220)}`));
  const dev = await p.evaluate(() => sessionStorage.getItem("na.devParams"));
  const base = p.url().split("#")[0];
  /** A fresh start with these fake versions (and, before it, this record of what was seen and other keys). */
  const start = async (hash, seen, keys = {}) => {
    // No record and no other keys: a true first run (this browser never saw the app).
    if (seen === undefined && !Object.keys(keys).length) await p.evaluate(() => localStorage.clear());
    await p.evaluate(([k, v]) => (v === undefined ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v))), [SEEN, seen]);
    await p.evaluate((kv) => Object.entries(kv).forEach(([k, v]) => localStorage.setItem(k, v)), keys);
    await p.goto("about:blank");
    await p.goto(`${base}#${dev}${hash}`);
    await sleep(3200);
  };
  const record = () => p.evaluate((k) => localStorage.getItem(k), SEEN);
  const note = p.locator(".fg-tour__panel");
  const tourUp = () => note.isVisible().catch(() => false);
  const say = async (label) => console.log(`${label}: tour ${(await tourUp()) ? "up" : "down"}; ${(await note.textContent().catch(() => "")).slice(0, 90)}`);
  const button = (name) => note.getByRole("button", { name, exact: true });
  const openWorkspace = async () => {
    if (phone) return;
    // A workspace with a Claude agent in it (the seed's product-docs), else the first one.
    const rows = p.locator('[data-tour="workspaces"] li button');
    // A narrow window keeps the sidebar tucked away: bring it out like a person would.
    if (!(await rows.first().isVisible())) {
      await p.locator(".na-desk button[aria-controls]").first().click();
      await sleep(700);
    }
    const named = rows.filter({ hasText: args[1] ?? "product-docs" });
    await ((await named.count()) ? named.first() : rows.first()).click();
    await sleep(3000);
  };
  /** The tour targets in the page and whether they can be seen. */
  const dump = () =>
    p.evaluate(() =>
      [...document.querySelectorAll("[data-tour]")]
        .map((e) => `${e.getAttribute("data-tour")}${e.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false ? "(hidden)" : ""}`)
        .join(" "),
    );
  /** How far the spotlight is from the target it should frame (px, the largest edge gap beyond the padding). */
  const aim = (sel) =>
    p.evaluate((sel) => {
      const hole = document.querySelector(".fg-tour__hole")?.getBoundingClientRect();
      const el = [...document.querySelectorAll(sel)].find((e) => e.getBoundingClientRect().width > 0)?.getBoundingClientRect();
      if (!hole || !el) return "no hole or target";
      return Math.round(Math.max(Math.abs(hole.left + 6 - el.left), Math.abs(hole.top + 6 - el.top), Math.abs(hole.right - 6 - el.right), Math.abs(hole.bottom - 6 - el.bottom)));
    }, sel);
  const steps = async (prefix) => {
    for (let i = 1; i <= 6 && (await tourUp()); i++) {
      await sleep(700);
      await say(`${prefix} step ${i}`);
      await shot(`${prefix}-${i}`);
      const next = button("Next");
      if (!(await next.isVisible().catch(() => false))) break;
      await tap(next);
      // Reduced motion: the spotlight is at its next target at once (no pour).
      if (kase === "reduced") {
        await sleep(60);
        const target = await p.evaluate(() => document.querySelector(".fg-tour__panel h2")?.textContent);
        console.log(`  60 ms after Next (${target}): hole size`, await p.evaluate(() => {
          const r = document.querySelector(".fg-tour__hole")?.getBoundingClientRect();
          return r && `${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}`;
        }));
      }
    }
  };
  const app = "&app=0.7.0&update=";
  const notes = `&changelog=${encodeURIComponent(changelogUrl())}`;

  if (kase === "first" || kase === "reduced") {
    if (kase === "reduced") await p.emulateMedia({ reducedMotion: "reduce" });
    await start(app);
    await say("after start");
    await shot("0-start");
    console.log("targets before:", await dump());
    await openWorkspace();
    await say("workspace open");
    console.log("targets:", await dump());
    await steps("1");
    // Back from the last step, then Esc.
    await tap(button("Back"));
    await sleep(800);
    await say("back");
    await shot("2-back");
    await p.keyboard.press("Escape");
    await sleep(800);
    await say("after esc");
    console.log("record", await record());
    await p.reload();
    await sleep(4000);
    await openWorkspace();
    await say("second start");
  } else if (kase === "sizes") {
    // Desktop window at 900 (sidebar tucked away: the tour brings it out and back) and 1920 px.
    for (const width of phone ? [] : [900, 1920]) {
      await p.setViewportSize({ width, height: width === 900 ? 700 : 1080 });
      await start(app);
      await openWorkspace();
      if (width === 900) {
        // Picking a workspace tucks the narrow window's sidebar away again.
        await sleep(400);
      }
      await steps(`w${width}`);
      await p.keyboard.press("Escape");
      await sleep(900);
      console.log(`${width}: after the tour, sidebar`, await p.evaluate(() => document.querySelector(".na-desk button[aria-controls]")?.getAttribute("aria-expanded")));
      await shot(`w${width}-after`);
    }
  } else if (kase === "outside") {
    if (!phone) await p.setViewportSize({ width: 1200, height: 800 });
    await start(app);
    await openWorkspace();
    await sleep(800);
    await say("tour");
    if (!phone) {
      // Spotlight on the sidebar, then the window turns narrow: the sidebar tucks away and the
      // tour brings it back; on the next step it follows the page while the sidebar leaves.
      await shot("1-wide");
      await p.setViewportSize({ width: 1000, height: 800 });
      await sleep(1600);
      await shot("2-narrow");
      await tap(button("Next"));
      await sleep(1400);
      await shot("3-next");
      await p.setViewportSize({ width: 1400, height: 800 });
      await sleep(1200);
      await shot("4-wide-again");
      console.log("aim at New agent, wide:", await aim('[data-tour="new-agent"]'));
      // The sidebar tucked away mid-step (its shortcut): the spotlight follows the page.
      const toggle = () => p.evaluate(() => document.querySelector('.na-desk button[aria-controls]')?.click());
      await toggle();
      await sleep(120);
      console.log("aim while the sidebar leaves:", await aim('[data-tour="new-agent"]'));
      await shot("4b-sidebar-leaving");
      await sleep(900);
      console.log("aim after:", await aim('[data-tour="new-agent"]'));
      await shot("4c-sidebar-gone");
      await toggle();
      await sleep(1000);
      console.log("aim after it came back:", await aim('[data-tour="new-agent"]'));
    }
    // A click on the dimmed page, away from the note.
    await p.mouse.click(phone ? 40 : 700, phone ? 400 : 500);
    await sleep(900);
    await say("after click outside");
    await shot("5-after");
    console.log("record", await record());
  } else if (kase === "empty") {
    await start(app);
    await say("welcome screen");
    await shot("1-welcome");
    // The app closes before a workspace exists: the next start still owes the tour.
    console.log("record after the first start", await record());
    await p.reload();
    await sleep(3500);
    await say("second start, still no workspace");
    mkdirSync("/tmp/na-rd-t2-proj", { recursive: true });
    await req("workspace_add", { path: "/tmp/na-rd-t2-proj", name: "first-project" }).catch((e) => console.log("add:", e.message));
    await sleep(1500);
    await say("workspace added (not open)");
    await p.locator('[data-tour="workspaces"] li button').first().click();
    await sleep(3200);
    await say("workspace open");
    await shot("2-tour");
  } else if (kase === "news") {
    // Someone who used 0.6.0 (no record yet, an older key) starts 0.7.0: What's new, with the
    // welcome tour as "Show me".
    await start(app + notes, undefined, { "na-usage-notice": "1" });
    await sleep(800);
    await shot("1-whatsnew");
    const dlg = p.getByRole("dialog").filter({ hasText: "What’s new" }).first();
    console.log("whatsnew shown:", await dlg.isVisible().catch(() => false));
    const scroller = dlg.locator(".fg-dialog__body, .fg-drawer__body").first();
    await scroller.evaluate((e) => e.scrollTo(0, e.scrollHeight)).catch(() => {});
    await sleep(500);
    await shot("1-whatsnew-end");
    await tap(p.getByRole("button", { name: "Show me", exact: true }).first());
    await sleep(2600);
    await say("after show me");
    await shot("2-tour");
    await steps("3");
    await p.keyboard.press("Escape");
    await sleep(600);
    console.log("record", await record());
  } else if (kase === "news-plain") {
    // A record from 0.6.0 and an update with features but no tour of its own: notes and Done.
    await start(app + notes, { version: "0.6.0", tours: ["welcome"] });
    await sleep(800);
    await shot("1-whatsnew");
    await tap(p.getByRole("button", { name: "Done", exact: true }).first());
    await sleep(900);
    console.log("dialogs open:", await p.locator('[aria-modal="true"]').count());
    console.log("record", await record());
  } else if (kase === "skipdone") {
    // Skip on the first step; a fresh first run, then every step to Done.
    await start(app);
    await openWorkspace();
    await tap(button("Skip"));
    await sleep(800);
    await say("after skip");
    console.log("record after skip", await record());
    await start(app);
    await openWorkspace();
    for (let i = 0; i < 6 && (await button("Next").isVisible().catch(() => false)); i++) {
      await tap(button("Next"));
      await sleep(500);
    }
    await tap(button("Done"));
    await sleep(800);
    await say("after done");
    console.log("record after done", await record());
    await shot("1-after-done");
  } else if (kase === "current") {
    // "What's new in 0.7.0" for the running version (sidebar version label; Settings → About on the
    // phone), with a background service still on 0.6.0.
    await start("&app=0.7.0&service=0.6.0" + notes, { version: "0.7.0", tours: ["welcome"] });
    if (phone) {
      await tap(p.locator('nav a[href="#/settings"]').first());
      await sleep(1200);
      const about = p.getByRole("button", { name: /^About/ }).first();
      await about.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await tap(about);
      await sleep(1200);
      const row = p.getByRole("button", { name: /^What.s new in/ }).first();
      await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await tap(row);
    } else {
      // The version under the account at the foot of the sidebar.
      await p.locator(".na-version").first().click();
    }
    await sleep(1500);
    console.log("dialogs:", await p.locator('[aria-modal="true"]').evaluateAll((els) => els.map((e) => (e.textContent ?? "").slice(0, 50))));
    await shot("1-current");
  } else if (kase === "web") {
    // Web remote: a newer build is deployed; the toast's "What's new" opens the offer with Reload.
    await start("&web=1&app=0.7.0&update=0.8.0" + notes, { version: "0.7.0", tours: ["welcome"] });
    await sleep(3000);
    const fromToast = p.getByRole("button", { name: "What's new", exact: true }).first();
    if (await fromToast.isVisible().catch(() => false)) await tap(fromToast);
    else console.log("no toast");
    await sleep(1500);
    console.log("dialogs:", await p.locator('[aria-modal="true"]').evaluateAll((els) => els.map((e) => (e.textContent ?? "").slice(0, 60))));
    await shot("1-web-offer");
  } else if (kase === "bugfix") {
    await start("&app=0.7.1&update=" + notes, { version: "0.7.0", tours: ["welcome"] });
    await sleep(1500);
    await say("bug-fix update");
    console.log("dialogs open:", await p.locator('[aria-modal="true"]').count());
    await shot("1-nothing");
    console.log("record", await record());
  } else if (kase === "offline") {
    // Someone who used 0.6.0 (no record yet) starts 0.7.0 while the notes are out of reach.
    await start(app + "&changelog=" + encodeURIComponent("http://127.0.0.1:9/changelog.json"), undefined, { "na-usage-notice": "1" });
    await sleep(1500);
    console.log("offline dialogs open:", await p.locator('[aria-modal="true"]').count());
    console.log("offline record", await record());
    await shot("1-offline");
    // Next start, online: the news come, with the welcome tour as "Show me".
    await p.goto("about:blank");
    await p.goto(`${base}#${dev}${app}${notes}`);
    await sleep(4000);
    console.log("online dialogs open:", await p.locator('[aria-modal="true"]').count(), "show me:", await p.getByRole("button", { name: "Show me", exact: true }).count());
    await shot("2-online");
  } else if (kase === "replay") {
    await start(app, { version: "0.7.0", tours: ["welcome"] });
    await openWorkspace();
    if (phone) {
      await tap(p.locator('nav a[href="#/settings"]').first());
      await sleep(1200);
      const about = p.getByRole("button", { name: /^About/ }).first();
      await about.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await tap(about);
    } else {
      await p.locator('[aria-label$=", settings"]').first().click();
      await sleep(1200);
      await p.getByRole("button", { name: /^About/ }).first().click();
    }
    await sleep(1200);
    const row = p.getByRole("button", { name: /^Take the tour again/ }).first();
    await row.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await shot("1-about");
    await tap(row);
    await sleep(2600);
    await say("replay");
    await shot("2-tour");
  } else if (kase === "offer") {
    await start("&app=0.7.0&update=0.8.0" + notes, { version: "0.7.0", tours: ["welcome"] });
    if (!phone) {
      // Settings first, then the update offer opens by itself over it (first check after 4 s).
      await p.locator('[aria-label$=", settings"]').first().click();
      await sleep(4500);
    } else await sleep(4500);
    await shot("1-offer");
    console.log("dialogs:", await p.locator('[role="dialog"], [role="alertdialog"]').evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") ?? e.textContent ?? "").slice(0, 40))));
    // A click inside the update dialog must not close Settings underneath.
    const upd = p.getByRole("dialog").filter({ hasText: "is ready" }).first();
    if (await upd.isVisible().catch(() => false)) {
      await upd.locator("p, h2").first().click();
      await sleep(400);
      await tap(p.getByRole("button", { name: "Install now", exact: true }).first());
      await sleep(600);
      await shot("2-installing");
      await sleep(1600);
      await shot("3-failed");
      await tap(p.getByRole("button", { name: "Later", exact: true }).first());
      await sleep(900);
      await shot("4-after-later");
      console.log("settings still open:", await p.locator(".na-settings").isVisible().catch(() => false));
    } else console.log("no update dialog");
  }
  for (const w of [...new Set(warns)].slice(0, 12)) console.log("warn:", w);
};
