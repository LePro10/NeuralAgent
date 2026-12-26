// Who has the keyboard: what is on top, and always what is seen. A shortcut never reaches a pane that is covered, by a
// zoomed one or by a dialog, and a letter typed for a pane that is still on its way is not lost.
import { appendFileSync, readFileSync } from "node:fs";
import { sleep } from "../../lib.mjs";
import { FRONT, go, rest as wallRest, tiles } from "./panes.mjs";
import { rest } from "./shell.mjs";

/** The agent the keyboard is with, and what stands in its field. */
const at = (e) => e.js(`const a = document.activeElement, p = a.closest(".na-pane"); return { agent: p?.querySelector(".na-pane__title")?.innerText.trim() ?? null, text: a.value ?? null };`);
const chosen = (e) => e.js(`return document.querySelector(".na-side__nav .fg-nav__item.is-active")?.innerText.trim().split("\\n")[0]`);
const shape = async (e) => JSON.stringify([await tiles(e), await e.js(`return document.querySelector("${FRONT}")?.dataset.wall`)]);
const layers = (e) => e.js(`return [...document.querySelectorAll(":is(.fg-dialog, .fg-command)[data-state=open]")].map((x) => x.matches(".fg-command") ? "palette" : x.innerText.trim().split("\\n")[0])`);
const clear = async (e) => {
  // (⌘A is the Edit menu's: a key handed to the page does not go through it.)
  await e.js(`document.activeElement.select(); return true`);
  await e.key("backspace");
};
/** A stand-in agent asks (or is as it was again). */
const asks = (e, name, on) => {
  const { S } = JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));
  return import("../../ask/kit.mjs").then(({ bash }) => appendFileSync(`${e.home}-cli/ctl/${S[name]}.jsonl`, `${JSON.stringify(on ? { op: "cards", cards: [bash(`pnpm test ${name}`)] } : { op: "reset" })}\n`));
};
const waiting = (e) => e.js(`return Number(document.querySelector(".na-side__nav .fg-badge")?.innerText.trim() ?? 0)`);

