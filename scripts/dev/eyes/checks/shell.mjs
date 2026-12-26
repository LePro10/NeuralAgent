// The window: start, the first time of every place, sidebar and narrow window, interface size, light and dark.
// "Arrive whole, move once" (D114): what was there stays until what comes is complete, in every single frame.
import { sleep } from "../../lib.mjs";

const FRONT = ".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind])";
/** Per frame: what is on screen, how many panes, and how many of them still wait for their content. */
export const PLACE = `const w = document.querySelector("${FRONT}"); if (w) { const p = [...w.querySelectorAll(".na-pane")]; return { at: w.dataset.wall, panes: p.length, waiting: p.filter((x) => x.querySelector("[data-loading]")).length, empty: p.filter((x) => !x.innerText.trim()).length }; } const s = [...document.querySelectorAll(".na-sheet, .na-welcome")].find((x) => x.checkVisibility()); return s ? { at: s.innerText.trim().split("\\n")[0], panes: 0, waiting: 0, empty: s.innerText.trim() ? 0 : 1, faint: Number(getComputedStyle(s).opacity) < 1 || !!s.closest("[style*=opacity]") } : { at: null };`;
/** From the click on, every frame shows the old place or the new one, each of them whole. */
export function wholeAllTheWay(t, seen, what) {
  t.ok(seen.length > 5, `${what}: nothing was seen`);
  t.equal(seen.filter((f) => !f.at).length, 0, `${what}: frames with nothing on screen`);
  t.equal(seen.filter((f) => f.waiting || f.empty || f.faint).length, 0, `${what}: frames with a place that is not finished`);
  const places = seen.map((f) => f.at).filter((a, i, l) => a !== l[i - 1]);
  t.ok(places.length === 2, `${what}: ${places.length} places on the way (${places.join(", ")})`);
}
export const rest = (e, t) => t.until(() => e.js(`return !document.querySelector(".fg-dialog, .fg-command, .fg-poured.is-out, .fg-toast") && !document.querySelector(".na-desk[data-sidebar-motion]")`), "something is left on the screen", 9000);
const side = (e) => e.js(`const a = document.querySelector(".fg-shell__sidebar").getBoundingClientRect(), p = document.querySelector(".na-desk__page").getBoundingClientRect(); return { left: Math.round(a.left), right: Math.round(a.right), page: Math.round(p.left), wide: Math.round(p.width), off: document.querySelector(".fg-shell__sidebar").inert };`);

/** Something that floats, in every frame: where its glass is, where its content is, how much of them there is. */
export const FLOAT = (box) => `const w = document.querySelector("${box}"); if (!w) return null; const r = w.getBoundingClientRect(), i = w.firstElementChild, c = [...i.children].find((x) => x.offsetWidth)?.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, glass: Number(getComputedStyle(w, "::before").opacity), content: Number(getComputedStyle(i).opacity), apart: c ? Math.max(Math.abs(c.x - r.x), Math.abs(c.y - r.y), Math.abs(c.width - r.width), Math.abs(c.height - r.height)) : 99, words: w.innerText.trim().length };`;
/** It comes up where it stands: glass and content as one, nothing smaller than nearly its size, whole at once. */
export function comesAsOne(t, seen, what) {
  const on = seen.filter((f) => f.glass > 0.02);
  t.ok(on.length > 3, `${what} did not come`);
  const end = on.at(-1);
  t.ok(on.every((f) => f.apart < 3), `${what}: content and glass were up to ${Math.round(Math.max(...on.map((f) => f.apart)))} px apart`);
  t.ok(on.every((f) => Math.abs(f.glass - f.content) < 0.05), `${what}: glass and content do not come together`);
  t.ok(on.every((f) => f.w > end.w * 0.95 && f.words > 0), `${what}: it was small or empty on the way`);
  t.ok(end.glass === 1 && end.content === 1, `${what}: it does not get there`);
}

