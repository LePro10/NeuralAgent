// The workspace's bar: tabs, their dialogs and menus, Layout, New agent, the branch.
import { sleep } from "../../lib.mjs";
import { leaves } from "./shell.mjs";
import { FRONT, focused, go, rest, tiles } from "./panes.mjs";

/** The stand-in: never one of the real agents this computer may have. */
export const AGENT = 'css=[role="dialog"] [aria-label="Start Claude Code (cli.mjs)"]';
export const STOP = "css=.fg-dialog__action--destructive";
const names = (e) => e.js(`return [...document.querySelectorAll(".na-wsbar__tabs [role=tab]")].map((t) => t.querySelector(".na-wsbar__label").innerText.replace(/\\s+/g, " ").trim());`);
const front = (e) => e.js(`return document.querySelector(".na-wsbar__tabs [role=tab][aria-selected=true] .na-wsbar__label")?.innerText.replace(/\\s+/g, " ").trim();`);
export const inPane = (e) => e.js(`return !!document.activeElement?.closest("${FRONT} [data-pane-id]")`);
/** Nothing floats, and nothing of what floated is left. */
export const calm = (e, t, what) => t.until(() => e.js(`return !document.querySelector('.fg-dialog, [role="menu"], .fg-swell, .fg-poured, [data-fg-context-open]')`), `${what} left something behind`);
/** What floats is whole in every frame it is there, and moves one way. */
export const whole = (t, seen, what) => {
  t.ok(seen.length > 5, `${what} did not come`);
  t.ok(seen.every(Boolean), `${what} was empty in ${seen.filter((x) => !x).length} of ${seen.length} frames`);
};
const dialog = (words) => `const d = document.querySelector('[role="dialog"]'); return d ? ${JSON.stringify(words)}.every((w) => d.innerText.includes(w)) : null;`;
const menu = (words) => `const m = document.querySelector('[role="menu"]'); return m ? ${JSON.stringify(words)}.every((w) => m.textContent.includes(w)) : null;`; // (it pours out of its button: its words come with it)
const emptyTab = async (e, t) => {
  const n = (await names(e)).length;
  await e.key("cmd+t");
  await e.click("Empty tab");
  await t.until(async () => (await names(e)).length === Math.max(2, n + 1), "no new tab");
  await calm(e, t, "New tab");
};

