// The wall: split, close, zoom, divider, dragging a pane. A pane is one thing: it is never built again,
// its frame goes to its new place once and with the others, and the keyboard is where it is expected.
import { connect, sleep } from "../../lib.mjs";

export const FRONT = ".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind])";
/** The front wall's tiles as [id, x, y, w, h], left to right, top to bottom. */
export const tiles = (e) =>
  e.js(`return [...document.querySelectorAll("${FRONT} .na-tile:not([data-leaving]):not([data-behind])")].map((t) => { const r = t.getBoundingClientRect(); return [t.querySelector("[data-pane-id]").dataset.paneId, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; }).sort((a, b) => a[2] - b[2] || a[1] - b[1]);`);
export const focused = (e) => e.js(`return document.activeElement?.closest("[data-pane-id]")?.dataset.paneId ?? document.activeElement?.tagName;`);
export const rest = (e, t) => t.until(() => e.js(`return !document.getAnimations().some((a) => a.effect?.target?.classList?.contains("na-tile")) && !document.querySelector("[data-leaving], [data-held]")`), "the wall does not come to rest");
/** Marks every pane's content, so that one that was built again shows. */
const mark = (e) => e.js(`document.querySelectorAll("${FRONT} .na-pane__body > *").forEach((n, i) => { n.__mark ??= i + 1; }); return true;`);
const unmarked = (e) => e.js(`return [...document.querySelectorAll("${FRONT} .na-pane__body > :first-child")].filter((n) => !n.__mark).length;`);
/** Per frame: the frames on the wall, and whether a pane is empty. */
const LOOK = `const T = [...document.querySelectorAll("${FRONT} .na-tile")].filter((t) => getComputedStyle(t).visibility !== "hidden"); return { boxes: T.map((t) => { const r = t.getBoundingClientRect(); return [t.querySelector("[data-pane-id]").dataset.paneId, r.x, r.y, r.width, r.height]; }), empty: T.filter((t) => !t.querySelector(".na-pane__body").querySelector("button, textarea, input, .xterm-screen, .na-pane__state")).length };`;
/** Runs of the same way: how often the left or right edge of a pane turned round. */
const turns = (list) => {
  let n = 0;
  let dir = 0;
  for (let i = 1; i < list.length; i++) {
    const d = list[i] - list[i - 1];
    if (Math.abs(d) < 0.6) continue;
    if (dir && Math.sign(d) !== dir) n++;
    dir = Math.sign(d);
  }
  return n;
};
export function onceTogether(t, seen, what) {
  t.ok(seen.every((f) => !f.empty), `${what}: a pane was empty in ${seen.filter((f) => f.empty).length} of ${seen.length} frames`);
  const ids = new Set(seen.flatMap((f) => f.boxes.map((b) => b[0])));
  for (const id of ids) {
    const mine = seen.flatMap((f) => f.boxes.filter((b) => b[0] === id));
    for (const at of [1, 2]) {
      t.ok(!turns(mine.map((b) => b[at])), `${what}: a pane's near edge went to and fro`);
      t.ok(!turns(mine.map((b) => b[at] + b[at + 2])), `${what}: a pane's far edge went to and fro`);
    }
  }
  const steps = Math.max(...[...ids].map((id) => new Set(seen.flatMap((f) => f.boxes.filter((b) => b[0] === id).map((b) => b.slice(1).map(Math.round).join()))).size));
  t.ok(steps > 2, `${what}: it jumped (${steps} places on the way)`);
}
const head = (b) => `xy=${b[1] + 120},${b[2] + 20}`;
/** The tabs of every workspace by its name (a case leaves them as they were). */
const tabsOf = new Map();
export const go = async (e, t, ws) => {
  if (!tabsOf.has(ws)) {
    const c = await connect(e.home, { name: "eyes-check", subscribe: true });
    for (const w of Object.values(c.state().workspaces)) tabsOf.set(w.name, c.state().layouts[w.id]?.tabs.map((x) => x.id) ?? []);
    c.close();
  }
  await e.click(ws);
  await t.until(async () => tabsOf.get(ws).includes(await e.js(`return document.querySelector("${FRONT}:has(.na-pane__body > *)")?.dataset.wall`)), `${ws} does not show`, 8000);
  await sleep(500);
};

