// The window: start, the first time of every place, sidebar and narrow window, interface size, light and dark.
// "Arrive whole, move once" (D114): what was there stays until what comes is complete, in every single frame.
import { appendFileSync, readFileSync } from "node:fs";
import { connect, sleep } from "../../lib.mjs";
import { go } from "./panes.mjs";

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
export const rest = (e, t) => t.until(() => e.js(`return !document.querySelector(".fg-dialog, .fg-command, .fg-poured.is-out, .fg-toast") && !document.querySelector(".na-desk[data-slides]")`), "something is left on the screen", 9000);
const side = (e) => e.js(`const a = document.querySelector(".fg-shell__sidebar").getBoundingClientRect(), p = document.querySelector(".na-desk__page").getBoundingClientRect(); return { left: Math.round(a.left), right: Math.round(a.right), page: Math.round(p.left), wide: Math.round(p.width), off: document.querySelector(".fg-shell__sidebar").inert };`);

/** Something that floats, in every frame: how far its glass, its window and its content are apart, how much of it there is. */
export const FLOAT = (root) => `const w = document.querySelector("${root} :is(.fg-swell__window, .fg-poured__window)"); if (!w) return null;
  const box = (x) => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; };
  // (glass that is not needed now waits far outside the window)
  const glass = [...w.parentElement.querySelectorAll(".fg-swell__piece, .fg-poured__body, .fg-poured__frost")].map(box).filter((r) => r[3] > 0 && r[0] > -2000);
  const at = box(w), hull = [0, 1, 2, 3].map((i) => Math[i < 2 ? "min" : "max"](...glass.map((r) => r[i]))), inside = [...w.firstElementChild.children].find((x) => x.offsetWidth);
  const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  return { x: at[0], y: at[1], w: at[2] - at[0], tall: at[3] - at[1], h: w.offsetHeight, show: Number(getComputedStyle(w).opacity), glass: glass.length ? far(at, hull) : null, wide: inside ? Math.abs(box(inside)[2] - at[2]) : 99, words: w.innerText.trim().length };`;
/** How a dialog leaves: the middle and the width of it when it still stood, and when it was last seen. */
export async function leaves(e, t, act) {
  const seen = (await t.frames(FLOAT(".fg-dialog"), act, 900)).filter((f) => f && f.show > 0.15);
  const at = (f) => ({ x: Math.round(f.x + f.w / 2), y: Math.round(f.y + f.tall / 2), w: Math.round(f.w) });
  return { from: at(seen[0]), to: at(seen.at(-1)) };
}
/** It closes where it stands: what it came from is about to go. */
export const inPlace = ({ from, to }) => Math.hypot(from.x - to.x, from.y - to.y) < 40 && to.w > from.w * 0.8;
/** One body: glass and content are one box in every frame, its words are in it from the first, and it grows to its size and stays. */
export function comesAsOne(t, seen, what, { from = 0.85 } = {}) {
  const on = seen.filter((f) => f.show > 0.02);
  t.ok(on.length > 3, `${what} did not come`);
  const end = on.at(-1);
  const worst = (k) => Math.round(Math.max(...on.map((f) => f[k])));
  // (WebKit reads each box a moment later than the one before it: at its fastest that is some pixels, and a frame in
  // which one piece of glass takes over from another can seem to have none)
  t.ok(!on.some((f, i) => f.glass === null && (i + 1 === on.length || on[i + 1].glass === null)), `${what}: its glass was missing`);
  t.ok(worst("glass") < 9 && worst("wide") < 9, `${what}: glass ${worst("glass")} px and content ${worst("wide")} px beside its window`);
  const small = on.find((f) => !f.words || f.w <= end.w * from);
  t.ok(!small, `${what}: it was small or empty on the way: ${JSON.stringify([small, end])}`);
  t.ok(on.every((f, i) => !i || f.w * f.tall >= (on[i - 1].w * on[i - 1].tall) - end.w * end.tall * 0.03), `${what}: it does not come in one move`);
  t.ok(end.show === 1, `${what}: it does not get there`);
}