export const cases = [
  {
    name: "New tab: whole, closes by Escape, cross and a click beside it, and the keyboard goes back",
    async run(e, t) {
      await go(e, t, "landing-site");
      await e.click("css=.fg-composer__input");
      for (const close of [() => e.key("escape"), () => e.click("Close"), () => e.click("xy=1100,820")]) {
        whole(t, await t.frames(dialog(["New tab", "Terminal", "Preview", "Empty tab"]), () => e.key("cmd+t"), 500), "New tab");
        t.ok(await e.js(`return document.activeElement.matches(".na-picks__row[data-first]")`), "Enter would not start the default agent");
        await close();
        await calm(e, t, "New tab");
        await t.until(() => e.js(`return document.activeElement.matches(".fg-composer__input")`), "the keyboard did not go back to the prompt bar");
      }
    },
  },
  {
    name: "tabs: free names, a click gives the keyboard to the pane, the arrows walk, Enter goes in",
    async run(e, t) {
      await go(e, t, "landing-site");
      for (let i = 0; i < 3; i++) await emptyTab(e, t);
      t.equal(await names(e), ["Main", "Tab 2", "Tab 3", "Tab 4"], "the names of new tabs");
      t.ok(await inPane(e), "the keyboard is not in the new tab's pane");
      await e.click("css=.na-wsbar__tabs [role=tab]:nth-of-type(2)");
      await t.until(async () => (await front(e)) === "Tab 2", "the click did not change tabs");
      await e.click("css=.na-wsbar__tabs [aria-selected=true] .na-wsbar__close");
      await t.until(async () => (await names(e)).length === 3, "the cross did not close the tab");
      await emptyTab(e, t);
      t.equal(await names(e), ["Main", "Tab 3", "Tab 4", "Tab 2"], "the lowest free number");
      await e.click("css=.na-wsbar__tabs [role=tab]:nth-of-type(1)");
      await t.until(async () => (await front(e)) === "Main" && (await inPane(e)), "a click on a tab did not bring the keyboard into its pane");
      const first = await e.js(`const t = document.querySelector(".na-wsbar__tabs [role=tab]").getBoundingClientRect().left; return [".na-wsbar__tabs", ".na-bar__slot"].map((x) => document.querySelector(x).getBoundingClientRect().left - t);`);
      t.ok(first.every((x) => x <= 0.5), `the first tab's fill is cut off (${first})`);
      // The arrows, as in every tab strip.
      await e.js(`document.querySelector(".na-wsbar__tabs [aria-selected=true]").focus(); return true;`);
      for (const want of ["Tab 3", "Tab 4", "Tab 2"]) {
        await e.key("arrowright");
        await t.until(async () => (await front(e)) === want, `the arrow did not go on to ${want}`);
        await sleep(250);
        t.ok(await e.js(`return !!document.activeElement.closest(".na-wsbar__tabs")`), `the keyboard left the strip at ${want}`);
      }
      await e.key("enter");
      await t.until(() => inPane(e), "Enter did not go into the pane");
      await e.key("cmd+[");
      await t.until(async () => (await front(e)) === "Tab 4" && (await inPane(e)), "⌘[ did not go back one tab with the keyboard");
      // The strip gets narrow: the tab in front stays in sight.
      await e.click("css=.na-wsbar__tabs [role=tab]:nth-of-type(4)");
      for (let i = 0; i < 4; i++) await emptyTab(e, t);
      await e.resize(1000, 650);
      await sleep(300);
      const cut = await e.js(`const s = document.querySelector(".na-wsbar__tabs").getBoundingClientRect(); const r = document.querySelector(".na-wsbar__tabs [aria-selected=true]").getBoundingClientRect(); return [r.left - s.left, s.right - r.right].map(Math.round);`);
      t.ok(cut[0] >= -1 && cut[1] >= -1, `the tab in front is out of sight: ${cut}`);
      await e.resize(1440, 900);
      await sleep(300);
      // Its menu closes the others.
      for (let n = (await names(e)).length; n > 1; n--) {
        await e.click(`css=.na-wsbar__tabs [role=tab]:nth-of-type(${n})`, { button: "right" });
        await e.click("Close tab");
        await t.until(async () => (await names(e)).length === (n === 2 ? 0 : n - 1), "Close tab in its menu did nothing");
        await calm(e, t, "the tab's menu"); // (or the next "Close tab" is the word in the menu that is leaving)
        await calm(e, t, "the tab's menu");
      }
      t.ok(await e.js(`return !document.querySelector(".na-wsbar__tabs")`), "one tab needs no strip");
    },
  },
  {
    name: "an agent in a new tab: Starting, then the agent, never the choice again; equal names are numbered",
    async run(e, t) {
      await go(e, t, "landing-site");
      for (const want of [["Main", "Claude Code"], ["Main", "Claude Code", "Claude Code 2"]]) {
        await e.key("cmd+t");
        await e.point(AGENT);
        const seen = await t.frames(`const p = document.querySelector("${FRONT} .na-pane__body"); return document.querySelector(".na-wsbar__tabs [aria-selected=true]")?.innerText.startsWith("Claude Code") && p ? !p.querySelector(".na-launch") : null;`, () => e.click(AGENT), 1500);
        t.ok(seen.length > 5 && seen.every(Boolean), `the launcher stood in the new tab in ${seen.filter((x) => !x).length} of ${seen.length} frames`);
        t.equal(await names(e), want, "the tabs");
      }
      await t.until(() => e.js(`return document.activeElement.matches(".fg-composer__input")`), "the keyboard is not in the new agent's prompt bar");
      // Closing one asks, and the tab keeps its words meanwhile.
      const words = `const l = document.querySelectorAll(".na-wsbar__tabs .na-wsbar__label")[2]; return l ? getComputedStyle(l).visibility === "visible" && +getComputedStyle(l.closest("[role=tab]")).opacity === 1 && l.getClientRects().length > 0 : null;`;
      const asked = await t.frames(words, () => e.click("css=.na-wsbar__tabs [aria-selected=true] .na-wsbar__close"), 500);
      t.ok(asked.every(Boolean), "the tab lost its name while its dialog asks");
      await e.click("Cancel");
      await calm(e, t, "Cancel");
      t.equal((await names(e)).length, 3, "tabs after Cancel");
      for (const n of [2, 0]) {
        await e.click("css=.na-wsbar__tabs [aria-selected=true] .na-wsbar__close");
        await e.click(STOP);
        await t.until(async () => (await names(e)).length === n, "Stop and close did not close the tab");
        await calm(e, t, "Stop and close");
        if (n && (await front(e)) !== "Claude Code") await e.click("css=.na-wsbar__tabs [role=tab]:nth-of-type(2)");
      }
    },
  },
  {
    name: "a tab is renamed: by double click and from its menu; Escape leaves it as it was",
    async run(e, t) {
      await go(e, t, "landing-site");
      await emptyTab(e, t);
      const tab = "css=.na-wsbar__tabs [role=tab]:nth-of-type(2)";
      const shown = `return document.querySelectorAll(".na-wsbar__tabs [role=tab]")[1]?.innerText.includes("Tab 2") && getComputedStyle(document.querySelectorAll(".na-wsbar__label")[1]).visibility === "visible"`;
      await e.click(tab, { count: 2 });
      await t.until(() => e.js(`const a = document.activeElement; return a.matches('[role="dialog"] input') && a.value === "Tab 2" && a.selectionEnd - a.selectionStart === 5`), "the name is not ready to be typed over");
      t.ok(await e.js(shown), "the tab lost its name while its dialog asks");
      await e.type("Docs");
      await e.key("enter");
      await calm(e, t, "Rename");
      await t.until(async () => (await names(e))[1] === "Docs", "the tab was not renamed");
      await e.click(tab, { button: "right" });
      await e.click("Rename tab…");
      await t.until(() => e.js(`return document.activeElement.matches('[role="dialog"] input') && document.activeElement.value === "Docs"`), "the dialog did not come from the menu");
      await e.type("Nothing");
      const at = await e.js(`const r = document.querySelectorAll(".na-wsbar__tabs [role=tab]")[1].getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`);
      const { to } = await leaves(e, t, () => e.key("escape"));
      t.ok(Math.hypot(to.x - at[0], to.y - at[1]) < 90, `it does not go back into its tab: ${JSON.stringify({ to, at })}`);
      await calm(e, t, "Rename, left by Escape,");
      t.equal((await names(e))[1], "Docs", "the name after Escape");
      await e.click("css=.na-wsbar__tabs [aria-selected=true] .na-wsbar__close");
      await t.until(async () => !(await names(e)).length, "the tab did not close");
    },
  },
  {
    name: "Layout: one column of words, splits, a grid, evens out; closes by Escape and a click beside it",
    async run(e, t) {
      await go(e, t, "Applications");
      const before = await tiles(e);
      for (const close of [() => e.key("escape"), () => e.click("xy=700,860")]) {
        whole(t, await t.frames(menu(["Split right", "16 panes", "New tab"]), () => e.click("Layout"), 500), "Layout");
        const left = await e.js(`return [...new Set([...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].map((r) => { const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode()) && !n.data.trim()); const g = document.createRange(); g.selectNodeContents(n); return Math.round(g.getBoundingClientRect().left); }))]`);
        t.equal(left.length, 1, `the words start at ${left}`);
        await close();
        await calm(e, t, "Layout");
        t.ok(await inPane(e), "the keyboard did not go back to the pane");
      }
      await e.click("Layout");
      await e.click("Split down");
      await t.until(async () => (await tiles(e)).length === before.length + 1, "Split down did nothing");
      await rest(e, t);
      await e.click("Layout");
      await e.click("4 panes");
      await t.until(async () => (await tiles(e)).length === 4, "no grid of four");
      await rest(e, t);
      const grid = await tiles(e);
      t.ok(Math.abs(grid[0][3] - grid[3][3]) <= 1 && Math.abs(grid[0][4] - grid[3][4]) <= 1, "the grid is not even");
      t.ok(await inPane(e), "the keyboard is not in a pane");
      for (const n of [3, 2]) {
        const empty = await e.js(`return [...document.querySelectorAll("${FRONT} .na-tile:has(.na-launch) [data-pane-id]")].pop().dataset.paneId`);
        const box = (await tiles(e)).find((b) => b[0] === empty);
        await e.click(`xy=${box[1] + 120},${box[2] + 20}`);
        t.equal(await focused(e), empty, "a click on a header gives its pane the keyboard");
        await e.key("cmd+w");
        await t.until(async () => (await tiles(e)).length === n, "⌘W did not close the empty pane");
        await rest(e, t);
      }
      await e.click("Layout");
      await e.click("Even out");
      await rest(e, t);
    },
  },
  {
    name: "New agent, the branch and Files in the bar",
    async run(e, t) {
      await go(e, t, "landing-site");
      t.ok(/^\S+( · \d+)?$/.test(await e.js(`return document.querySelector(".na-wsbar__branch")?.innerText.trim() ?? ""`)), "the branch button says no branch");
      for (const close of [() => e.key("escape"), () => e.click("xy=700,860")]) {
        whole(t, await t.frames(menu(["Terminal", "Install agents"]), () => e.click("New agent"), 500), "New agent");
        t.ok(await e.js(`return document.querySelector(".na-wsbar__new").innerText.includes("New agent")`), "the button lost its words");
        await close();
        await calm(e, t, "New agent");
      }
      await e.click("New agent");
      await e.click('css=[role="menu"] [role="menuitem"]:nth-last-of-type(4)');
      await t.until(async () => (await tiles(e)).length === 2, "no pane for the new agent");
      await rest(e, t);
      await t.until(() => e.js(`return document.activeElement.matches(".xterm-helper-textarea")`), "the keyboard is not in the new terminal");
      await e.key("cmd+w");
      await e.click(STOP);
      await calm(e, t, "Stop and close");
      await t.until(async () => (await tiles(e)).length === 1, "the terminal did not close");
      await e.click("Files");
      await t.until(async () => (await tiles(e)).length === 2, "no files pane");
      await e.key("cmd+w");
      await t.until(async () => (await tiles(e)).length === 1, "the files pane did not close");
      await rest(e, t);
      // (Nobody has the keyboard when it opens: the pane has it when it closes.)
      await e.js(`document.activeElement.blur(); return true;`);
      // (Also when they are closed before they are there: the list takes no keyboard on its way out.)
      for (const wait of [600, 0, 80]) {
        await e.click("css=.na-wsbar [aria-label*='Show changes']");
        await t.until(() => e.js(`return !!document.querySelector('[role="dialog"]')`), "the changes did not open");
        await sleep(wait);
        await e.key("escape");
        await calm(e, t, "the changes");
        await t.until(() => inPane(e), "the keyboard is not back in the pane");
      }
    },
  },
];