const STOP = "css=.fg-dialog__action--destructive";
/** Per frame: the sidebar's end, the panes' edges and the toolbar's. */
const BODY = `const a = document.querySelector(".fg-shell__sidebar"), T = [...document.querySelectorAll("${FRONT} .na-tile")].filter((x) => getComputedStyle(x).visibility !== "hidden" && !x.matches("[data-zoomed]") && !x.style.cssText.includes("NaN")); const tools = [...document.querySelectorAll(".na-wsbar > *")].at(-1).getBoundingClientRect(), needs = document.querySelector(".na-needs")?.getBoundingClientRect(); const zoom = document.querySelector("${FRONT} .na-tile[data-zoomed]"); return { side: getComputedStyle(a).visibility === "hidden" ? 0 : a.getBoundingClientRect().right, wall: document.querySelector("${FRONT} .na-wall").getBoundingClientRect().left, zoom: !!zoom || T.some((x) => getComputedStyle(x).zIndex === "4"), boxes: T.map((x) => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; }), end: (needs ?? tools).right, over: needs ? tools.right - needs.left : 0, title: document.querySelector(".na-bar__title").getBoundingClientRect().left, w: innerWidth };`;
/** In every frame: the panes 8 px from the sidebar, from each other and from the window's edge. */
function oneBody(t, seen, what) {
  t.ok(seen.length > 5, `${what}: nothing was seen`);
  for (const f of seen) {
    const say = `${what}: ${JSON.stringify(f)}`;
    t.ok(Math.abs(f.wall - Math.max(0, f.side) - 8) <= 1, `the wall is ${f.wall - f.side} px from the sidebar; ${say}`);
    t.ok(f.title >= f.side + 8 && f.end <= f.w, `the toolbar is not in its place; ${say}`);
    if (f.zoom) continue;
    t.ok(Math.abs(Math.max(...f.boxes.map((b) => b[2])) - f.w + 8) <= 1, `the last pane ends elsewhere; ${say}`);
    for (const b of f.boxes) {
      if (b[2] - b[0] < 1) continue;
      const before = f.boxes.filter((o) => o !== b && o[2] <= b[0] + 7 && o[1] < b[3] - 1 && o[3] > b[1] + 1).map((o) => o[2]);
      const gap = b[0] - (before.length ? Math.max(...before) : f.wall - 8);
      t.ok(Math.abs(gap - 8) <= 1.5, `a gap of ${gap.toFixed(1)} px; ${say}`);
    }
  }
}
/** Per frame: one chat pane, whether something of it can be hit outside its frame, and where its words stand in it. */
const CHAT = (id) => `const p = document.querySelector('[data-pane-id="${id}"]'), tile = p.closest(".na-tile"), r = tile.getBoundingClientRect(), W = tile.parentElement.getBoundingClientRect(); const hit = (x, y) => x > W.left && x < W.right && y > 2 && y < W.bottom && p.contains(document.elementFromPoint(x, y));
  let out; for (const x of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const d of [14, 60, 160]) { for (const [px, py] of [[r.left + x * r.width, r.top - d], [r.left + x * r.width, r.bottom + d], [r.left - d, r.top + x * r.height], [r.right + d, r.top + x * r.height]]) if (hit(px, py)) out = [Math.round(px - r.left), Math.round(py - r.top)]; }
  const col = p.querySelector(".cc-column"), c = { left: col.getBoundingClientRect().left + parseFloat(getComputedStyle(col).paddingLeft) }, s = p.querySelector(".cc-scroll").getBoundingClientRect(); return { held: !!p.querySelector("[data-held]"), out, column: Math.round(c.left - r.left), should: Math.round(Math.max(16, (r.width - 760) / 2)), top: Math.round(s.top - r.top), bar: Math.round(p.querySelector(".fg-composer__field").getBoundingClientRect().height) };`;

/** Per frame: the frames of the panes that are seen, where the toolbar's words end, whether a file pane has its list. */
const UNDER = `const bar = document.querySelector(".na-wsbar").getBoundingClientRect(), T = [...document.querySelectorAll("${FRONT} .na-tile")].filter((x) => getComputedStyle(x).visibility !== "hidden"), box = (x) => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom].map((n) => Math.round(n)); };
  const heads = T.flatMap((x) => [...x.querySelectorAll(".na-pane__head, .na-files__head")]).map(box), files = document.querySelector("${FRONT} .na-files");
  return { tiles: T.map(box), over: heads.some((h) => h[1] < bar.bottom - 1), rows: files ? files.querySelectorAll("[data-row]").length : null, w: innerWidth };`;

