// The Agents page: who asks is answered here. A row that was away can be answered when it comes
// back, an Allow never slides to where the last one was pressed, and one row's menu leaves nothing.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { connect, sleep } from "../../lib.mjs";
import { choose } from "./files.mjs";
import { calm } from "./tabs.mjs";

const SHEET = ".na-board";
/** The stand-in agents (scripts/dev/ask/cli.mjs): tell one something, and read which keys it got. */
async function stage(e) {
  process.env.NEURALAGENT_HOME = e.home;
  const { bash } = await import("../../ask/kit.mjs");
  const { S } = JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));
  const tell = (name, o) => appendFileSync(`${e.home}-cli/ctl/${S[name]}.jsonl`, `${JSON.stringify(o)}\n`);
  const log = (name) => {
    const file = `${e.home}-cli/log/${S[name]}.jsonl`;
    return existsSync(file) ? readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
  };
  return {
    id: (name) => S[name],
    ask: (name, command) => tell(name, { op: "cards", cards: [bash(command)] }),
    calm: (name) => tell(name, { op: "reset" }),
    /** The answers since `from`. 1 is yes. */
    answers: (name, from) => log(name).filter((l) => l.at >= from && l.answer !== undefined).map((l) => l.answer),
  };
}
/** What the daemon knows of a session now. */
const session = async (e, id) => {
  const c = await connect(e.home, { name: "eyes-check", subscribe: true });
  c.close();
  return c.state().sessions[id];
};
/** The rows of a section: name, top, what it says, whether it can be answered now. */
const rows = (e, section = "needs") =>
  e.js(`return [...document.querySelectorAll('${SHEET} [data-section="${section}"] .na-agent-row')].map((r) => { const g = r.querySelector("[data-room]"); return { id: r.dataset.agent, name: r.querySelector(".na-agent-row__title").innerText, top: Math.round(r.getBoundingClientRect().top), text: r.innerText, room: g?.dataset.room, armed: !!g && !g.dataset.arming, sent: r.querySelector(".na-ask__sent")?.innerText }; })`);
const button = (id, word) => `css=[data-agent="${id}"] [data-ask-actions] button:nth-of-type(${word === "Deny" ? 1 : 2})`;
const armed = (e, t, id) => t.until(async () => (await rows(e)).find((r) => r.id === id)?.armed, "the row cannot be answered", 9000);
const scrollTo = (e, top) => e.js(`const s = document.querySelector("${SHEET}").closest(".na-page"); s.scrollTop = ${top}; return s.scrollTop;`);
const open = async (e, t) => {
  await e.click("Agents");
  await e.hover("xy=300,880");
  await t.until(() => e.js(`return !!document.querySelector("${SHEET}")`), "no Agents page");
  await scrollTo(e, 0);
};
const still = (e, t) => t.until(() => e.js(`return !document.getAnimations().some((a) => a.effect?.target?.closest?.("${SHEET}") && a.effect.getTiming().iterations === 1 && a.playState === "running")`), "the list does not come to rest");
const MORE = `const m = [...document.querySelectorAll("${SHEET} .na-agent-row__more")].filter((x) => getComputedStyle(x).opacity !== "0").length; const h = [...document.querySelectorAll("${SHEET} .na-agent-row__time")].filter((x) => getComputedStyle(x).visibility === "hidden").length; return [m, h];`;

