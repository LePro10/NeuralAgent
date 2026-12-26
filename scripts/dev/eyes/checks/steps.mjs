// What Claude did: rows that open under the line that was pressed, runs that fold, subagents and what they wrote.
import { chat, leap, LOOK, press, rises, scrollTo, still, there, way, writer } from "../talk.mjs";
import { sleep } from "../../lib.mjs";

const see = (what) => `${LOOK} return ${what};`;
const ROW = "button[aria-expanded]";
const LONG = "The check accepted a missing token, and nobody saw it, as the test only asked for a user. ".repeat(4);
const LINES = Array.from({ length: 30 }, (_, i) => `src/file-${i}.ts:${i + 1}: const a = ${i};`).join("\n");

/** Opens and shuts a row; it stays under the pointer on every frame, and what it opened is there. */
async function opens(e, t, text, where, times = 1) {
  for (const open of Array(times).fill([true, false]).flat()) {
    const seen = await t.frames(see(`topOf(${JSON.stringify(ROW)}, ${JSON.stringify(text)})`), () => press(e, ROW, text), 550);
    t.ok(still(seen), `"${text}" ${open ? "opens" : "shuts"} ${where}: it moved: ${way(seen)}`);
    t.equal(await e.js(see(`all(${JSON.stringify(ROW)}, ${JSON.stringify(text)}).at(-1).getAttribute("aria-expanded")`)), String(open), `"${text}" ${where}: open`);
  }
}

/** One of each kind, under a prompt of their own; the texts they are found by. */
function kinds(w) {
  const k = `k${Date.now() % 1e6}`;
  w.user(`One of each, ${k}.`);
  w.ran(`echo ${k}-many`, LINES);
  w.say("Then the files.");
  w.result(w.call("Read", { file_path: `/tmp/${k}-read.ts` }), LINES);
  w.say("Then a search.");
  w.result(w.call("Grep", { pattern: `${k}-grep`, path: "src" }), LINES);
  w.say("Then a change.");
  w.result(w.call("Edit", { file_path: `/tmp/${k}-edit.ts`, old_string: "a\nb\nc", new_string: "a\nB\nc\nd" }), "ok");
  w.say("Then a new file.");
  w.result(w.call("Write", { file_path: `/tmp/${k}-write.ts`, content: LINES }), "ok");
  w.say("Then something of another tool.");
  w.result(w.call(`mcp__notes__find_${k}`, { query: "token" }), LINES);
  w.say("Then the plan.");
  w.plan(`# Plan ${k}\n\nFirst the form, then the payment.\n\n- one\n- two`);
  return [`${k}-many`, `${k}-read`, `${k}-grep`, `${k}-edit`, `${k}-write`, `find ${k}`, `Plan ${k}`];
}