export const cases = [
  {
    name: "a lone pane and the toolbar: Files comes and goes beside a chat, or in place of the launcher; no header lies on another, no half is empty",
    async run(e, t) {
      await go(e, t, "landing-site");
      const before = await tiles(e);
      const open = () => e.click("Files");
      const close = () => e.click(`css=${FRONT} .na-files__head [aria-label^="Close"]`);
      for (const [what, act] of [["Files comes", open], ["Files goes", close], ["Files comes again", open], ["Files goes again", close]]) {
        const seen = await t.frames(UNDER, act, 1000);
        t.ok(seen.every((f) => !f.over), `${what}: a pane's header lies on the toolbar`);
        t.ok(seen.every((f) => f.rows === null || f.rows), `${what}: files without their list`);
        // (The new pane comes out of the seam at the wall's end: 8 px further, at the most.)
        const gap = seen.find((f) => Math.max(...f.tiles.map((b) => b[2])) < f.w - 10);
        t.ok(!gap, `${what}: a part of the wall was empty ${JSON.stringify(gap)}`);
        t.ok(new Set(seen.map((f) => f.tiles[0][2])).size > 2, `${what}: it jumped`);
        await rest(e, t);
      }
      t.equal(await tiles(e), before, "the wall afterwards");
      const c = await connect(e.home, { name: "eyes-check", subscribe: true });
      const ws = Object.values(c.state().workspaces).find((w) => w.name === "landing-site").id;
      const was = c.state().layouts[ws];
      try {
        const root = { type: "pane", id: "lone", content: { kind: "empty" } };
        await c.req("layout_set", { workspace_id: ws, layout: { tabs: [{ id: "one", title: "Main", root, focused: "lone" }], active_tab: "one" } });
        await t.until(() => e.js(`return !!document.querySelector("${FRONT} [data-launcher]")`), "no launcher");
        await rest(e, t);
        await sleep(300);
        const seen = await t.frames(UNDER, open, 1000);
        const files = seen.filter((f) => f.rows !== null);
        t.ok(files.length > 5, "Files does not come");
        t.equal(new Set(files.map((f) => JSON.stringify(f.tiles))).size, 1, "places of the file pane on its way");
        t.ok(files.every((f) => f.rows && !f.over), "the file pane was empty, or its header on the toolbar");
      } finally {
        await c.req("layout_set", { workspace_id: ws, layout: was });
        c.close();
      }
      await t.until(() => e.js(`return !document.querySelector("${FRONT} .na-files")`), "the wall does not come back");
      await rest(e, t);
    },
  },
  {
    name: "sidebar: one body all the way, also turned round half way, and with a split or a zoom in the middle of it",
    async run(e, t) {
      const bar = () => e.js(`return document.querySelector(".na-wsbar").innerText.replace(/\\s+/g, " ").trim()`);
      for (const ws of ["wall", "Applications"]) {
        await go(e, t, ws);
        const [before, words] = [await tiles(e), await bar()];
        const { side: open } = (await t.frames(BODY, async () => {}, 100)).at(-1);
        for (const [what, ...keys] of [["hidden", "cmd+b"], ["shown", "cmd+b"], ["turned round", "cmd+b", 90, "cmd+b"], ["hidden with a split", "cmd+b", 60, "cmd+d"], ["shown with a close", "cmd+b", 60, "cmd+w"], ["hidden in a zoom", "cmd+enter", 40, "cmd+b"], ["shown in the way back", "cmd+enter", 40, "cmd+b"]]) {
          const seen = await t.frames(BODY, async () => {
            for (const k of keys) await (typeof k === "number" ? sleep(k) : e.key(k));
          }, 1100);
          oneBody(t, seen, `${ws}, ${what}`);
          t.ok(new Set(seen.map((f) => Math.round(f.side))).size > 3, `${ws}, ${what}: it jumped`);
          await rest(e, t);
        }
        t.equal(await tiles(e), before, `${ws}: the wall afterwards`);
        t.equal((await t.frames(BODY, async () => {}, 100)).at(-1).side, open, `${ws}: the sidebar afterwards`);
        t.equal(await bar(), words, `${ws}: the words of the toolbar`);
        t.ok(await e.js(`return !document.querySelector("[data-held], [data-slides]")`), "something is still held");
      }
    },
  },
  {
    name: "a chat stays in its frame, at its place: zoom, the way back, a split",
    async run(e, t) {
      await go(e, t, "wall");
      const b = (await tiles(e))[3];
      await e.click(head(b));
      const id = b[0];
      for (const [what, key] of [["zoom", "cmd+enter"], ["the way back", "cmd+enter"], ["a split", "cmd+d"]]) {
        const seen = await t.frames(CHAT(id), () => e.key(key), 900);
        const way = seen.filter((f) => f.held);
        t.ok(way.length > 1, `${what}: ${way.length} of ${seen.length} frames on the way`);
        t.equal(way.filter((f) => f.out).map((f) => f.out)[0], undefined, `${what}: something of the chat is outside its frame`);
        // (12 to 20 px of inset, those of the last width from the first frame.)
        const off = way.filter((f) => Math.abs(f.column - f.should) > 5);
        t.ok(!off.length, `${what}: the words stand ${off[0]?.column} px into their pane, not ${off[0]?.should}`);
        t.ok(way.every((f) => f.top <= 1), `${what}: ${Math.max(...way.map((f) => f.top))} px of the pane were empty above the chat`);
        // The prompt bar has its last form from the first frame, and nothing moves once the frames are there.
        const bars = new Set(seen.slice(seen.indexOf(way[0])).map((f) => f.bar));
        t.equal(bars.size, 1, `${what}: heights of the prompt bar (${[...bars]})`);
        await rest(e, t);
      }
      await e.key("cmd+w");
      await rest(e, t);
    },
  },
  {
    name: "Stop and close: the question goes, then its pane does",
    async run(e, t) {
      await go(e, t, "Applications");
      const before = await tiles(e);
      await e.click("New agent");
      await e.click('css=[role="menu"] [role="menuitem"]:nth-last-of-type(4)');
      await t.until(() => e.js(`return document.activeElement.matches("${FRONT} .xterm-helper-textarea")`), "no new terminal", 8000);
      await rest(e, t);
      await e.key("cmd+w");
      await t.until(() => e.js(`return !!document.querySelector(".fg-dialog[data-state=open]")`), "no question");
      await sleep(500);
      const was = JSON.stringify((await tiles(e)).map((x) => x.slice(1)));
      const seen = await t.frames(`return { ask: !!document.querySelector(".fg-dialog"), wait: !!document.querySelector(".fg-dialog .is-loading"), wall: JSON.stringify([...document.querySelectorAll("${FRONT} .na-tile:not([data-behind])")].map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; }).sort((a, b) => a[1] - b[1] || a[0] - b[0])) };`, () => e.click(STOP), 1600);
      t.ok(!seen.some((f) => f.wait), "the question waits with a spinner");
      t.ok(!seen.some((f) => f.ask && f.wall !== was), "the wall moves behind the question");
      await rest(e, t);
      t.equal(await tiles(e), before, "the wall afterwards");
    },
  },
  {
    name: "split and close: once, together, nothing built again, keyboard in the right pane",
    async run(e, t) {
      await go(e, t, "Applications");
      await t.until(() => e.js(`return !!document.querySelector("${FRONT} .xterm-screen")`), "no terminal here");
      const before = await tiles(e);
      const last = before.at(-1);
      await e.click(`xy=${last[1] + 100},${last[2] + 200}`);
      await mark(e);
      onceTogether(t, await t.frames(LOOK, () => e.key("cmd+d"), 900), "split");
      await rest(e, t);
      const now = await tiles(e);
      t.equal(now.length, before.length + 1, "panes after a split");
      t.ok((await unmarked(e)) === 1, "an old pane was built again by the split");
      const fresh = now.find((b) => !before.some((a) => a[0] === b[0]));
      t.equal(await focused(e), fresh[0], "keyboard after a split");
      t.ok(await e.js(`return document.activeElement.matches(".na-picks__row[data-first]")`), "Enter would not start the default agent");
      for (const b of now.slice(1)) t.ok(now.some((a) => Math.abs(b[1] - a[1] - a[3] - 8) <= 1), `no gap of 8 px before ${b}`);
      onceTogether(t, await t.frames(LOOK, () => e.key("cmd+w"), 900), "close");
      await rest(e, t);
      t.equal(await tiles(e), before, "the wall after closing the new pane");
      t.equal(await unmarked(e), 0, "panes built again by closing");
      t.equal(await focused(e), last[0], "keyboard after closing");
    },
  },
  {
    name: "fast hands: three splits and three closes in a row, none is lost",
    async run(e, t) {
      await go(e, t, "Applications");
      const before = await tiles(e);
      for (const k of ["cmd+d", "cmd+\\", "cmd+d"]) await e.key(k);
      await t.until(async () => (await tiles(e)).length === before.length + 3, "a split was lost");
      await rest(e, t);
      for (let i = 0; i < 3; i++) await e.key("cmd+w");
      await t.until(async () => (await tiles(e)).length === before.length, "a close was lost");
      await rest(e, t);
      t.equal(await tiles(e), before, "the wall afterwards");
    },
  },
  {
    name: "zoom grows out of the pane and goes back into it; the others stay as they were",
    async run(e, t) {
      await go(e, t, "wall");
      const before = await tiles(e);
      await e.click(head(before[3]));
      await mark(e);
      const out = await t.frames(LOOK, () => e.key("cmd+enter"), 900);
      onceTogether(t, out, "zoom");
      t.ok(out.filter((f) => f.boxes.length > 1).length > 2, "the others were gone before the pane had covered them");
      await rest(e, t);
      const zoomed = await tiles(e);
      t.equal(zoomed.length, 1, "panes to be seen in a zoom");
      t.equal(zoomed[0][0], before[3][0], "the zoomed pane");
      t.equal(await focused(e), before[3][0], "keyboard in a zoom");
      // The button brings it back, and is still under the pointer's name.
      const back = await t.frames(LOOK, () => e.click("Restore size"), 900);
      onceTogether(t, back, "restore");
      t.equal(new Set(back.filter((f) => f.boxes.length > 1).map((f) => f.boxes.length)).size, 1, "the others came back in parts");
      await rest(e, t);
      t.equal(await tiles(e), before, "the wall after the zoom");
      t.equal(await unmarked(e), 0, "panes built again by the zoom");
      t.equal(await focused(e), before[3][0], "keyboard after the zoom");
      // In the middle of it back again.
      await e.key("cmd+enter");
      await sleep(90);
      await e.key("cmd+enter");
      await rest(e, t);
      t.equal(await tiles(e), before, "the wall after a zoom taken back");
    },
  },
  {
    name: "a pane in the hand: the capsule is at the pointer, dropping changes places, Escape puts it down",
    async run(e, t) {
      // Other workspaces mounted later must not take the capsule away (p05-0).
      for (const ws of ["wall", "api-server", "Applications"]) await go(e, t, ws);
      await go(e, t, "wall");
      const before = await tiles(e);
      await mark(e);
      const ghost = `const g = document.querySelector(".na-drag-ghost"); if (!g) return null; const r = g.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), window.__at?.[0] ?? 0, window.__at?.[1] ?? 0];`;
      await e.js(`window.__at = null; window.addEventListener("pointermove", (ev) => (window.__at = [ev.clientX, ev.clientY]), true); return true;`);
      const to = `${before[3][1] + 290},${before[3][2] + 200}`;
      const seen = await t.frames(ghost, () => e.do(`drag:${head(before[0])}>xy=${to}`), 600);
      t.ok(seen.length > 3, "no capsule under the pointer");
      const off = seen.filter((s) => Math.hypot(s[0] - s[2], s[1] - s[3]) > 60);
      t.ok(!off.length, `the capsule was not at the pointer in ${off.length} of ${seen.length} frames: ${JSON.stringify(off[0])}`);
      await rest(e, t);
      const after = await tiles(e);
      t.equal([after[0][0], after[3][0]], [before[3][0], before[0][0]], "the two panes after the drop");
      t.equal(await unmarked(e), 0, "panes built again by the drop");
      t.ok(await e.js(`return !document.querySelector(".na-drag-ghost, .na-pane__lifted, .na-pane__drop") && !document.body.dataset.paneDrag`), "something of the drag stayed");
      await t.until(async () => (await focused(e)) === before[0][0], "the keyboard did not go with the pane");
      // On an edge: beside it.
      await e.do(`drag:${head(after[0])}>xy=${after[1][1] + after[1][3] - 20},${after[1][2] + 200}`);
      await rest(e, t);
      const row = (await tiles(e)).filter((b) => b[2] === after[0][2] && b[4] < 500);
      t.equal(row.at(-1)[0], after[0][0], "the pane dropped on the right edge");
      t.equal(await unmarked(e), 0, "panes built again by the drop on an edge");
      // Escape in the middle, then a release: nothing happens.
      const here = await tiles(e);
      await e.cmd({ cmd: "mouse", type: "down", x: here[0][1] + 120, y: here[0][2] + 20 });
      await e.key("escape");
      await e.cmd({ cmd: "mouse", type: "up", x: here[1][1] + 100, y: here[1][2] + 100 });
      t.equal(await tiles(e), here, "the wall after Escape");
      // An even grid again, for the next one.
      await e.click("Layout");
      await e.click("4 panes");
      await rest(e, t);
      t.equal((await tiles(e)).map((b) => b.slice(1)), before.map((b) => b.slice(1)), "the even grid");
    },
  },
  {
    name: "the divider follows the hand, lets go, evens out; Escape and the arrow keys",
    async run(e, t) {
      await go(e, t, "Applications");
      const before = await tiles(e);
      await mark(e);
      const seam = [before[0][1] + before[0][3] + 4, before[0][2] + 300];
      const seen = await t.frames(LOOK, () => e.do(`drag:xy=${seam}>xy=${seam[0] + 150},${seam[1]}`), 500);
      t.ok(seen.every((f) => !f.empty), "a pane was empty while the divider moved");
      await rest(e, t);
      const wide = await tiles(e);
      t.ok(Math.abs(wide[0][3] - before[0][3] - 150) <= 2, `the divider is not where the pointer let it go: ${wide[0][3] - before[0][3]} px`);
      t.ok(Math.abs(wide[1][1] - wide[0][1] - wide[0][3] - 8) <= 1, "the gap changed");
      await e.hover(`xy=${seam[0] - 200},${seam[1]}`);
      t.equal(await tiles(e), wide, "the divider followed a pointer that had let go");
      await e.do(`dbl:xy=${wide[0][1] + wide[0][3] + 4},${seam[1]}`);
      await rest(e, t);
      t.equal(await tiles(e), before, "the wall after evening out");
      // Not smaller than a pane can be.
      await e.do(`drag:xy=${seam}>xy=${before[0][1] + 10},${seam[1]}`);
      await rest(e, t);
      t.ok((await tiles(e))[0][3] >= 178, `a pane was squeezed to ${(await tiles(e))[0][3]} px`);
      await e.do(`dbl:xy=${before[0][1] + (await tiles(e))[0][3] + 4},${seam[1]}`);
      await rest(e, t);
      await e.js(`document.querySelector("${FRONT} .na-divider").focus({ focusVisible: true }); return true;`);
      t.equal(await e.js(`const s = getComputedStyle(document.activeElement); return s.outlineStyle === "none" || parseFloat(s.outlineWidth) === 0`), true, "a ring around the whole gap");
      await e.key("arrowright");
      await rest(e, t);
      t.ok((await tiles(e))[0][3] > before[0][3], "the arrow key did nothing");
      await e.key("enter");
      await rest(e, t);
      t.equal(await tiles(e), before, "the wall after Enter on the divider");
      t.equal(await unmarked(e), 0, "panes built again by the divider");
    },
  },
  {
    name: "a stopped agent: its line stands where the prompt bar was, whole at every width; Restart keeps the words",
    async run(e, t) {
      await go(e, t, "wall");
      const before = await tiles(e);
      const [id, x, y, w] = before[2];
      const pane = `[data-pane-id="${id}"]`;
      await e.click(head(before[2]), { button: "right" });
      await sleep(400);
      await e.click("Stop");
      await t.until(() => e.js(`return document.querySelector('${pane} .na-pane__ended')?.innerText.includes("The agent has stopped")`), "it does not say that the agent has stopped");
      const fits = () => e.js(`const b = document.querySelector('${pane} .fg-banner__surface').getBoundingClientRect(); const p = document.querySelector('${pane}').getBoundingClientRect(); const r = [...document.querySelectorAll('${pane} .na-pane__ended button')].pop().getBoundingClientRect(); const clip = document.querySelector('${pane} .fg-banner').getBoundingClientRect(); return b.height <= clip.height + 1 && r.bottom <= Math.min(b.bottom, p.bottom) && r.right <= p.right && r.left >= p.left && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest("button") !== null`);
      await sleep(500);
      t.ok(await fits(), "the line does not fit");
      await e.do(`drag:xy=${x + w + 4},${y + 200}>xy=${x + 185},${y + 200}`);
      await rest(e, t);
      await sleep(400);
      t.ok(await fits(), "Restart is out of reach in a narrow pane");
      await e.do(`dbl:xy=${x + (await tiles(e)).find((b) => b[0] === id)[3] + 4},${y + 200}`);
      await rest(e, t);
      // (The last line of the conversation: what comes after it is the stopped agent's own line.)
      const words = await e.js(`const l = document.querySelector('${pane} .cc-body').innerText.split("\\n").map((x) => x.trim()).filter(Boolean); return l[l.indexOf("The agent has stopped") - 1] ?? ""`);
      t.ok(words.length > 5, `the stopped agent's chat is empty: "${words}"`);
      const seen = await t.frames(`return !!document.querySelector('${pane} .cc-body')?.innerText.includes(${JSON.stringify(words)})`, () => e.click(`css=${pane} .na-pane__ended button`), 2500);
      t.ok(seen.every(Boolean), `Restart emptied the chat in ${seen.filter((f) => !f).length} of ${seen.length} frames`);
      await t.until(() => e.js(`return document.activeElement.matches('${pane} .fg-composer__input')`), "the keyboard is not in the restarted agent's prompt bar");
    },
  },
  {
    name: "back from a zoom the other panes are complete in their first frame",
    async run(e, t) {
      await go(e, t, "wall");
      const before = await tiles(e);
      await e.click(head(before[1]));
      await e.key("cmd+enter");
      await rest(e, t);
      const look = `const T = [...document.querySelectorAll("${FRONT} .na-tile:not([data-behind])")]; return T.length < 2 ? null : T.every((x) => { const f = x.querySelector(".fg-composer__footer"); return !f || (getComputedStyle(f).visibility === "visible" && +getComputedStyle(f).opacity > 0.9); });`;
      const seen = await t.frames(look, () => e.key("cmd+enter"), 700);
      t.ok(seen.length > 3 && seen.every(Boolean), `prompt bars came back without their row in ${seen.filter((f) => !f).length} of ${seen.length} frames`);
      await rest(e, t);
    },
  },
  {
    name: "the launcher: one row is lit, it fits every pane, and has the keyboard back after Settings",
    async run(e, t) {
      await go(e, t, "landing-site");
      await e.key("cmd+d");
      await rest(e, t);
      const lit = () => e.js(`return [...document.querySelectorAll("${FRONT} [data-focused] .na-picks__row")].filter((r) => getComputedStyle(r).backgroundColor !== "rgba(0, 0, 0, 0)").map((r) => r.innerText.split("\\n")[0])`);
      t.equal((await lit()).length, 1, "rows lit at rest");
      await e.hover(`css=${FRONT} [data-focused] [aria-label="Start Terminal"]`);
      await sleep(250);
      t.equal(await lit(), ["Terminal"], "rows lit under the pointer");
      for (let i = 0; i < 2; i++) {
        await e.click(`css=${FRONT} [data-focused] .na-launch__extras button:last-child`);
        await t.until(() => e.js(`return !!document.querySelector('.fg-dialog')`), "Settings did not open");
        await sleep(400);
        await e.key("escape");
        await t.until(() => e.js(`return !document.querySelector('.fg-dialog') && document.activeElement.matches("${FRONT} .na-picks__row")`), "the launcher did not get the keyboard back");
      }
      await e.click("Layout");
      await sleep(300);
      await e.click("16 panes");
      await rest(e, t);
      for (const size of [[1440, 900], [1000, 650]]) {
        await e.resize(...size);
        await sleep(300);
        t.equal(await e.js(`return [...document.querySelectorAll("${FRONT} .na-launch, ${FRONT} .na-picks__row")].filter((n) => n.scrollWidth > n.clientWidth + 1).length`), 0, "wider than its pane");
      }
      await e.resize(1440, 900);
      while ((await tiles(e)).length > 1) {
        const n = (await tiles(e)).length;
        await e.click(head((await tiles(e)).at(-1)));
        await e.key("cmd+w");
        await t.until(async () => (await tiles(e)).length < n, "an empty pane did not close");
        await rest(e, t); // (the next head is where it will stay)
      }
      await rest(e, t);
    },
  },
];
