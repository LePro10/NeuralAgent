// The command palette (cmd+K): comes up whole, finds, goes there, and leaves nothing behind.
import { sleep } from "../../lib.mjs";
import { FLOAT, comesAsOne, rest } from "./shell.mjs";

const ROWS = `[...document.querySelectorAll('.fg-command [role="option"]')]`;
const rows = (e) => e.js(`return ${ROWS}.map((x) => x.innerText.trim().split("\\n")[0])`);
const open = async (e, t, words) => {
  await e.key("cmd+k");
  await t.until(() => e.js(`return document.activeElement.matches(".fg-command input")`), "the palette does not take the keyboard");
  if (!words) return;
  await e.type(words);
  await t.until(async () => (await e.js(`return document.querySelector(".fg-command input").value`)) === words, "the words do not arrive");
  await sleep(150);
};
const title = (e) => e.js(`return [...document.querySelectorAll(".na-bar__title, .na-sheet h1")].find((x) => x.checkVisibility())?.textContent`);

export const cases = [
  {
    name: "it comes up whole, the first time like the second; Escape and a click beside it close it",
    fresh: true,
    async run(e, t) {
      for (const close of [() => e.key("escape"), () => e.click("xy=1300,700")]) {
        const seen = await t.frames(`const f = (() => { ${FLOAT(".fg-command")} })(); return f && { ...f, rows: ${ROWS}.length };`, () => e.key("cmd+k"), 700);
        comesAsOne(t, seen, "the palette", { from: 0 });
        t.equal(new Set(seen.map((f) => f.rows)).size, 1, "lists on the way in");
        const going = await t.frames(`const c = document.querySelector(".fg-command .fg-swell__window"); return c && { rows: ${ROWS}.length, h: c.offsetHeight };`, close, 600);
        t.equal([...new Set(going.map((f) => `${f.rows} rows, ${f.h} px`))], [`${seen.at(-1).rows} rows, ${seen.at(-1).h} px`], "the palette on its way out");
        await rest(e, t);
      }
    },
  },
  {
    name: "cmd+K: out of Search in the sidebar and back into it; without a sidebar in its place",
    async run(e, t) {
      const look = `const c = document.querySelector(".fg-command .fg-swell__window"), s = document.querySelector(".na-side__search").getBoundingClientRect(); if (!c) return null; const r = c.getBoundingClientRect(); return { w: r.width, far: Math.round(Math.hypot(r.x + r.width / 2 - s.x - s.width / 2, r.y + r.height / 2 - s.y - s.height / 2)) };`;
      const coming = await t.frames(look, () => e.key("cmd+k"), 900);
      const going = await t.frames(look, () => e.key("escape"), 900);
      const near = (all) => Math.min(...all.map((f) => f.far));
      t.ok(near(coming) < 160 && near(going) < 60, `it starts ${near(coming)} px and ends ${near(going)} px from Search`);
      await rest(e, t);
      await e.key("cmd+b");
      await rest(e, t);
      const inPlace = await t.frames(look, () => e.key("cmd+k"), 900);
      t.ok(Math.min(...inPlace.map((f) => f.w)) > 500, "with the sidebar away it comes from somewhere");
      await e.key("escape");
      await rest(e, t);
      await e.key("cmd+b");
      await rest(e, t);
    },
  },
  {
    name: "it closes the menus that are open, and one Escape closes one thing",
    async run(e, t) {
      const menus = () => e.js(`return document.querySelectorAll(".fg-poured.is-out").length`);
      for (const open of [() => e.click("wall", { button: "right" }), () => e.click("css=.na-bar__actions [aria-haspopup], .na-bar__slot [aria-haspopup]")]) {
        await open();
        await t.until(menus, "no menu opens");
        await e.key("cmd+k");
        await t.until(() => e.js(`return document.activeElement.matches(".fg-command input")`), "the palette does not take the keyboard");
        await t.until(async () => !(await menus()), "a menu stays open over the palette");
        await e.key("escape");
        await rest(e, t);
      }
      await e.key("cmd+,");
      await t.until(() => e.js(`return !!document.querySelector(".na-settings")`), "Settings does not open");
      await sleep(400);
      await e.key("cmd+k");
      await t.until(() => e.js(`return document.activeElement.matches(".fg-command input")`), "the palette does not open over Settings");
      await e.key("escape");
      await t.until(() => e.js(`return !document.querySelector(".fg-command")`), "Escape does not close the palette");
      t.ok(await e.js(`return document.querySelector(".fg-dialog")?.dataset.state === "open"`), "one Escape closed Settings too");
      await e.key("escape");
      await rest(e, t);
    },
  },
  {
    name: "typing filters, the arrows choose, Return goes there; the words are gone the next time",
    async run(e, t) {
      await e.click("wall");
      await sleep(400);
      await open(e, t);
      const all = await rows(e);
      await e.type("usa");
      await t.until(async () => (await rows(e))[0] === "Usage", "Usage is not found");
      t.ok((await rows(e)).length < all.length, "nothing is filtered");
      await e.key("enter");
      await t.until(async () => (await title(e)) === "Usage", "Return does not go to Usage");
      await rest(e, t);
      await open(e, t);
      t.equal(await e.js(`return document.querySelector(".fg-command input").value`), "", "the words of last time");
      const on = () => e.js(`return ${ROWS}.findIndex((x) => x.getAttribute("aria-selected") === "true")`);
      t.equal(await on(), 0, "the chosen row");
      await e.key("arrowdown");
      await e.key("arrowdown");
      await t.until(async () => (await on()) === 2, "the arrows do not choose");
      await e.key("arrowup");
      await t.until(async () => (await on()) === 1, "the arrows do not go back");
      await e.type("zzzzqq");
      await t.until(async () => !(await rows(e)).length, "nonsense finds something");
      t.ok(await e.js(`return document.querySelector(".fg-command").innerText.trim().length > 5`), "an empty list says nothing");
      await e.key("escape");
      await rest(e, t);
    },
  },
  {
    name: "every kind of row does what it says: workspace, page, agent, Settings section, Files, sidebar, Add workspace",
    async run(e, t) {
      const go = async (words, first) => {
        await open(e, t, words);
        await t.until(async () => (await rows(e))[0] === first, `"${words}" does not find ${first} first`);
        await e.click(`css=.fg-command [role="option"]`);
        await t.until(() => e.js(`return !document.querySelector(".fg-command")`), `${first}: the palette stays`);
      };
      await go("landing-site", "landing-site");
      await t.until(async () => e.js(`return !!document.querySelector(".fg-nav__node:has(> .fg-nav__clip [aria-current]) .na-side__ws")?.innerText.includes("landing-site")`), "the workspace does not open");
      await go("agents", "Agents");
      await t.until(async () => (await title(e)) === "Agents", "Agents does not open");
      await go("appearance", "Appearance");
      await t.until(() => e.js(`return document.querySelector('.fg-dialog [role="dialog"]')?.innerText.includes("Interface size")`), "Settings does not open on Appearance");
      await sleep(300);
      await e.key("escape");
      await rest(e, t);
      await e.click("landing-site");
      await sleep(500);
      await go("files", "Files");
      const files = ".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind]) .na-files";
      await t.until(() => e.js(`return !!document.querySelector("${files}")`), "Files does not open");
      await e.click(`css=${files}__head [aria-label^="Close"]`);
      await t.until(() => e.js(`return !document.querySelector("${files}")`), "Files does not close");
      await go("hide side", "Hide sidebar");
      await t.until(() => e.js(`return document.querySelector(".fg-shell__sidebar").inert`), "the sidebar does not go");
      await go("show side", "Show sidebar");
      await t.until(() => e.js(`return !document.querySelector(".fg-shell__sidebar").inert`), "the sidebar does not come back");
      await go("add work", "Add workspace…");
      await t.until(() => e.js(`return document.querySelector(".fg-dialog")?.innerText.includes("Add workspace") || document.querySelector(".fg-dialog")?.innerText.includes("folder")`), "Add workspace does not open");
      await sleep(300);
      await e.key("escape");
      await rest(e, t);
    },
  },
  {
    name: "it keeps the keyboard while the page behind it is still coming; the agent that is picked has it then",
    fresh: true,
    async run(e, t) {
      const has = () => e.js(`const a = document.activeElement; return { where: a.matches(".fg-command input") ? "palette" : a.matches(".fg-composer__input") ? a.closest(".na-pane").querySelector(".na-pane__head").innerText.trim().split("\\n")[0] : a.className, text: a.value };`);
      await e.click("wall");
      await e.key("cmd+k");
      await e.type("audit the f");
      await sleep(1200);
      t.equal(await has(), { text: "audit the f", where: "palette" }, "the keyboard");
      await e.key("enter");
      await t.until(async () => (await has()).where === "Audit the forms", "the agent that was picked does not get the keyboard");
      await e.type("x");
      await t.until(async () => (await has()).text === "x", "what is typed does not arrive there");
      await e.key("backspace");
      await rest(e, t);
    },
  },
  {
    name: "the next agent that needs you is one row away",
    async run(e, t) {
      await e.click("Usage");
      await sleep(300);
      await open(e, t, "next");
      await t.until(async () => (await rows(e))[0]?.startsWith("Next agent"), "the row is not there");
      await e.key("enter");
      await t.until(() => e.js(`return [...document.querySelectorAll(".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind])")].some((w) => w.innerText.includes("rm -rf dist"))`), "it does not lead to the agent that asks");
      await rest(e, t);
    },
  },
];
