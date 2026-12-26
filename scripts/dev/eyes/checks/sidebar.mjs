// The sidebar: pages, workspaces and their agents, the menus of its rows, search, Add workspace, the account.
import { readFileSync } from "node:fs";
import { connect, sleep } from "../../lib.mjs";
import { FLOAT, comesAsOne, inPlace, leaves, rest } from "./shell.mjs";

const NAV = ".na-side__nav";
/** The row with this name: its value, and what a click on it aims at. */
const row = async (e, name) => {
  const id = await e.js(`return [...document.querySelectorAll("${NAV} .fg-nav__slot")].find((s) => s.querySelector(".na-side__words")?.textContent === ${JSON.stringify(name)})?.dataset.value`);
  if (!id) throw new Error(`no row "${name}" in the sidebar`);
  return `css=${NAV} [data-value="${id}"] .fg-nav__item`;
};
const names = (e) => e.js(`return [...document.querySelectorAll("${NAV} .na-side__ws .na-side__words")].map((x) => x.textContent)`);
const chosen = `[...document.querySelectorAll(".fg-nav__item[aria-current], .fg-nav__item.is-active")].map((x) => (x.querySelector(".na-side__words") ?? x.querySelector(".fg-nav__text")).textContent).join()`;
const menu = async (e, t, name) => {
  await e.click(await row(e, name), { button: "right" });
  await t.until(() => e.js(`return !!document.querySelector("[data-fg-context-open]") && !!document.querySelector(".fg-context-menu [role=menuitem]")`), `no menu on ${name}`);
  await sleep(250);
};
/** The names of a workspace's agents. */
const agentsOf = (e, name) => e.js(`return [...[...document.querySelectorAll("${NAV} .fg-nav__node")].find((n) => n.querySelector(".na-side__words")?.textContent === ${JSON.stringify(name)}).querySelectorAll(".fg-nav__sub .na-side__words")].map((x) => x.textContent)`);
const daemon = async (e, fn) => {
  const c = await connect(e.home, { name: "eyes-check", subscribe: true });
  try {
    return await fn(c);
  } finally {
    c.close();
  }
};

