// The terminal: its menu, its text, the keyboard, what a new size does.
import { sleep } from "../../lib.mjs";
import { FRONT, go, rest } from "./panes.mjs";
import { calm, whole } from "./tabs.mjs";

const TERM = `${FRONT} .xterm`;
const typing = (e) => e.js(`return document.activeElement.matches(".xterm-helper-textarea")`);
/** The daemon's screen of the terminal in front, as text (its rows are drawn by WebGL). */
const screen = async (e) => {
  // (A menu goes when the window loses the front, as it does now and then on a shared machine: once more.)
  for (let i = 0; i < 3 && !(await e.js(`return !!document.querySelector(".na-termtext")`)); i++) {
    await e.click(`css=${TERM}`, { button: "right" });
    await e.click("Show as text").catch(() => {});
    await sleep(500);
  }
  const text = await e.js(`return document.querySelector(".na-termtext").innerText`);
  await e.key("escape");
  return text;
};
const drawer = `const d = document.querySelector(".na-reading-drawer"); return d ? !!d.querySelector(".na-termtext") : null;`;

export const cases = [
  {
    name: "its menu: Escape and a click close it, nothing reaches the shell, the arrows walk, no ring",
    async run(e, t) {
      await go(e, t, "Applications");
      await e.click(`css=${TERM}`);
      await t.until(() => typing(e), "a click does not give the terminal the keyboard");
      for (const close of [() => e.key("escape"), () => e.click(`css=${TERM}`)]) {
        whole(t, await t.frames(`const m = document.querySelector('[role="menu"]'); return m ? ["Paste", "Select all", "Show as text"].every((w) => m.innerText.includes(w)) : null;`, () => e.click(`css=${TERM}`, { button: "right" }), 400), "the terminal's menu");
        t.ok(!(await typing(e)), "the terminal has the keyboard while its menu is open");
        t.ok(await e.js(`return [document.querySelector("${TERM}"), ...(function* (n) { while ((n = n.parentElement)) yield n; })(document.querySelector("${TERM}"))].every((n) => getComputedStyle(n).outlineStyle === "none" || !parseFloat(getComputedStyle(n).outlineWidth))`), "a ring around the terminal");
        t.ok(await e.js(`return [...document.querySelectorAll('[role="menu"] *')].every((n) => n.scrollWidth <= n.clientWidth + 1 || getComputedStyle(n).overflow === "visible")`), "a word in the menu is cut");
        await close();
        await calm(e, t, "the terminal's menu");
        await t.until(() => typing(e), "the keyboard did not go back to the terminal");
      }
      await e.key("ctrl+u");
      await e.type("echo two");
      t.ok(/% echo two\s*$/.test((await screen(e)).trimEnd()), "a key pressed in the menu reached the shell");
      await calm(e, t, "Terminal text");
      await t.until(() => typing(e), "the keyboard did not go back after the text");
      await e.key("ctrl+u");
      // With the keyboard alone: the first that can be chosen, then on.
      await e.click(`css=${TERM}`, { button: "right" });
      await sleep(300);
      await e.key("arrowup");
      await e.key("enter");
      whole(t, await t.frames(drawer, async () => {}, 500), "Show as text from the keyboard");
      await e.key("escape");
      await calm(e, t, "Terminal text");
    },
  },
  {
    name: "Terminal text in a small window: Copied stands before the drawer, not on its title",
    async run(e, t) {
      await go(e, t, "Applications");
      await e.resize(1000, 700);
      try {
        await e.click(`css=${TERM}`);
        await e.click(`css=${FRONT} [data-focused] [aria-label="More"]`);
        await e.click("Select and copy text");
        await e.point("Copy screen");
        await sleep(600);
        await e.click("Copy screen");
        await t.until(() => e.js(`return !!document.querySelector(".fg-toast[data-state=open]")`), "nothing is said");
        await sleep(400);
        const [note, drawer] = await e.js(`return [".fg-toast", ".fg-drawer__panel"].map((x) => { const r = document.querySelector(x).getBoundingClientRect(); return [r.left, r.right].map(Math.round); })`);
        t.ok(note[0] >= 0 && note[1] <= drawer[0], `the note (${note}) lies on the drawer (${drawer})`);
        await e.key("escape");
        await calm(e, t, "Terminal text");
      } finally {
        await e.resize(1440, 900);
      }
    },
  },
  {
    name: "Terminal text: from the pane's menu, both ways out, the keyboard is back in the terminal",
    async run(e, t) {
      await go(e, t, "Applications");
      await e.click(`css=${TERM}`);
      for (const close of [() => e.key("escape"), () => e.click("Close", { nth: 0 }), () => e.click("xy=400,500")]) {
        await e.click(`css=${FRONT} [data-focused] [aria-label="More"]`);
        await e.click("Select and copy text");
        await e.point("Copy screen");
        t.ok(await e.js(`return document.querySelector(".na-termtext").innerText.includes("%")`), "the text is not the terminal's");
        await sleep(400);
        await close();
        await t.until(() => e.js(`return !document.querySelector(".na-reading-drawer")`), "the text did not close");
        await calm(e, t, "Terminal text");
        await t.until(() => typing(e), "the keyboard did not go back to the terminal");
        // (An ESC that got through would eat the first letter.)
        await e.key("ctrl+u");
        await e.type("whole word");
      }
      t.ok(/% whole word$/.test((await screen(e)).trimEnd()), "a key pressed outside reached the shell");
      await calm(e, t, "Terminal text");
      await e.key("ctrl+u");
    },
  },
  {
    name: "its size: no second scrollbar, no work in an idle shell, its text stays when the pane changes",
    async run(e, t) {
      await go(e, t, "Applications");
      await e.click(`css=${TERM}`);
      await e.key("ctrl+u");
      await e.type("echo here-it-stays");
      await e.key("enter");
      t.equal(await e.js(`const v = document.querySelector("${TERM} .xterm-viewport"); return v.offsetWidth - v.clientWidth`), 0, "a second scrollbar's width");
      await sleep(6500);
      const status = `return document.querySelector("${FRONT} [data-focused] .na-pane__status")?.innerText ?? ""`;
      t.equal(await e.js(status), "", "the shell is idle");
      const seen = await t.frames(`return !!document.querySelector("${FRONT} [data-focused] .na-pane__status, ${FRONT} [data-focused] .fg-intelligence-light.is-active")`, async () => {
        await e.key("cmd+enter");
        await sleep(1500);
        await e.key("cmd+enter");
        await sleep(1500);
        await e.resize(1200, 800);
      }, 1800);
      t.ok(!seen.some(Boolean), "a new size is shown as work");
      await e.resize(1440, 900);
      await rest(e, t);
      t.ok((await screen(e)).split("\n").some((l) => l.trim() === "here-it-stays"), "the text is gone, or an earlier key was lost");
      await calm(e, t, "Terminal text");
    },
  },
  {
    name: "its first column stands under the symbol of the pane's head",
    async run(e, t) {
      await go(e, t, "Applications");
      const got = await e.js(`const x = document.querySelector("${TERM}"); const pane = x.closest(".na-pane"); const s = x.querySelector(".xterm-screen").getBoundingClientRect().left; const p = pane.getBoundingClientRect().left; const head = [...pane.querySelectorAll(".na-pane__head svg, .na-pane__head img")].find((i) => i.getBoundingClientRect().width)?.getBoundingClientRect().left; return [s - p, head === undefined ? null : head - p]`);
      t.ok(got[0] >= 16, `the text begins ${got[0]} px from the pane's edge`);
      t.ok(got[1] === null || Math.abs(got[0] - got[1]) <= 2, `the text at ${got[0]}, the symbol at ${got[1]}`);
    },
  },
];