export const cases = [
  {
    name: "the numbers are the sidebar's; in a zoom ⌘1-9 show the pane they go to, and ⌘W is about the one on screen",
    async run(e, t) {
      await go(e, t, "wall");
      const agents = await e.js(`return [...[...document.querySelectorAll(".na-side__nav .fg-nav__node")].find((n) => n.querySelector(".na-side__words")?.textContent === "wall").querySelectorAll(".fg-nav__sub .na-side__words")].map((x) => x.textContent)`);
      t.equal(agents.length, 4, "agents of the wall in the sidebar");
      for (let i = 0; i < 4; i++) {
        await e.key(`cmd+${i + 1}`);
        await t.until(async () => (await at(e)).agent === agents[i], `cmd+${i + 1} is not ${agents[i]}`);
      }
      await e.key("cmd+enter");
      await wallRest(e, t);
      for (const i of [1, 0, 2]) {
        await e.key(`cmd+${i + 1}`);
        await e.type("hey");
        await t.until(async () => (await at(e)).text === "hey", async () => `what is typed in a zoom does not arrive: ${JSON.stringify(await at(e))}`);
        t.equal((await at(e)).agent, agents[i], "the agent it was typed for");
        t.equal([(await tiles(e)).length, await e.js(`return document.querySelector("${FRONT} .na-tile[data-zoomed] .na-pane__title").innerText.trim()`), await chosen(e)], [1, agents[i], agents[i]], "panes on screen, the zoomed one, the row in the sidebar");
        await clear(e);
      }
      await e.key("cmd+w");
      await t.until(async () => (await layers(e))[0] === `Stop ${agents[2]}?`, "⌘W does not ask about the agent on screen");
      await e.key("escape");
      await rest(e, t);
      // A row of the sidebar does the same.
      await e.click(agents[3]);
      await t.until(async () => (await at(e)).agent === agents[3], "a click on a row does not go there in a zoom");
      t.equal((await tiles(e)).length, 1, "panes on screen after a click on a row");
      await e.key("cmd+enter");
      await wallRest(e, t);
      t.equal((await tiles(e)).length, 4, "panes after the zoom");
    },
  },
  {
    name: "behind the palette, a question or Settings no shortcut reaches the page",
    async run(e, t) {
      await go(e, t, "Applications");
      const was = await shape(e);
      const KEYS = ["cmd+w", "cmd+d", "cmd+\\", "cmd+t", "cmd+n", "cmd+enter", "cmd+1", "cmd+2", "cmd+j", "cmd+b", "cmd+["];
      const nothing = async (what, open, keys = KEYS) => {
        for (const k of keys) {
          await e.key(k);
          await sleep(60);
          t.equal([await layers(e), (await shape(e)) === was, await e.js(`return !document.querySelector(".is-sidebar-collapsed")`)], [open, true, true], `${k} over ${what}: what is open, the wall, the sidebar`);
        }
      };
      await e.key("cmd+k");
      await t.until(async () => (await layers(e)).length === 1, "no palette");
      await nothing("the palette", ["palette"], KEYS.filter((k) => k !== "cmd+enter")); // (Return is Return there, with ⌘ too)
      await e.type("usa");
      t.equal(await e.js(`return document.activeElement.matches(".fg-command input") && document.activeElement.value`), "usa", "the palette's field");
      // ⌘, goes on to Settings, ⌘K from there to the palette: one takes the other's place.
      await e.key("cmd+,");
      await t.until(async () => JSON.stringify(await layers(e)) === `["Settings"]`, "⌘, over the palette is not Settings alone");
      await sleep(400);
      const rows = KEYS.filter((k) => k !== "cmd+w");
      for (const k of rows) {
        await e.key(k);
        await sleep(60);
        t.equal([await layers(e), (await shape(e)) === was], [["Settings"], true], `${k} over Settings`);
      }
      await e.key("cmd+k");
      await t.until(async () => JSON.stringify(await layers(e)) === `["palette"]`, "⌘K over Settings is not the palette alone");
      await e.key("cmd+k");
      await rest(e, t);
      for (const k of ["cmd+,", "cmd+w"]) {
        await e.key("cmd+,");
        await t.until(async () => (await layers(e))[0] === "Settings", "no Settings");
        await e.key(k);
        await t.until(async () => !(await layers(e)).length, `${k} does not close Settings`);
        await rest(e, t);
      }
      // A question.
      await e.click(`xy=${(await tiles(e))[1][1] + 100},${(await tiles(e))[1][2] + 200}`);
      await e.key("cmd+w");
      await t.until(async () => (await layers(e))[0]?.startsWith("Stop "), "no question");
      await nothing("the question", await layers(e));
      for (const k of ["cmd+k", "cmd+,"]) {
        const q = await layers(e);
        await e.key(k);
        await sleep(80);
        t.equal(await layers(e), q, `${k} over the question`);
      }
      await e.key("escape");
      await rest(e, t);
      t.equal(await shape(e), was, "the wall afterwards");
    },
  },
  {
    name: "a shortcut closes the menu that is open and does its work",
    async run(e, t) {
      await go(e, t, "Applications");
      const n = (await tiles(e)).length;
      const menus = () => e.js(`return document.querySelectorAll('[role="menu"]').length`);
      await e.click("Layout");
      await t.until(menus, "no menu");
      await e.key("cmd+d");
      await t.until(async () => (await tiles(e)).length === n + 1, "⌘D over a menu does not split");
      await t.until(async () => !(await menus()), "the menu stays");
      await wallRest(e, t);
      await e.click("New agent");
      await t.until(menus, "no menu");
      await e.key("cmd+k");
      await t.until(async () => (await layers(e))[0] === "palette" && !(await menus()), "⌘K does not take the menu's place");
      await e.key("escape");
      await rest(e, t);
      await e.key("cmd+w");
      await t.until(async () => (await tiles(e)).length === n, "the empty pane does not close");
      await wallRest(e, t);
    },
  },
  {
    name: "letters typed right after a pick are in the agent's field, all of them, also when its workspace has to be built",
    fresh: true,
    async run(e, t) {
      await e.key("cmd+k");
      await e.type("release notes");
      await t.until(() => e.js(`return document.querySelector('.fg-command [role="option"]')?.innerText.includes("Write the release notes")`), "the agent is not found");
      await e.key("enter");
      await e.type("qwerty");
      await t.until(async () => (await at(e)).text === "qwerty", async () => `not all letters arrived: ${JSON.stringify(await at(e))}`);
      t.equal((await at(e)).agent, "Write the release notes", "the agent they are for");
      await clear(e);
      // And after a click on a workspace that nobody has opened yet.
      await e.click("api-server");
      await e.type("asdf");
      await t.until(async () => (await at(e)).text === "asdf", async () => `not all letters arrived after a click: ${JSON.stringify(await at(e))}`);
      await clear(e);
    },
  },
  {
    name: "⌘J goes to every agent that waits, also to two in one wall, and its row is in sight",
    async run(e, t) {
      const n = await waiting(e);
      try {
        await asks(e, "wall1", true);
        await asks(e, "wall3", true);
        await t.until(async () => (await waiting(e)) === n + 2, "the two do not ask", 9000);
        await e.resize(1140, 560);
        await e.click("Usage");
        await sleep(400);
        const been = [];
        for (let i = 0; i < 2 * (n + 2); i++) {
          await e.key("cmd+j");
          await sleep(900);
          been.push(await chosen(e));
          const seen = await e.js(`const r = document.querySelector(".na-side__nav .fg-nav__item.is-active").getBoundingClientRect(), s = document.querySelector(".fg-shell__sidebar-scroll").getBoundingClientRect(); return r.top >= s.top && r.bottom <= s.bottom + 1;`);
          t.ok(seen, `the row of ${been.at(-1)} is out of sight`);
        }
        t.equal([new Set(been.slice(0, n + 2)).size, been.slice(n + 2)], [n + 2, been.slice(0, n + 2)], `the agents visited (${been.join(", ")})`);
      } finally {
        await asks(e, "wall1", false);
        await asks(e, "wall3", false);
        await e.resize(1440, 900);
      }
      await t.until(async () => (await waiting(e)) === n, "the count does not go back", 9000);
    },
  },
  {
    name: "the palette shows ⌘2 for Usage only where it goes there",
    async run(e, t) {
      const key = async () => {
        await e.key("cmd+k");
        await e.type("usage");
        await t.until(() => e.js(`return document.querySelector('.fg-command [role="option"]')?.innerText.startsWith("Usage")`), "Usage is not found");
        const k = await e.js(`return document.querySelector('.fg-command [role="option"]').querySelector(".fg-kbd")?.innerText.replace(/\\s/g, "") ?? null`);
        await e.key("escape");
        await rest(e, t);
        return k;
      };
      await go(e, t, "wall");
      t.equal(await key(), null, "a shortcut that would go to a pane");
      await e.click("Agents");
      await sleep(300);
      t.equal(await key(), "Command2", "the shortcut on a page");
      await e.key("cmd+2");
      await t.until(async () => (await chosen(e)) === "Usage", "⌘2 on a page is not Usage");
    },
  },
];