/** What a stand-in agent is told to do (scripts/dev/ask/cli.mjs). */
const agent = (e, name) => {
  const { S } = JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));
  const tell = (o) => appendFileSync(`${e.home}-cli/ctl/${S[name]}.jsonl`, `${JSON.stringify(o)}\n`);
  return {
    id: S[name],
    tell,
    async finish() {
      tell({ op: "busy" });
      await sleep(500);
      tell({ op: "reset" });
    },
  };
};
const NOTES = `[...document.querySelectorAll(".fg-toast")]`;
const note = (e, text) => e.js(`const n = ${NOTES}.find((x) => x.dataset.state !== "closed" && x.innerText.includes(${JSON.stringify(text)})); if (!n) return null; const r = n.getBoundingClientRect(), b = n.querySelector(".fg-toast__action")?.getBoundingClientRect(), t = n.querySelector(".fg-toast__title"); return { x: r.x, y: r.y, w: r.width, h: r.height, below: !!b && b.top >= n.querySelector(".fg-toast__text").getBoundingClientRect().bottom, lines: Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight)) };`);
/** A note in every frame: one card, never apart, never empty, a few pixels of way at the most. */
const NOTE = `const n = ${NOTES}; if (!n.length) return null; const r = n[0].getBoundingClientRect(); return { n: n.length, x: Math.round(r.x + r.width / 2), y: r.y, bottom: r.bottom, show: Number(getComputedStyle(n[0]).opacity), inside: Number(getComputedStyle(n[0].querySelector(".fg-toast__content")).opacity), words: n[0].innerText.trim().length, pieces: [...document.querySelectorAll(".fg-toast__piece")].filter((p) => p.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && p.getBoundingClientRect().width > 1).length };`;
function oneCard(t, seen, what) {
  t.ok(seen.length > 5, `${what}: nothing was seen`);
  t.ok(seen.every((f) => f.n === 1 && !f.pieces && f.words && f.inside === 1), `${what}: not one whole card all the way`);
  t.ok(Math.max(...seen.map((f) => f.x)) - Math.min(...seen.map((f) => f.x)) <= 1, `${what}: it goes from side to side`);
  const y = seen.map((f) => Math.round(f.y));
  t.ok(Math.max(...y) - Math.min(...y) <= 48, `${what}: it travels (${[...new Set(y)].join(", ")})`);
}

const SIZES = [[1440, 900], [1000, 650]];