export const cases = [
  {
    name: "a waiting row below the fold or scrolled away can be answered when it is there",
    async run(e, t) {
      const s = await stage(e);
      for (const [i, n] of ["wall0", "wall1", "wall2"].entries()) s.ask(n, `echo ${i}`);
      try {
        await open(e, t);
        await e.resize(1000, 650);
        await t.until(async () => (await rows(e)).length === 4 && (await rows(e)).every((r) => r.room), "not four questions", 9000);
        await sleep(1500);
        t.ok((await rows(e)).every((r) => r.room === "here"), "a row below the fold has lost its question");
        const at = await scrollTo(e, 9999);
        t.ok(at > 80, "nothing to scroll");
        await sleep(1500);
        const last = (await rows(e)).at(-1);
        t.equal(last.room, "here", "the last row, scrolled to");
        await scrollTo(e, 0);
        const first = (await rows(e))[0];
        t.ok(first.text.includes("rm -rf dist"), "the first row has lost its command");
        t.ok(!first.text.includes("Show all of it") && first.room === "here", "the first row has no room after it was away");
        const from = Date.now();
        await e.js(`document.querySelector('${SHEET} [data-agent="${last.id}"]').scrollIntoView({ block: "center" }); return true;`);
        await armed(e, t, last.id);
        await e.click(button(last.id, "Allow"));
        const name = ["wall0", "wall1", "wall2"].find((n) => s.id(n) === last.id);
        await t.until(() => s.answers(name, from).length, "Allow sent nothing");
        t.equal(s.answers(name, from), [1], "what the agent got");
      } finally {
        for (const n of ["wall0", "wall1", "wall2"]) s.calm(n);
      }
      await e.hover("xy=300,640");
      await t.until(async () => (await rows(e)).length === 1, "the answered rows stay", 9000);
    },
  },
  {
    name: "five wait: each says what it asks and can be answered, the third Allow leaves the others as they are; the page keeps its place",
    async run(e, t) {
      const s = await stage(e);
      const names = ["wall0", "wall1", "wall2", "wall3"];
      for (const [i, n] of names.entries()) s.ask(n, `git push origin feature/a-branch-with-a-name-${i} --force-with-lease`);
      try {
        await open(e, t);
        await t.until(async () => (await rows(e)).length === 5, "not five questions", 9000);
        const list = await rows(e);
        for (const r of list) {
          await e.js(`document.querySelector('${SHEET} [data-agent="${r.id}"]').scrollIntoView({ block: "center" }); return 1`);
          await armed(e, t, r.id);
          t.ok(/git push|rm -rf/.test((await rows(e)).find((x) => x.id === r.id).text), `${r.name} does not say what it asks`);
        }
        const tall = () => e.js(`return Object.fromEntries([...document.querySelectorAll('${SHEET} [data-section="needs"] .na-agent-row')].map((r) => [r.dataset.agent, Math.round(r.getBoundingClientRect().height)]))`);
        const third = (await rows(e)).filter((r) => names.some((n) => s.id(n) === r.id))[1];
        await e.js(`document.querySelector('${SHEET} [data-agent="${third.id}"]').scrollIntoView({ block: "center" }); return 1`);
        await sleep(300);
        await armed(e, t, third.id);
        const before = await tall();
        const from = Date.now();
        await e.click(button(third.id, "Allow"));
        const name = names.find((n) => s.id(n) === third.id);
        await t.until(() => s.answers(name, from).length, "Allow sent nothing");
        await sleep(300);
        const after = await tall();
        for (const id of Object.keys(after)) t.ok(Math.abs(after[id] - before[id]) <= 1, `a row changed its height from ${before[id]} to ${after[id]}`);
        // Another page and back: the same place.
        await e.resize(1440, 600);
        await e.hover("xy=300,560");
        await still(e, t);
        await sleep(1200);
        await e.js(`document.querySelector("${SHEET}").closest(".na-page").scrollTop = 90; return 1`);
        await sleep(200);
        const place = () => e.js(`return document.querySelector("${SHEET}")?.closest(".na-page").scrollTop ?? null`);
        const was = await place();
        t.ok(was > 40, "nothing to scroll");
        await e.click("Usage");
        await t.until(() => e.js(`return !!document.querySelector(".na-usage")`), "no Usage page");
        await e.click("Agents");
        await t.until(async () => (await place()) === was, "the page has lost its place");
        // Somebody new asks while it is away: it comes at the top.
        await e.click("Usage");
        await t.until(() => e.js(`return !!document.querySelector(".na-usage")`), "no Usage page");
        const before2 = (await session(e, third.id)).status_since;
        s.ask(name, "echo again");
        await t.until(async () => ((x) => x.status === "waiting" && x.status_since !== before2)(await session(e, third.id)), "it does not ask again", 9000);
        await sleep(400);
        await e.click("Agents");
        await t.until(async () => (await place()) === 0, "somebody new asks, and the page is somewhere else");
      } finally {
        for (const n of names) s.calm(n);
      }
      await t.until(async () => (await rows(e)).length === 1, "the answered rows stay", 9000);
    },
  },
  {
    name: "Allow: the request stays with Sent, the next Allow stands still under a resting mouse, then the row goes in one move",
    async run(e, t) {
      const s = await stage(e);
      s.ask("wall0", "echo first");
      await sleep(1200);
      s.ask("wall1", "echo second");
      try {
        await open(e, t);
        const three = await t.until(async () => ((await rows(e)).length === 3 && (await rows(e)).every((r) => r.room) ? rows(e) : null), "not three questions", 9000);
        await still(e, t);
        await sleep(300);
        const id = s.id("wall0");
        const next = s.id("wall1");
        await armed(e, t, id);
        const from = Date.now();
        const seen = await t.frames(
          `const r = document.querySelector('${SHEET} [data-agent="${id}"]'), n = document.querySelector('${SHEET} [data-agent="${next}"] [data-ask-actions]'); return { text: r?.innerText ?? "", next: n && Math.round(n.getBoundingClientRect().top), h: r && Math.round(r.getBoundingClientRect().height) };`,
          () => e.click(button(id, "Allow")),
          3500,
        );
        t.equal(s.answers("wall0", from), [1], "what the agent got");
        t.equal([new Set(seen.map((f) => f.next)).size, new Set(seen.map((f) => f.h)).size], [1, 1], "places of the next Allow, heights of the row");
        t.ok(seen.every((f) => f.text.includes("echo first")), "the request went away with the answer");
        t.ok(seen.every((f) => !/\bAnswer\b/.test(f.text)), "it asked again");
        t.equal((await rows(e)).find((r) => r.id === id).sent, "Sent", "in the buttons' place");
        // A second press on the same place answers nobody.
        await e.do("click:xy=" + (await e.js(`const r = document.querySelector('${SHEET} [data-agent="${id}"] .na-ask__sent').getBoundingClientRect(); return (r.x + 8) + "," + (r.y + 20)`))).catch(() => {});
        t.equal(s.answers("wall1", from), [], "the next agent was answered too");
        await open(e, t);
        await t.until(async () => (await rows(e)).length === 2, "the answered row stays when the mouse has left", 6000);
        await still(e, t);
        t.ok((await rows(e, "others")).some((r) => r.id === id), "the answered agent is nowhere");
        t.equal((await rows(e))[0].top, three[0].top, "the first row's place");
      } finally {
        for (const n of ["wall0", "wall1"]) s.calm(n);
      }
      await t.until(async () => (await rows(e)).length === 1, "a row stays", 9000);
    },
  },
  {
    name: "by keyboard: arrows walk the rows, Return on Deny answers no, and the keyboard stays in the list",
    async run(e, t) {
      const s = await stage(e);
      s.ask("wall2", "echo keys");
      try {
        await open(e, t);
        const id = s.id("wall2");
        await t.until(async () => (await rows(e)).some((r) => r.id === id && r.room), "no question", 9000);
        await armed(e, t, id);
        await e.js(`document.querySelector('${SHEET} [data-agent="${id}"] .na-agent-row__open').focus(); return true;`);
        await e.key("arrowdown");
        t.equal(await e.js(`const o = getComputedStyle(document.activeElement); return o.outlineStyle === "none" ? 0 : parseFloat(o.outlineWidth)`), 0, "a second ring, around the title alone");
        t.ok(await e.js(`return document.activeElement.matches(".na-agent-row__open") && !document.activeElement.closest('[data-agent="${id}"]')`), "the arrow does not go to the next row");
        await e.key("arrowup");
        const group = await e.js(`const g = document.querySelector('${SHEET} [data-agent="${id}"] [data-ask-actions]').closest('[role="group"]'); return g ? [g.getAttribute("aria-label"), g.getAttribute("aria-describedby").split(" ").map((x) => document.getElementById(x)?.innerText).join(" ")] : null`);
        t.ok(group && /asks$/.test(group[0]) && /echo keys/.test(group[1]), `Deny and Allow do not say of what: ${JSON.stringify(group)}`);
        const from = Date.now();
        await e.js(`document.querySelector('${SHEET} [data-agent="${id}"] [data-ask-actions] button').focus(); return true;`);
        await armed(e, t, id);
        await e.key("enter");
        await t.until(() => s.answers("wall2", from).length, "Return sent nothing");
        t.ok(s.answers("wall2", from)[0] !== 1, "Deny said yes");
        await t.until(async () => (await rows(e)).length === 1, "the answered row stays", 9000);
        t.ok(await e.js(`return document.activeElement.matches("${SHEET} .na-agent-row__open")`), "the keyboard has left the list");
      } finally {
        s.calm("wall2");
      }
    },
  },
  {
    name: "a row's menu and its dialogs: Escape, a click beside it, Rename and Close, twice, nothing stays",
    async run(e, t) {
      const s = await stage(e);
      const id = s.id("wall3");
      const row = `css=[data-agent="${id}"] .na-agent-row__open`;
      const more = `css=[data-agent="${id}"] .na-agent-row__more button`;
      try {
        await open(e, t);
        for (const way of ["escape", "beside", "escape"]) {
          await e.hover(row);
          await e.click(more);
          await t.until(() => e.js(`return document.querySelector('[role="menu"]')?.innerText.includes("Rename")`), "no menu");
          if (way === "escape") await e.key("escape");
          else await e.click("xy=1405,860");
          await calm(e, t, "the row's menu");
        }
        await e.click(row, { button: "right" });
        await t.until(() => e.js(`return document.querySelector('[role="menu"]')?.innerText.includes("Close")`), "no menu by right click");
        await choose(e, t, "Rename");
        await t.until(() => e.js(`const a = document.activeElement; return a.matches('[role="dialog"] input, [role="alertdialog"] input') && a.selectionEnd - a.selectionStart === a.value.length`), "the name has no keyboard");
        await e.type("Write all the notes");
        await e.key("enter");
        await t.until(async () => (await session(e, id)).title === "Write all the notes", "it has no new name");
        await calm(e, t, "Rename");
        await e.hover("xy=300,880");
        await sleep(200);
        t.equal(await e.js(MORE), [0, 0], "menu buttons shown, times hidden, with the mouse away");
        for (const way of ["Cancel", "escape"]) {
          await e.hover(row);
          await e.click(more);
          await choose(e, t, "Close");
          await t.until(() => e.js(`return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((d) => d.innerText.includes("The agent stops and leaves the list."))`), "Close does not ask");
          await sleep(350);
          if (way === "escape") await e.key("escape");
          else await e.click("css=.fg-dialog__action:not(.fg-dialog__action--destructive)");
          await calm(e, t, "Close");
          t.ok((await session(e, id))?.alive, "it closed without a yes");
        }
        await e.hover(row);
        await e.click(more);
        await choose(e, t, "Stop");
        await t.until(async () => !(await session(e, id)).alive, "it does not stop", 8000);
        await t.until(async () => (await rows(e, "others")).find((r) => r.id === id)?.text.includes("Ended"), "the row does not say so");
        await e.hover(row);
        await e.click(more);
        await choose(e, t, "Restart");
        await t.until(async () => (await session(e, id)).alive, "it does not start again", 8000);
      } finally {
        const c = await connect(e.home, { name: "eyes-check" });
        await c.req("session_rename", { id, title: "Write the release notes" });
        c.close();
      }
    },
  },
  {
    name: "one left edge; the project filter hides nobody who asks; menus of the toolbar come and go",
    async run(e, t) {
      await open(e, t);
      await t.until(async () => (await rows(e))[0]?.room, "no question", 9000);
      const edges = await e.js(`const x = (q) => [...new Set([...document.querySelectorAll("${SHEET} " + q)].map((n) => { const r = document.createRange(); r.selectNodeContents(n); return Math.round(r.getBoundingClientRect().left); }))]; return { heads: x(".na-list__heading"), marks: [...new Set([...document.querySelectorAll("${SHEET} :is(.na-agent-row__open, .na-start) > svg")].map((n) => Math.round(n.getBoundingClientRect().left)))], names: x(":is(.na-agent-row__title, .na-start__label)"), asks: x(".na-ask__text:not(.na-ask__what)") };`);
      t.equal([edges.heads.length, edges.names.length, edges.marks, edges.asks], [1, 1, edges.heads, edges.names], "left edges (what is asked stands under the name)");
      for (let i = 0; i < 2; i++) {
        await e.click("New agent");
        await t.until(() => e.js(`return document.querySelector('[role="menu"]')?.innerText.includes("Install agents")`), "no New agent menu");
        if (i) await e.key("escape");
        else await e.click("xy=1405,860");
        await calm(e, t, "New agent");
      }
      await e.click("All projects");
      await e.click("landing-site (1)");
      await calm(e, t, "the filter");
      await still(e, t);
      const all = await e.js(`return [...document.querySelectorAll("${SHEET} .na-agent-row__title")].map((x) => x.innerText)`);
      t.ok(all.includes("Clean the build folder"), "the filter hides who asks");
      t.ok(all.includes("Fix the login test") && !all.includes("Speed up the build"), `the filter does not filter: ${all}`);
      await e.click("css=.na-board__filter");
      await e.click("All projects");
      await calm(e, t, "the filter");
      await t.until(async () => (await rows(e, "others")).length > 2, "the others do not come back");
    },
  },
  {
    name: "a row opens its agent, and back the page is there at once with its questions whole",
    async run(e, t) {
      await open(e, t);
      await e.click("Fix the login test");
      await t.until(() => e.js(`return [...document.querySelectorAll(".na-pane__title, .na-pane")].some((x) => x.checkVisibility() && x.innerText.includes("Fix the login test"))`), "the agent does not open");
      await sleep(400);
      const seen = await t.frames(`const b = document.querySelector("${SHEET}"); if (!b?.checkVisibility()) return null; const w = b.querySelector('[data-section="working"], [data-section="others"]'); return { below: w && Math.round(w.getBoundingClientRect().top), answer: /\\bAnswer\\b/.test(b.innerText) };`, () => e.click("Agents"), 1500);
      t.ok(seen.length > 3, "no page");
      t.equal([seen.filter((f) => f.answer).length, Math.max(...seen.map((f) => f.below)) - Math.min(...seen.map((f) => f.below)) <= 26], [0, true], "frames with Answer for a plain yes, and everything below stays");
    },
  },
  {
    name: "nobody there yet: one next step, in the middle",
    stage: "empty",
    async run(e, t) {
      await e.click("Agents");
      const r = await t.until(() => e.js(`const x = document.querySelector(".na-board__empty .fg-empty"); if (!x) return null; const a = x.getBoundingClientRect(), b = x.closest(".na-page").getBoundingClientRect(); return { off: Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2), text: x.innerText };`), "no empty page");
      t.ok(r.off < 3 && r.text.includes("Start with a project"), `it says ${r.text}, ${r.off} px beside the middle`);
      await e.click("css=.na-board__empty button");
      await sleep(400);
      await e.key("escape");
      await calm(e, t, "the next step");
    },
  },
  {
    name: "a double click on Allow answers once and stays on the page",
    async run(e, t) {
      const s = await stage(e);
      s.ask("wall0", "echo twice");
      try {
        await open(e, t);
        const id = s.id("wall0");
        await t.until(async () => (await rows(e)).some((r) => r.id === id && r.room), "no question", 9000);
        await still(e, t);
        await armed(e, t, id);
        const from = Date.now();
        await e.click(button(id, "Allow"), { count: 2 });
        await sleep(900);
        t.equal(s.answers("wall0", from), [1], "what the agent got");
        t.ok(await e.js(`return !!document.querySelector('${SHEET}')?.checkVisibility({ visibilityProperty: true })`), "the second click opened the workspace");
        // (It stays as long as the mouse rests on it.)
        await open(e, t);
      } finally {
        s.calm("wall0");
      }
      await t.until(async () => !(await rows(e)).some((r) => r.id === s.id("wall0")), "the row stays", 9000);
    },
  },
  {
    name: "New agent: the default agent at once, every other one under Another agent with the same workspaces",
    async run(e, t) {
      await open(e, t);
      const items = () => e.js(`return [...document.querySelectorAll('[role="menuitem"]')].filter((m) => m.checkVisibility()).map((m) => m.innerText.trim())`);
      await e.click("New agent");
      const first = await t.until(async () => ((await items()).length ? items() : null), "the menu does not open");
      t.ok(first.includes("Another agent") && first.at(-1) === "Install agents…", `the menu says ${first}`);
      const spaces = first.slice(0, first.indexOf("Another agent"));
      t.ok(spaces.length > 0, "no workspace for the default agent");
      await sleep(400);
      await e.click("Another agent");
      const second = await t.until(async () => ((await items()).length > first.length ? (await items()).filter((x) => !first.includes(x)) : null), "the other agents do not open");
      await sleep(400);
      await e.click(second[0]);
      await t.until(async () => (await items()).filter((x) => x === spaces[0]).length === 2, "the other agent has not the same workspaces");
      for (let i = 0; i < 3 && (await items()).length; i++) {
        await e.key("escape");
        await sleep(300);
      }
      t.equal(await items(), [], "the menu stays");
    },
  },
];