export const cases = [
  {
    name: "every kind of step opens and shuts under the pointer, further up",
    async run(e, t) {
      const w = await chat(e, t);
      const rows = kinds(w);
      for (let i = 0; i < 4; i++) w.say(`After it, ${rows[0]} ${i}: ${LONG}`);
      await there(e, t, `${rows[0]} 3`);
      for (const r of rows) {
        await scrollTo(e, ROW, r, 300);
        await opens(e, t, r, "further up", r === rows[0] ? 2 : 1);
      }
    },
  },
  {
    name: "… and at the very end of the chat, with enough of it in sight",
    async run(e, t) {
      const w = await chat(e, t);
      for (const [name, file] of [["Write", "last"], ["Bash", "cmd"]]) {
        const k = `${file}${Date.now() % 1e6}`;
        w.user(`The last step is the longest, ${k}.`);
        w.say(LONG);
        if (name === "Write") w.result(w.call("Write", { file_path: `/tmp/${k}.ts`, content: LINES }), "ok");
        else w.ran(`echo ${k}`, LINES);
        await there(e, t, name === "Write" ? `${k}.ts` : `echo ${k}`);
        const seen = await t.frames(see(`topOf(${JSON.stringify(ROW)}, ${JSON.stringify(k)})`), () => press(e, ROW, k), 700);
        t.ok(rises(seen) && seen[0] - seen.at(-1) < 160, `it gave way by too much: ${way(seen)}`);
        const [row, bar] = await e.js(see(`[topOf(${JSON.stringify(ROW)}, ${JSON.stringify(k)}), S.closest(".cc-view").querySelector(".cc-dock").getBoundingClientRect().top]`));
        t.ok(bar - row > 100, `only ${Math.round(bar - row)} px of it are in sight`);
        const shut = await t.frames(see(`topOf(${JSON.stringify(ROW)}, ${JSON.stringify(k)})`), () => press(e, ROW, k), 700);
        t.ok(still(shut), `it shuts: the row moved: ${way(shut)}`);
        // And the chat follows its end again.
        w.say(`Something new after ${k}.`);
        await t.until(() => e.js(see(`end <= 1 && !!all(".cc-say p", ${JSON.stringify(`after ${k}`)}).length`)), "the chat no longer follows its end");
        await sleep(400);
      }
    },
  },
  {
    name: "runs of commands and of edits are one line; it opens in place, and so does a step in it",
    async run(e, t) {
      const w = await chat(e, t);
      const k = `run${Date.now() % 1e6}`;
      w.user(`A long run, ${k}.`);
      for (let i = 0; i < 9; i++) w.ran(`echo ${k}-${i}`, LINES);
      w.say("And many edits.");
      for (let i = 0; i < 9; i++) w.result(w.call("Edit", { file_path: `/tmp/${k}-e${i}.ts`, old_string: "a", new_string: "b" }), i === 4 ? "<tool_use_error>String to replace not found in file.</tool_use_error>" : "ok", { error: i === 4 });
      w.say(`Under both, ${k}. ${LONG}`);
      await there(e, t, `Under both, ${k}`);
      await e.click("Usage");
      await chat(e, t);
      await scrollTo(e, ROW, "Ran 9 commands", 200);
      await opens(e, t, "Ran 9 commands", "further up");
      await press(e, ROW, "Ran 9 commands");
      await sleep(500);
      await scrollTo(e, ROW, `${k}-4`, 300);
      await opens(e, t, `${k}-4`, "inside the run");
      await scrollTo(e, ROW, "Edited 9 files", 300);
      t.ok(/\+8/.test(await e.js(see(`all(${JSON.stringify(ROW)}, "Edited 9 files").at(-1).innerText`))), "an edit that failed is counted as if it had changed something");
      await opens(e, t, "Edited 9 files", "further up");
    },
  },
  {
    name: "while Claude works its steps come and end without a jump back",
    async run(e, t) {
      const w = await chat(e, t);
      const k = `live${Date.now() % 1e6}`;
      await w.busy();
      try {
        w.say(`Watch this line, ${k}.`);
        await there(e, t, `Watch this line, ${k}`);
        const timed = await t.frames(see(`((y) => (y === null ? null : [y, performance.now()]))(topOf(".cc-say p", ${JSON.stringify(k)}))`), async () => {
          for (let i = 0; i < 8; i++) {
            const id = w.call("Bash", { command: `echo ${k}-${i}` });
            await sleep(180);
            w.result(id, "ok");
            await sleep(120);
          }
          w.think("Now the answer.");
          await sleep(200);
          w.say(`All done. ${LONG}`);
        }, 900);
        const seen = timed.map(([y]) => y);
        t.ok(rises(seen), `the line came down: ${way(seen)}`);
        t.ok(leap(timed) < 0.97, `one frame took ${(leap(timed) * 100).toFixed(0)} % of a way up: ${way(seen)}`);
      } finally {
        await w.rest();
      }
      const last = await e.js(see(`topOf(".cc-say p", "All done.")`));
      await sleep(900);
      t.ok(Math.abs((await e.js(see(`topOf(".cc-say p", "All done.")`))) - last) < 1, "the end of the turn moved the answer");
    },
  },
  {
    name: "a background command says so and shows what it writes, with Escape and Close, twice",
    async run(e, t) {
      const w = await chat(e, t);
      const k = `serve${Date.now() % 1e6}`;
      w.user(`Start it, ${k}.`);
      w.background(`pnpm ${k}`, `ready on port 4173, ${k}\n`);
      w.say(`It runs, ${k}.`);
      await there(e, t, `It runs, ${k}`);
      const row = await e.js(see(`all(${JSON.stringify(ROW)}, ${JSON.stringify(k)}).at(-1).innerText`));
      t.ok(/in the background/.test(row), `the row says: ${row}`);
      await press(e, ROW, k);
      await sleep(500);
      t.ok(!(await e.js(see(`S.innerText.includes("running in background with ID")`))), "the note to Claude is shown as output");
      for (const leave of [() => e.key("escape"), () => e.click("css=[role=dialog] [aria-label^=Close]")]) {
        await press(e, "button", "Show its output");
        await t.until(() => e.js(`return !!document.querySelector("[role=dialog]")?.innerText.includes("ready on port 4173")`), "its output does not show");
        await sleep(350);
        await leave();
        await t.until(() => e.js(`return !document.querySelector("[role=dialog]")`), "the output stayed");
      }
    },
  },
  {
    name: "a failed change shows no counted lines, a plan does not say its name twice",
    async run(e, t) {
      const w = await chat(e, t);
      const k = `odd${Date.now() % 1e6}`;
      w.user(`Two odd ones, ${k}.`);
      w.result(w.call("Edit", { file_path: `/tmp/${k}.ts`, old_string: "a", new_string: "b" }), "<tool_use_error>String to replace not found in file.</tool_use_error>", { error: true });
      w.say("And a plan.");
      w.plan(`# The way for ${k}\n\nFirst the form.`);
      await there(e, t, `The way for ${k}`);
      const row = await e.js(see(`all(".fg-tool-step", ${JSON.stringify(`${k}.ts`)}).at(-1).innerText`));
      t.ok(!/[+−]1/.test(row), `the failed change says: ${row}`);
      await press(e, ROW, `The way for ${k}`);
      await sleep(500);
      const plan = await e.js(see(`all(".fg-tool-step", ${JSON.stringify(`The way for ${k}`)}).at(-1).innerText`));
      t.equal(plan.split(`The way for ${k}`).length - 1, 1, "times its name stands there");
      t.ok(/First the form/.test(plan), "the plan is empty");
      // A name that is longer than the row: said whole by the open plan, and only there.
      const long = `The other way for ${k}, with a name that says everything about it and is therefore much too long for one row`;
      await chat(e, t);
      w.plan(`# ${long}\n\nSecond the form.`);
      await there(e, t, `The other way for ${k}`);
      await press(e, ROW, `The other way for ${k}`);
      await sleep(500);
      const whole = await e.js(see(`all(".fg-tool-step", ${JSON.stringify(`The other way for ${k}`)}).at(-1).innerText`));
      t.equal(whole.split(`The other way for ${k}`).length - 1, 1, "times a long name stands there");
      t.ok(whole.includes(long), "the open plan does not say its whole name");
    },
  },
  {
    name: "in a zoomed pane a subagent's transcript leaves the pane's own buttons in reach, and Escape gives the field the keyboard",
    async run(e, t) {
      const w = writer(e, "wall1");
      await e.click("wall");
      await sleep(900);
      const pane = `[...document.querySelectorAll(".na-pane")].find((p) => p.innerText.includes("Audit the forms") && p.checkVisibility({ visibilityProperty: true }))`;
      const at = (what) => e.js(`const x = ${what}; const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(14, r.height / 2)]`);
      const click = async (what) => {
        const [x, y] = await at(what);
        await e.cmd({ cmd: "mouse", type: "click", x, y, count: 1, button: "left" });
        await sleep(500);
      };
      w.agents();
      await t.until(() => e.js(`return ${pane}.innerText.includes("Trace the fake clock")`), "no subagent came", 8000);
      await click(`${pane}.querySelector(".fg-composer__input")`);
      await click(`${pane}.querySelector('[aria-label="Zoom"]')`);
      try {
        const card = `[...${pane}.querySelectorAll("[data-agent]")].find((x) => x.innerText.includes("Trace the fake clock"))`;
        await e.js(`${card}.scrollIntoView({ block: "center" }); return true`);
        await sleep(400);
        await click(`${card}.querySelector("button")`);
        await click(`[...${card}.querySelectorAll("button")].find((b) => /Open transcript/.test(b.innerText))`);
        await t.until(() => e.js(`return !!${pane}.querySelector(".cc-layer")`), "the transcript did not open");
        for (const name of ["Restore size", "More"]) t.ok(await e.js(`const b = ${pane}.querySelector('[aria-label="${name}"]'); const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))`), `${name} is covered`);
        await e.key("escape");
        await t.until(() => e.js(`return !${pane}.querySelector(".cc-layer")`), "Escape did not close it");
        await sleep(200);
        t.ok(await e.js(`return document.activeElement.matches(".fg-composer__input") && !document.querySelector(".cc-scroll :focus-visible")`), "the keyboard is not in the field");
      } finally {
        await e.click("Restore size").catch(() => {});
        await sleep(500);
      }
    },
  },
  {
    name: "a subagent's own transcript lies over the chat, takes the keyboard and gives it back; so does one inside it",
    async run(e, t) {
      const w = await chat(e, t);
      w.agents();
      w.say(`They all run, ${w.sid}.`);
      await there(e, t, `They all run, ${w.sid}`);
      const layers = () => e.js(`return [...document.querySelectorAll(".cc-layer")].map((l) => l.querySelector(".cc-layer__title").innerText.replace(/\\s+/g, " "))`);
      const nameOf = `(document.activeElement?.innerText ?? "").trim()`;
      for (let round = 0; round < 2; round++) {
        await scrollTo(e, "[data-agent]", "Trace the fake clock", 300);
        if (!round) {
          await press(e, "[data-agent] button", "Trace the fake clock");
          await sleep(500);
        }
        await e.js(see(`(all("button", "Open transcript").at(-1).focus({ preventScroll: true }), true)`));
        const before = await e.js(see(`topOf("[data-agent]", "Trace the fake clock")`));
        const seen = await t.frames(`const l = document.querySelector(".cc-layer"); return l ? [l.innerText.includes("Loading"), document.querySelector(".na-pane__head")?.checkVisibility() ?? true] : null;`, () => e.key("return"), 900);
        t.ok(seen.length > 5, "the transcript did not open");
        t.ok(seen.every(([word]) => !word), "it says Loading first");
        t.equal(await e.js(`return ${nameOf}`), "Conversation", "who has the keyboard");
        t.ok(await e.js(`return !!document.querySelector(".cc-body")?.inert`), "the chat under it can still be reached");
        t.ok(await e.js(`const h = [...document.querySelectorAll('button, [role=tab], [role=radio], label')].find((b) => /^More$/.test(b.getAttribute("aria-label") ?? "")); const r = h.getBoundingClientRect(); return h.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))`), "the pane's own buttons are covered");
        await press(e, "[data-agent] button", "Check the other suites");
        await sleep(400);
        await press(e, "button", "Open transcript");
        await t.until(async () => (await layers()).some((l) => /Check the other suites/.test(l)), "the one inside it did not open");
        await sleep(400);
        await e.key("escape");
        await t.until(async () => (await layers()).every((l) => /Trace the fake clock/.test(l)), "Escape did not go one back");
        await sleep(300);
        t.equal((await layers()).length, 1, "layers left");
        if (round) await e.click("Conversation");
        else await e.key("escape");
        await t.until(async () => !(await layers()).length, "it stayed over the chat");
        await sleep(300);
        t.ok(await e.js(`return !document.querySelector(".cc-body")?.inert`), "the chat stayed out of reach");
        t.equal(await e.js(`return ${nameOf}`), "Open transcript", "who has the keyboard afterwards");
        t.ok(Math.abs((await e.js(see(`topOf("[data-agent]", "Trace the fake clock")`))) - before) < 1, "the chat is not where it was");
      }
    },
  },
  {
    name: "Ctrl+T shows the to-do list and folds it again",
    async run(e, t) {
      const w = await chat(e, t);
      const k = `todo${Date.now() % 1e6}`;
      w.user(`Make a list, ${k}.`);
      w.result(w.call("TodoWrite", { todos: [{ content: `First ${k}`, activeForm: "Doing it", status: "in_progress" }, { content: "Second", activeForm: "Doing that", status: "pending" }] }), "ok");
      w.say(`There it is, ${k}.`);
      await there(e, t, `There it is, ${k}`);
      const shown = () => e.js(see(`all("li, [role=listitem]", "Second").some((x) => x.checkVisibility() && x.getBoundingClientRect().height > 0 && !x.closest("[inert]"))`));
      const was = await shown();
      await e.click("css=.cc-dock textarea");
      for (const want of [!was, was]) {
        await e.key("ctrl+t");
        await t.until(async () => (await shown()) === want, `Ctrl+T did not ${want ? "show" : "fold"} it`);
        await sleep(400);
      }
    },
  },
];