export const cases = [
  {
    name: "start: the mark, then the window with everything in it",
    async run(e, t) {
      await e.click("wall");
      await sleep(900);
      await e.cmd({ cmd: "reload" });
      const seen = [];
      for (const end = Date.now() + 9000; Date.now() < end; await sleep(25)) {
        const f = await e.js(`const l = document.getElementById("na-launch"); return { mark: l ? (l.dataset.phase ?? "still") : "gone", over: l ? [l, l.querySelector(".nl-mark")].map((x) => Number(getComputedStyle(x).opacity)) : null, behind: [...document.querySelectorAll(".na-ws[data-ws-behind], .na-ws__wall[data-behind]")].some((x) => getComputedStyle(x).opacity !== "0"), ...(() => { ${PLACE} })() };`).catch(() => null);
        if (f) seen.push(f);
        if (f?.mark === "gone" && f.at) break;
      }
      const open = seen.filter((f) => f.mark === "out" || f.mark === "gone");
      t.ok(open.length, "the launch screen stays");
      t.equal(open.filter((f) => !f.at || f.waiting || f.empty).length, 0, "the launch screen lifts from an unfinished window");
      t.equal(open.at(-1).panes, 4, "panes after the start");
      t.ok(!seen.some((f) => f.over && f.over[0] < 0.95 && f.over[1] > 0.1), "the mark stands over the window");
      // (WebKit shows some layers of what is only `visibility: hidden` for a moment.)
      t.ok(!seen.some((f) => f.behind), "a workspace behind the one on screen can be seen");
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
        const seen = await t.frames(`const f = (() => { ${FLOAT(".fg-dialog")} })(); return f && { ...f, row: Number(getComputedStyle(document.querySelector(".na-account")).opacity) };`, () => e.click("css=.na-account"), 900);
        comesAsOne(t, seen, `Settings, ${time} time`, { from: 0.2 }); // (out of the row that opened it)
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
    name: "a click that closes a menu starts nothing: not the button below it, and the next click counts",
    fresh: true,
    async run(e, t) {
      const agents = () => e.js(`return document.querySelectorAll(".fg-shell__sidebar [data-session], .fg-shell__sidebar .fg-sessions__row").length`);
      const at = await e.js(`const b = [...document.querySelectorAll(".na-desk__page button")].find((x) => /^Start /.test(x.getAttribute("aria-label") ?? x.innerText) && x.checkVisibility()); if (!b) return null; const r = b.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];`);
      t.ok(at, "no button that starts an agent on this page");
      const [was, before] = [await agents(), await e.js(PLACE)];
      await e.click("New agent");
      await t.until(() => e.js(`return !!document.querySelector('.fg-poured.is-ready [role="menu"]') && !document.querySelector(".fg-poured.is-flying")`), "the menu does not open");
      await e.js(`window.__heard = []; for (const k of ["pointerdown", "mousedown", "mouseup", "click"]) document.addEventListener(k, () => window.__heard.push(k));`);
      await e.click(`xy=${at.join()}`);
      await rest(e, t);
      await sleep(1200);
      t.equal(await e.js(`return window.__heard.join()`), "", "the page heard the click");
      t.equal(await agents(), was, "agents in the sidebar");
      t.equal((await e.js(PLACE)).at, before.at, "the page");
      await e.click("landing-site");
      await t.until(() => e.js(`return !!document.querySelector("${FRONT}")`), "the next click is lost");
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
    name: "the sidebar comes and goes: what stands at the window's right edge stands still, on every page, also turned round half way",
    async run(e, t) {
      const EDGE = `return [...document.querySelectorAll(".na-wsbar button, .na-bar__actions button")].filter((b) => b.checkVisibility() && !b.closest(".na-needs, .na-pane__title, .na-wsbar__tabs")).map((b) => { const r = b.getBoundingClientRect(); return [(b.getAttribute("aria-label") ?? b.innerText).slice(0, 16), Math.round(r.left), Math.round(r.right)]; });`;
      for (const size of [SIZES[0], SIZES[1]]) {
        await e.resize(...size);
        await sleep(400);
        for (const place of ["wall", "landing-site", "Agents", "Usage"]) {
          if ((await side(e)).off) await e.key("cmd+b");
          await sleep(500);
          await e.click(place);
          await sleep(700);
          for (const [what, ...keys] of [["there", "cmd+b"], ["back", "cmd+b"], ["turned round", "cmd+b", 120, "cmd+b"], ["back, turned round", "cmd+b", 500, "cmd+b", 120, "cmd+b"]]) {
            const before = await e.js(EDGE);
            const seen = await t.frames(EDGE, async () => {
              for (const k of keys) await (typeof k === "number" ? sleep(k) : e.key(k));
            }, 700);
            const off = seen.find((f) => JSON.stringify(f) !== JSON.stringify(before));
            t.ok(!off, `${place} at ${size[0]}, ${what}: from ${JSON.stringify(before)} to ${JSON.stringify(off)}`);
            await rest(e, t);
          }
        }
      }
      await e.resize(1440, 900);
      await t.until(async () => !(await e.js(`return document.querySelector(".na-desk").dataset.side ?? ""`)), "the sidebar has no column again");
      await sleep(600);
      if ((await side(e)).off) await e.key("cmd+b");
      await t.until(async () => (await side(e)).left === 0 && !(await side(e)).off, "the sidebar does not come back");
      await rest(e, t);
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
    name: "long names in the head: they end in dots, every button keeps its place, nothing lies on anything",
    async run(e, t) {
      const c = await connect(e.home, { name: "eyes-check", subscribe: true });
      const { S } = JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));
      const ws = Object.values(c.state().workspaces).find((w) => w.name === "landing-site");
      const agent = Object.values(c.state().sessions).find((x) => x.workspace_id === ws.id && Object.values(S).includes(x.id));
      const LONG = "customer-portal-frontend-with-a-very-long-repository-name-2026";
      // The buttons, whole and in the window; and every word and button of the head beside the next one.
      const HEAD = `const h = document.querySelector(".fg-shell__header"), box = (x) => { const r = x.getBoundingClientRect(); return { of: (x.getAttribute("aria-label") ?? x.innerText).trim().slice(0, 24), l: r.left, r: r.right }; };
        const buttons = [...h.querySelectorAll("button")].filter((b) => b.checkVisibility() && !b.closest(".na-pane__title")).map((b) => { const r = b.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { ...box(b), free: b.contains(top) }; });
        const names = [...h.querySelectorAll(".na-bar__title-text, .na-pane__title, .na-pane__where")].filter((n) => n.checkVisibility()).map(box);
        const all = [...buttons, ...names].sort((a, b) => a.l - b.l);
        return { labels: buttons.map((b) => b.of), names, wrong: [...buttons.filter((b) => !b.free || b.r > innerWidth || b.l < 0), ...all.filter((a, i) => i && a.l < all[i - 1].r - 1)], fold: document.querySelector(".na-wsbar").dataset.fold };`;
      const shown = () => e.js(`return document.querySelector(".na-desk").classList.contains("is-sidebar-collapsed") === false`);
      try {
        await go(e, t, "landing-site");
        await c.req("workspace_update", { id: ws.id, name: LONG });
        await c.req("session_rename", { id: agent.id, title: "Rewrite the whole checkout form so that it works without a keyboard" });
        for (const beside of [false, true]) {
          if (beside) {
            await e.click("Files");
            await t.until(() => e.js(`return !!document.querySelector("${FRONT} .na-files")`), "Files does not open");
          }
          for (const size of [[760, 600], [900, 640], [1100, 700], [1440, 900]]) {
            await e.resize(...size);
            await sleep(500);
            for (const _ of [1, 2]) {
              const what = `${size.join("x")}, ${beside ? "with Files" : "one agent"}, sidebar ${(await shown()) ? "shown" : "away"}`;
              const h = await e.js(HEAD);
              t.equal(h.wrong, [], `${what}: covered, cut off or on top of each other`);
              for (const b of ["Files", "Layout", "New agent"]) t.ok(h.labels.includes(b), `${what}: no "${b}" (${h.labels})`);
              t.ok(h.names[0].r - h.names[0].l >= (beside ? 100 : 140), `${what}: too little is left of the name (${JSON.stringify(h)})`);
              if (size[0] < 1000) break; // (there the sidebar comes over the page)
              await e.key("cmd+b");
              await rest(e, t);
              await sleep(100);
            }
          }
        }
      } finally {
        await c.req("workspace_update", { id: ws.id, name: "landing-site" });
        await c.req("session_rename", { id: agent.id, title: "Fix the login test" });
        c.close();
      }
      await e.resize(1440, 900);
      await e.click(`css=${FRONT} .na-files__head [aria-label^="Close"]`);
      await t.until(() => e.js(`return !document.querySelector("${FRONT} .na-files")`), "the file pane does not close");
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
  {
    name: "an agent's note arrives and leaves as one card, in the sidebar and in the window's corner",
    async run(e, t) {
      for (const where of ["sidebar", "corner"]) {
        await e.click("Usage");
        if (where === "corner") await e.key("cmd+b");
        await sleep(500);
        oneCard(t, await t.frames(NOTE, () => agent(e, "wall1").finish(), 2200), `${where}, arriving`);
        const at = await note(e, "Audit the forms");
        t.ok(at, "the note is gone already");
        await e.hover(`xy=${Math.round(at.x + 60)},${Math.round(at.y + 14)}`);
        await sleep(300);
        const seen = await t.frames(NOTE, () => e.click("css=.fg-toast:not(.is-behind) .fg-toast__close"), 900);
        oneCard(t, seen, `${where}, leaving`);
        if (where === "sidebar") t.ok(Math.max(...seen.filter((f) => f.show > 0.05).map((f) => f.bottom)) < (await e.js(`return document.querySelector(".na-account").getBoundingClientRect().top + 4`)), "the note leaves over the account row");
        await rest(e, t);
      }
      await e.key("cmd+b");
      await rest(e, t);
    },
  },
  {
    name: "the same agent again: its note stays, with a nudge, and there is never a second one",
    async run(e, t) {
      await e.click("Usage");
      await e.hover("xy=900,600");
      await agent(e, "wall1").finish();
      await t.until(() => note(e, "Audit the forms"), "no note");
      await sleep(900);
      const seen = await t.frames(`const n = ${NOTES}; return { n: n.length, swells: n.some((x) => x.getAnimations().some((a) => a.effect.getKeyframes().some((k) => k.transform === "scale(1.025)"))) };`, () => agent(e, "wall1").finish(), 2600);
      t.equal(Math.max(...seen.map((f) => f.n)), 1, "notes of one agent");
      t.ok(seen.some((f) => f.swells), "nothing shows that it said so again");
      await rest(e, t);
    },
  },
  {
    name: "a low window at 140 %: head and actions of every dialog stay, the middle scrolls, clear of the window's buttons",
    size: [760, 600],
    async run(e, t) {
      for (let i = 0; i < 4; i++) await e.key("cmd+=");
      await t.until(() => e.js("return innerWidth < 560"), "it does not get larger");
      /** The dialog in front, and what of its head and its buttons cannot be seen. */
      const look = (wanted) => e.js(`const d = [...document.querySelectorAll('.fg-dialog [role="dialog"], .fg-dialog [role="alertdialog"]')].at(-1), p = d.getBoundingClientRect(), z = Number(getComputedStyle(document.documentElement).getPropertyValue("--na-zoom")) || 1;
        const cut = ${JSON.stringify(wanted)}.filter((w) => { const b = [...d.querySelectorAll("button, h2")].find((x) => (x.ariaLabel || x.textContent).trim().startsWith(w)); if (!b) return true; const r = b.getBoundingClientRect(); if (r.top < p.top || r.bottom > Math.min(p.bottom, innerHeight)) return true; const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !b.contains(at) && b.tagName === "BUTTON"; });
        return { cut, top: Math.round(p.top * z) };`);
      try {
        for (const [keys, words, wanted] of [
          ["cmd+k", "landing-site", null],
          ["cmd+k", "add workspace", ["Choose a project folder", "New folder", "Another computer", "Add"]],
          ["cmd+t", null, ["New tab", "Files", "Empty tab"]],
          ["cmd+,", null, ["Close Settings"]],
        ]) {
          await e.key(keys);
          await sleep(400);
          if (words) {
            await e.type(words);
            await sleep(300);
            await e.key("enter");
          }
          if (!wanted) {
            await rest(e, t);
            continue;
          }
          await t.until(() => e.js(`return document.querySelector(".fg-dialog")?.dataset.state === "open"`), `${wanted[0]} does not open`);
          await sleep(900);
          const seen = await look(wanted);
          t.equal(seen.cut, [], `out of sight in "${wanted[0]}"`);
          t.ok(seen.top >= 44, `"${wanted[0]}" lies under the window's buttons (${seen.top} px)`);
          await e.key("escape");
          await rest(e, t);
        }
      } finally {
        await e.key("cmd+0");
        await sleep(300);
      }
    },
  },
  {
    name: "the pointer on a note: it stays where it is, older ones go above it, a new one waits",
    async run(e, t) {
      await e.click("Usage");
      await e.hover("xy=900,600");
      await agent(e, "wall1").finish();
      await t.until(() => note(e, "Audit the forms"), "no first note");
      await agent(e, "wall2").finish();
      const at = await t.until(() => note(e, "Speed up the build"), "no second note");
      await sleep(300);
      const p = [Math.round(at.x + at.w / 2), Math.round(at.y + at.h / 2)];
      const under = () => e.js(`return document.elementFromPoint(${p})?.closest(".fg-toast")?.querySelector(".fg-toast__title").textContent`);
      t.equal(await under(), "Speed up the build", "the note in front");
      await e.hover(`xy=${p}`);
      await sleep(600);
      t.equal(await under(), "Speed up the build", "under the pointer once they fan out");
      const older = await note(e, "Audit the forms");
      t.ok(older.y + older.h <= (await note(e, "Speed up the build")).y, "the older one is not above it");
      await agent(e, "wall3").finish();
      await sleep(900);
      t.equal(await under(), "Speed up the build", "under the pointer when another agent is done");
      await e.hover("xy=900,600");
      await t.until(() => note(e, "Write the release notes"), "the one that waited does not come");
      await rest(e, t);
    },
  },
  {
    name: "a long agent name: two lines over the whole card, the button under them",
    async run(e, t) {
      const a = agent(e, "wall1");
      const c = await connect(e.home, { name: "eyes-check", subscribe: true });
      try {
        await c.req("session_rename", { id: a.id, title: "Rewrite the whole checkout form so that it works without a keyboard and with a screen reader" });
        await e.click("Usage");
        await e.hover("xy=900,600");
        await sleep(300);
        await a.finish();
        const n = await t.until(() => note(e, "Rewrite the whole checkout"), "no note");
        t.equal([n.lines, n.below], [2, true], "lines of the name, button under the words");
        t.ok(n.h < 140, `the note is ${Math.round(n.h)} px high`);
      } finally {
        await c.req("session_rename", { id: a.id, title: "Audit the forms" });
        c.close();
      }
      await e.click("css=.fg-toast__close").catch(() => {});
      await rest(e, t);
    },
  },
  {
    name: "the Agents page: an agent that asks gets its row and no note; the count is never empty",
    async run(e, t) {
      const a = agent(e, "wall3");
      process.env.NEURALAGENT_HOME = e.home;
      const { bash } = await import("../../ask/kit.mjs");
      await e.click("Agents");
      await e.hover("xy=900,880");
      await sleep(400);
      const seen = await t.frames(`return { count: document.querySelector(".na-side__nav .fg-badge").innerText.trim(), show: Number(getComputedStyle(document.querySelector(".na-side__nav .fg-badge__label")).opacity), notes: ${NOTES}.length };`, () => a.tell({ op: "cards", cards: [bash("pnpm publish --dry-run")] }), 2500);
      t.ok(seen.some((f) => f.count === "2"), "the count does not go to 2");
      t.ok(seen.every((f) => f.count && f.show === 1), "the count was empty on the way");
      t.equal(Math.max(...seen.map((f) => f.notes)), 0, "notes beside the row");
      t.ok(await e.js(`return [...document.querySelectorAll(".na-sheet")].some((x) => x.checkVisibility() && x.innerText.includes("pnpm publish --dry-run"))`), "the row with the question is not there");
      a.tell({ op: "reset" });
      await t.until(() => e.js(`return document.querySelector(".na-side__nav .fg-badge").innerText.trim() === "1"`), "the count does not go back", 8000);
      await rest(e, t);
    },
  },
];