export const cases = [
  {
    name: "a row is chosen with the click, in the same frame, and only one",
    async run(e, t) {
      await e.click("wall");
      await sleep(600);
      for (const [name, want] of [["landing-site", null], ["Usage", "Usage"], ["Agents", "Agents"], ["wall", null]]) {
        const seen = await t.frames(`return ${chosen};`, () => e.click(name), 400);
        const kinds = seen.filter((x, i, l) => x !== l[i - 1]);
        t.ok(kinds.length === 2 && !kinds.includes("") && !kinds.some((k) => k.includes(",")), `${name}: the selection went ${JSON.stringify(kinds)}`);
        if (want) t.equal(kinds[1], want, "the chosen row");
      }
    },
  },
  {
    name: "the chevron folds a workspace's agents away and out again, without going there",
    async run(e, t) {
      const names = await e.js(`return [...document.querySelectorAll(".na-side__nav .fg-nav__disclosure")].map((x) => x.getAttribute("aria-labelledby").split(" ").map((id) => { const y = document.getElementById(id); return y.getAttribute("aria-label") ?? y.textContent; }).join(" "))`);
      t.ok(names.length > 1 && new Set(names).size === names.length && names.every((n) => /^(Show|Hide) its agents \S/.test(n)), `what the fold buttons are called: ${names.join(", ")}`);
      await e.click("Usage");
      await sleep(500);
      const node = `[...document.querySelectorAll("${NAV} .fg-nav__node")].find((n) => n.querySelector(".na-side__words").textContent === "wall")`;
      const folded = () => e.js(`const n = ${node}; const s = n.querySelector(".fg-nav__sub"); return s.classList.contains("is-collapsed") && s.getBoundingClientRect().height < 2`);
      const id = await e.js(`return ${node}.querySelector(".fg-nav__slot").dataset.value`);
      const chevron = `css=${NAV} [data-value="${id}"] .fg-nav__disclosure`;
      const was = await folded();
      await e.click(chevron);
      await t.until(async () => (await folded()) !== was, "the chevron does nothing");
      await e.click(chevron);
      await t.until(async () => (await folded()) === was, "the chevron does not go back");
      t.equal(await e.js(`return ${chosen}`), "Usage", "the page on screen");
    },
  },
  {
    name: "a click on an agent goes to its pane, with the keyboard in it",
    async run(e, t) {
      await e.click("wall");
      await sleep(600);
      const last = await agentsOf(e, "wall");
      t.ok(last.length > 1, "the workspace on screen does not show its agents");
      for (const name of [last.at(-1), last[0]]) {
        await e.click(await row(e, name));
        await t.until(async () => (await e.js(`return ${chosen}`)) === name, `${name} is not chosen`);
        // Also a second time, when it is in front already: what is typed then lands in its prompt bar.
        for (let i = 0; i < 2; i++) {
          await e.type("x");
          await t.until(() => e.js(`const f = document.activeElement; return f.matches(".na-pane[data-focused] .fg-composer__input") && f.value === "x"`), `what is typed does not go to ${name}`);
          await e.key("backspace");
          await e.click(await row(e, name));
          await sleep(200);
        }
      }
    },
  },
  {
    name: "a workspace's menu: at the pointer, whole, gone in a moment; Rename with Enter and Escape",
    async run(e, t) {
      await e.click("wall");
      await sleep(400);
      const at = await row(e, "landing-site");
      const seen = await t.frames(FLOAT(".fg-poured:has(.fg-context-menu)"), () => e.click(at, { button: "right" }), 600);
      // (it pours out of a drop at the pointer)
      comesAsOne(t, seen, "the menu", { from: 0.03 });
      t.equal(await e.js(`return [...document.querySelectorAll(".fg-context-menu [role=menuitem]")].map((x) => x.textContent)`), ["Rename", "Pin to top", "Move up", "Move down", "Change folder…", "Copy folder path", "Remove…"], "the menu");
      const t0 = Date.now();
      await e.key("escape");
      await t.until(() => e.js(`return !document.querySelector(".fg-context-menu")`), "the menu stays", 3000);
      t.ok(Date.now() - t0 < 900, `the menu needed ${Date.now() - t0} ms to go`);
      const before = await names(e);
      for (const [typed, key, want] of [["shop", "escape", "landing-site"], ["shop", "enter", "shop"], ["landing-site", "enter", "landing-site"]]) {
        await menu(e, t, (await names(e))[before.indexOf("landing-site")]);
        await e.click("Rename");
        await t.until(() => e.js(`return document.activeElement.matches(".na-side__rename input")`), "Rename does not take the keyboard");
        await e.key("cmd+a");
        await e.type(typed);
        await e.key(key);
        await t.until(async () => (await names(e))[before.indexOf("landing-site")] === want, `after ${key} the name is not ${want}`);
        await t.until(() => e.js(`return !!document.activeElement.closest("${NAV} .fg-nav__item")`), "the keyboard is not back on the row");
      }
      await rest(e, t);
    },
  },
  {
    name: "a name that is being typed keeps the keyboard while the workspace is still coming",
    fresh: true,
    async run(e, t) {
      await e.click("wall");
      await menu(e, t, "api-server");
      await e.click("Rename");
      await t.until(() => e.js(`return document.activeElement.matches(".na-side__rename input")`), "Rename does not take the keyboard");
      await e.key("cmd+a");
      for (const c of "nightly") {
        await e.type(c);
        await sleep(120);
      }
      t.equal(await e.js(`return document.activeElement.value`), "nightly", "the name in the field");
      await e.key("escape");
      await rest(e, t);
    },
  },
  {
    name: "a right-click menu stays while a chat follows its text",
    async run(e, t) {
      await e.click("wall");
      await sleep(600);
      await menu(e, t, "landing-site");
      const moved = await e.js(`const c = [...document.querySelectorAll(".na-ws:not([data-ws-behind]) .cc-scroll")].find((x) => x.scrollHeight > x.clientHeight + 40); const was = c.scrollTop; c.scrollTop = 0; await new Promise((r) => setTimeout(r, 300)); const now = c.scrollTop; c.scrollTop = was; return was !== now;`);
      t.ok(moved, "no chat could be scrolled");
      await sleep(300);
      t.ok(await e.js(`return !!document.querySelector("[data-fg-context-open]")`), "the menu closed because a chat scrolled");
      await e.key("escape");
      await rest(e, t);
    },
  },
  {
    name: "a menu that is closed takes no more clicks: the next one lands under it",
    async run(e, t) {
      await e.click("wall");
      await sleep(400);
      await menu(e, t, "landing-site");
      const at = await e.js(`const r = document.querySelector(".fg-context-menu").getBoundingClientRect(); return [Math.round(r.x + 40), Math.round(r.y + 20)];`);
      await e.key("escape");
      await t.until(() => e.js(`return !document.querySelector("[data-fg-context-open]")`), "Escape does not close it");
      const hit = await e.js(`const m = document.querySelector(".fg-context-menu"); return { still: !!m, on: !!document.elementFromPoint(${at}).closest(".fg-poured") };`);
      t.ok(!hit.on, "the closed menu still lies over the row");
      await rest(e, t);
    },
  },
  {
    name: "a workspace is pinned and moved, and put back",
    async run(e, t) {
      const before = await names(e);
      const last = before.at(-1);
      await menu(e, t, last);
      await e.click("Pin to top");
      await t.until(async () => (await names(e))[0] === last, "it is not on top");
      await rest(e, t);
      await menu(e, t, last);
      await e.click("Unpin");
      await t.until(async () => (await names(e)).join() === before.join(), "it is not back where it was");
      await rest(e, t);
      await menu(e, t, last);
      t.ok(await e.js(`return [...document.querySelectorAll(".fg-context-menu [role=menuitem]")].find((x) => x.textContent === "Move down").getAttribute("aria-disabled") === "true"`), "the last one could move down");
      await e.click("Move up");
      await t.until(async () => (await names(e)).at(-2) === last, "Move up does nothing");
      await rest(e, t);
      await menu(e, t, last);
      await e.click("Move down");
      await t.until(async () => (await names(e)).join() === before.join(), "Move down does nothing");
      await rest(e, t);
    },
  },
  {
    name: "a notice comes up at its own place, once, and goes",
    async run(e, t) {
      await menu(e, t, "wall");
      const seen = await t.frames(`const s = [...document.querySelectorAll(".fg-toast")]; if (!s.length) return null; const r = s[0].getBoundingClientRect(), c = s[0].querySelector(".fg-toast__content").getBoundingClientRect(); return { n: s.length, x: Math.round(r.x + r.width / 2), y: r.y, apart: Math.max(Math.abs(c.x - r.x), Math.abs(c.width - r.width), Math.abs(c.y - r.y)), text: s[0].innerText.trim() };`, () => e.click("Copy folder path"), 1200);
      t.ok(seen.length > 5, "no notice");
      t.ok(seen.every((f) => f.n === 1 && f.text.includes("Path copied")), "more than one notice, or one without its words");
      t.ok(Math.max(...seen.map((f) => f.apart)) < 2, "its words are not where its glass is");
      t.ok(Math.max(...seen.map((f) => f.x)) - Math.min(...seen.map((f) => f.x)) <= 1, "it goes from side to side");
      t.ok(Math.max(...seen.map((f) => f.y)) - Math.min(...seen.map((f) => f.y)) <= 48, "the notice travels");
      await t.until(() => e.js(`return !document.querySelector(".fg-toast")`), "the notice stays", 12000);
    },
  },
  {
    name: "Remove… asks first, its row stays; Cancel and Escape change nothing",
    async run(e, t) {
      const before = await names(e);
      for (const close of [() => e.click("Cancel"), () => e.key("escape")]) {
        await menu(e, t, "landing-site");
        const at = (await row(e, "landing-site")).slice(4);
        const seen = await t.frames(`const f = (() => { ${FLOAT(".fg-dialog")} })(); return f && { ...f, row: Number(getComputedStyle(document.querySelector(${JSON.stringify(at)})).opacity) };`, () => e.click("Remove…"), 700);
        comesAsOne(t, seen, "the question", { from: 0.03 });
        t.ok(seen.every((f) => f.row === 1), "the row was gone behind the question");
        t.ok(await e.js(`return document.querySelector(".fg-dialog").innerText.includes("Remove landing-site?")`), "the question does not name the workspace");
        await close();
        await rest(e, t);
      }
      t.equal(await names(e), before, "the workspaces");
    },
  },
  {
    name: "a workspace is added and really removed, with the window following",
    async run(e, t) {
      const before = await names(e);
      const path = `${JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8")).root ?? e.home}`;
      await daemon(e, (c) => c.req("workspace_add", { path, name: "short-lived" }));
      await t.until(async () => (await names(e)).includes("short-lived"), "the new workspace is not in the list");
      await e.click("short-lived");
      await t.until(() => e.js(`return document.querySelector(".na-bar__title")?.textContent === "short-lived"`), "it does not open");
      await menu(e, t, "short-lived");
      await e.click("Remove…");
      await sleep(500);
      const way = await leaves(e, t, () => e.click("Remove"));
      t.ok(inPlace(way), `the question flies to a row that goes: ${JSON.stringify(way)}`);
      await t.until(async () => (await names(e)).join() === before.join(), "it is not gone");
      await rest(e, t);
      t.ok(await e.js(`return !!document.querySelector(".na-sheet, .na-ws:not([data-ws-behind])")`), "nothing is on screen after it");
    },
  },
  {
    name: "an agent's menu: Rename, Stop and Restart",
    async run(e, t) {
      await e.click("wall");
      await sleep(500);
      const mine = () => agentsOf(e, "wall");
      const i = (await mine()).length - 1;
      const name = (await mine())[i];
      // (Another agent is in front: a space in the new name must not open the row.)
      await e.click((await mine())[0]);
      await rest(e, t);
      await menu(e, t, name);
      await e.click("Rename");
      await t.until(() => e.js(`return document.activeElement.matches(".na-side__rename input")`), "Rename does not take the keyboard");
      await e.key("cmd+a");
      await e.type("night shift");
      await e.key("enter");
      await t.until(async () => (await mine())[i] === "night shift", "the agent is not renamed");
      t.equal(await e.js(`return document.querySelector(".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind]) .na-pane[data-focused]").innerText.includes("night shift")`), false, "renaming opened the agent");
      await rest(e, t);
      const id = (await row(e, "night shift")).match(/agent:(\w+)/)[1];
      const alive = () => daemon(e, (c) => c.state().sessions[id]?.alive);
      if (await alive()) {
        await menu(e, t, "night shift");
        await e.click("Stop");
        await t.until(async () => !(await alive()), "Stop does not stop it", 8000);
        await rest(e, t);
      }
      await menu(e, t, "night shift");
      t.ok(!(await e.js(`return [...document.querySelectorAll(".fg-context-menu [role=menuitem]")].some((x) => x.textContent === "Stop")`)), "a stopped agent could be stopped");
      // (The menu's: the pane of a stopped agent has a Restart too.)
      const [x, y] = await e.js(`const r = [...document.querySelectorAll(".fg-context-menu [role=menuitem]")].find((x) => x.textContent === "Restart").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`);
      await e.click(`xy=${x},${y}`);
      await t.until(alive, "Restart does not start it", 8000);
      await rest(e, t);
      await daemon(e, (c) => c.req("session_rename", { id, title: name }));
      await t.until(async () => (await mine())[i] === name, "a new name from elsewhere does not arrive");
    },
  },
  {
    name: "Search opens the palette by click, by Return and with the first letter typed",
    async run(e, t) {
      const field = () => e.js(`const i = document.querySelector(".fg-command input"); return i && document.activeElement === i ? i.value : null`);
      for (const [open, want] of [[() => e.click("Search pages, workspaces and actions"), ""], [() => e.key("enter"), ""], [() => e.key("u"), "u"]]) {
        await open();
        await t.until(async () => (await field()) === want, `the palette is not there with "${want}"`);
        await e.key("escape");
        await rest(e, t);
        await e.js(`document.querySelector(".na-side__search input, input.na-side__search").focus({ preventScroll: true }); return true;`);
      }
    },
  },
  {
    name: "Add workspace comes up with its folders in it, every button with its whole name, and closes",
    async run(e, t) {
      for (const close of [() => e.key("escape"), () => e.click("css=.fg-dialog [aria-label=Close]")]) {
        const seen = await t.frames(FLOAT(".fg-dialog"), () => e.click("css=.na-side__add"), 800);
        comesAsOne(t, seen, "Add workspace", { from: 0.03 });
        const wide = await e.js(`const d = document.querySelector('.fg-dialog [role="dialog"]'), r = d.getBoundingClientRect(); return [...d.querySelectorAll("*")].filter((x) => x.checkVisibility() && x.getBoundingClientRect().width && x.getBoundingClientRect().right > r.right + 1 && !x.closest("svg, .fg-lg-glow")).length`);
        t.equal(wide, 0, "things past the edge of the dialog");
        t.equal(await e.js(`return [...document.querySelectorAll(".na-add__foot button, .na-add__foot button *")].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== "visible").length`), 0, "names cut short");
        t.equal(new Set(seen.map((f) => f.words)).size, 1, "contents on the way in");
        await close();
        await rest(e, t);
      }
    },
  },
  {
    name: "the light of Working runs in its track",
    async run(e, t) {
      await e.click("Agents");
      const at = `return [...document.querySelectorAll(".fg-agent-sym__live")].filter((x) => x.offsetWidth).map((x) => [getComputedStyle(x).maskImage.startsWith("radial"), getComputedStyle(x.querySelector(".fg-agent-sym__light")).maskImage])`;
      const live = await t.until(async () => { const l = await e.js(at); return l.length ? l : null; }, "nobody works");
      t.ok(live.every(([still, turns]) => still && turns === "none"), `the mask turns with the light: ${JSON.stringify(live)}`);
    },
  },
];