export const cases = [
  {
    name: "start: the mark, then the window with everything in it",
    async run(e, t) {
      await e.click("wall");
      await sleep(900);
      await e.cmd({ cmd: "reload" });
      const seen = [];
      for (const end = Date.now() + 9000; Date.now() < end; await sleep(25)) {
        const f = await e.js(`const l = document.getElementById("na-launch"); return { mark: l ? (l.dataset.phase ?? "still") : "gone", ...(() => { ${PLACE} })() };`).catch(() => null);
        if (f) seen.push(f);
        if (f?.mark === "gone" && f.at) break;
      }
      const open = seen.filter((f) => f.mark === "out" || f.mark === "gone");
      t.ok(open.length, "the launch screen stays");
      t.equal(open.filter((f) => !f.at || f.waiting || f.empty).length, 0, "the launch screen lifts from an unfinished window");
      t.equal(open.at(-1).panes, 4, "panes after the start");
    },
  },
  {
    name: "the first visit to a workspace: the page that was there, then the whole wall",
    fresh: true,
    async run(e, t) {
      wholeAllTheWay(t, await t.frames(PLACE, () => e.click("wall"), 1500), "wall");
      wholeAllTheWay(t, await t.frames(PLACE, () => e.click("Applications"), 1800), "Applications (a chat and a terminal)");
      wholeAllTheWay(t, await t.frames(PLACE, () => e.click("wall"), 700), "wall, again");
    },
  },
  {
    name: "the first visit to Usage and Agents: no fade, no empty page",
    fresh: true,
    async run(e, t) {
      wholeAllTheWay(t, await t.frames(PLACE, () => e.click("Usage"), 900), "Usage");
      wholeAllTheWay(t, await t.frames(PLACE, () => e.click("Agents"), 900), "Agents");
      wholeAllTheWay(t, await t.frames(PLACE, () => e.click("Usage"), 700), "Usage, again");
    },
  },
  {
    name: "Settings comes up as one, the first time like the second, and leaves nothing behind",
    fresh: true,
    async run(e, t) {
      for (const time of ["first", "second"]) {
        const seen = await t.frames(`const f = (() => { ${FLOAT(".fg-dialog .fg-swell__window")} })(); return f && { ...f, row: Number(getComputedStyle(document.querySelector(".na-account")).opacity) };`, () => e.click("css=.na-account"), 900);
        comesAsOne(t, seen, `Settings, ${time} time`);
        t.ok(seen.every((f) => f.row === 1), `Settings, ${time} time: the row that opened it was gone from the sidebar`);
        if (time === "first") await e.key("escape");
        else await e.click("Close Settings");
        await rest(e, t);
      }
    },
  },
  {
    name: "the first menu: New agent opens with its rows, closes with Escape and by a click beside it",
    fresh: true,
    async run(e, t) {
      for (const close of [() => e.key("escape"), () => e.click("xy=700,700")]) {
        await e.click("New agent");
        await t.until(() => e.js(`const m = document.querySelector('.fg-poured.is-ready [role="menu"]'); return !!m && m.querySelectorAll('[role="menuitem"]').length >= 5 && !document.querySelector(".fg-poured.is-flying")`), "the menu does not open");
        const box = await e.js(`const m = document.querySelector('[role="menu"]').getBoundingClientRect(); return [m.left >= 0, m.top >= 0, m.right <= innerWidth, m.bottom <= innerHeight];`);
        t.ok(box.every(Boolean), "the menu reaches past the window");
        await close();
        await rest(e, t);
      }
    },
  },
  {
    name: "the first file pane has its list from the first frame",
    fresh: true,
    async run(e, t) {
      await e.click("landing-site");
      await sleep(1600);
      const seen = await t.frames(`const p = document.querySelector("${FRONT} .na-files"); return p ? { rows: p.querySelectorAll("[data-row]").length, blank: !!p.querySelector(".na-files__skeleton") } : null;`, () => e.click("Files"), 900);
      t.ok(seen.length > 5, "Files does not open");
      t.equal(seen.filter((f) => f.blank || !f.rows).length, 0, "frames of the file pane without its list");
      await e.click(`css=${FRONT} .na-files__head [aria-label^="Close"]`);
      await t.until(() => e.js(`return !document.querySelector("${FRONT} .na-files")`), "the file pane does not close");
    },
  },
  {
    name: "sidebar away: who needs you is said in the toolbar, one click leads there, the window's buttons stay free",
    async run(e, t) {
      await e.click("wall");
      await sleep(500);
      await e.key("cmd+b");
      await t.until(async () => (await side(e)).off, "cmd+B does not hide the sidebar");
      await rest(e, t);
      const title = await e.js(`return document.querySelector(".na-bar__title").getBoundingClientRect().left`);
      t.ok(title > 120, `the title stands at ${title} px, under the window's buttons`);
      await e.click("css=.na-needs");
      await t.until(() => e.js(`return document.querySelector("${FRONT}")?.innerText.includes("rm -rf dist")`), "the capsule does not lead to the agent that asks");
      await e.click("Show sidebar");
      await t.until(async () => (await side(e)).left === 0, "the toggle does not bring the sidebar back");
      t.ok(await e.js(`return !document.querySelector(".na-needs")`), "the capsule stays beside the sidebar");
      await rest(e, t);
    },
  },
  {
    name: "a narrow window stays a Mac window: the sidebar comes over the page, which does not move",
    size: [1000, 650],
    async run(e, t) {
      await e.click("css=.fg-shell__toggle").catch(() => {});
      await sleep(400);
      if (!(await side(e)).off) await e.key("escape");
      await t.until(async () => (await side(e)).off, "the sidebar does not go");
      const page = await side(e);
      t.equal([page.page, page.wide], [0, 1000], "the page does not have the whole window");
      const ways = { Escape: () => e.key("escape"), "a click beside it": () => e.click("xy=800,640"), "the toggle": () => e.click("Hide sidebar"), "picking a page": () => e.click("Usage"), "picking a workspace": () => e.click("wall") };
      for (const [what, close] of Object.entries(ways)) {
        const seen = await t.frames(`return Math.round(document.querySelector(".na-desk__page").getBoundingClientRect().left)`, () => e.click("Show sidebar"), 500);
        t.ok(seen.every((x) => x === 0), "the page moved with the sidebar");
        t.equal((await side(e)).left, 0, "the sidebar is not where it belongs");
        await close();
        await t.until(async () => (await side(e)).off && (await side(e)).right <= 0, `${what} does not put the sidebar away`);
      }
      t.ok(await e.js(`return document.querySelector("${FRONT}")?.querySelectorAll(".na-pane").length === 4`), "the workspace that was picked is not there");
    },
  },
  {
    name: "the smallest window at the largest interface size: the same window, nothing past its edge",
    size: [760, 600],
    async run(e, t) {
      for (let i = 0; i < 5; i++) await e.key("cmd+=");
      await t.until(() => e.js("return innerWidth < 520"), "cmd+= does not make the interface larger");
      await sleep(600);
      const shape = () => e.js(`return { desk: !!document.querySelector(".na-desk"), wide: document.documentElement.scrollWidth <= innerWidth + 1, tools: [...document.querySelectorAll(".fg-shell__header button")].filter((b) => b.checkVisibility()).every((b) => b.getBoundingClientRect().right <= innerWidth) };`);
      t.equal(await shape(), { desk: true, tools: true, wide: true }, "the window");
      await e.click("Show sidebar");
      await sleep(400);
      const s = await side(e);
      t.ok(s.left === 0 && s.right < 300, `the sidebar stands at ${s.left} to ${s.right}`);
      await e.key("cmd+,");
      await t.until(() => e.js(`const d = document.querySelector('.fg-dialog [role="dialog"]')?.getBoundingClientRect(); return d && d.left >= 0 && d.right <= innerWidth && d.bottom <= innerHeight`), "Settings does not fit");
      await e.key("escape");
      await rest(e, t);
      await e.key("cmd+0");
      await t.until(() => e.js("return innerWidth === 760"), "cmd+0 does not go back");
      await rest(e, t);
    },
  },
  {
    name: "light and dark change in one cut",
    async run(e, t) {
      await e.click("wall");
      await sleep(500);
      const seen = await t.frames(`return { light: document.documentElement.dataset.appearance === "light", ink: getComputedStyle(document.querySelector(".na-side__words")).color, running: document.getAnimations().filter((a) => a instanceof CSSTransition && /color/.test(a.transitionProperty)).length };`, () => e.appearance("light"), 1500);
      await e.appearance("dark");
      const light = seen.filter((f) => f.light);
      t.ok(light.length > 2, `it does not get light (${seen.length} frames, ${light.length} of them light)`);
      t.equal(new Set(light.map((f) => f.ink)).size, 1, "colours of one name on the way");
      t.equal(Math.max(...light.map((f) => f.running)), 0, "colours that run from one to the other");
    },
  },
];
