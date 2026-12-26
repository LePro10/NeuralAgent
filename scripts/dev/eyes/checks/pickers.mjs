// What the prompt bar opens: the `/` and `@` lists, mode, model, context, usage, tasks, rewind.
import { appendFileSync } from "node:fs";
import { chat, clear, focused, gone, inBar, sleep, stageOf, standIn, typesOn, words } from "../bar.mjs";

const list = `[...document.querySelectorAll(".fg-agent-composer__popup")].find((x) => x.offsetWidth)`;
const rows = (e) => e.js(`const l = ${list}; return l ? [...l.querySelectorAll('[role="option"]')].map((r) => r.innerText.split("\\n")[0]) : []`);
/** The row the travelling mark lies on. (It is what two long boxes, one in the other, have in common.) */
const marked = (e) => e.js(`const l = ${list}, r = l?.querySelector(".is-active"), d = l?.querySelector(".fg-list__drop"); if (!r || !d) return null; const a = r.getBoundingClientRect(), b = d.getBoundingClientRect(), c = d.firstElementChild.getBoundingClientRect(); return Math.abs(a.top - Math.max(b.top, c.top)) < 6 && Math.abs(a.bottom - Math.min(b.bottom, c.bottom)) < 6 && getComputedStyle(d).opacity !== "0" ? r.innerText.split("\\n")[0] : null`);
const panel = `[...document.querySelectorAll(".fg-popover-content")].find((x) => x.offsetWidth)`;
const opened = (e, t, what) => t.until(() => e.js(`return (${panel})?.innerText || null`), `${what} did not open`);
/** Opens and closes `what` twice by hand and by key; the cursor is in the words again after it. */
async function twice(e, t, what, open, says) {
  for (const close of ["escape", "outside"]) {
    await open();
    const text = await opened(e, t, what);
    t.ok(says.test(text), `${what} says ${text.slice(0, 80)}`);
    await sleep(500);
    await (close === "escape" ? e.key(close) : e.click("xy=1300,70"));
    await gone(e, t, `${what} (${close})`);
    if (close === "escape") await typesOn(e, t, what);
    else await e.click("Message Claude");
  }
}

export const cases = [
  {
    name: "the command list is complete at once and stands still under the pointer",
    async run(e, t) {
      await chat(e, t);
      const look = `const l = ${list}; return l ? l.querySelectorAll('[role="option"]').length : null;`;
      const seen = await t.frames(look, () => e.type("/"), 900);
      t.equal([...new Set(seen)].length, 1, `rows came later (${[...new Set(seen)]})`);
      t.ok(seen[0] > 30, `only ${seen[0]} commands`);
      const at = await e.js(`const r = (${list}).querySelectorAll('[role="option"]')[3].getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]`);
      await e.hover(`xy=${at}`);
      await sleep(300);
      const under = await e.js(`return document.elementFromPoint(${at}).closest('[role="option"]')?.innerText.split("\\n")[0]`);
      // (The mark glides there: on a busy machine it is still on its way.)
      await t.until(async () => (await marked(e)) === under, "the row under the pointer is not the marked one", 2000);
      await clear(e, t);
    },
  },
  {
    name: "a command typed fast is the marked row, and Tab completes it",
    async run(e, t) {
      await chat(e, t);
      for (const c of "/mod") await e.type(c);
      await sleep(400);
      t.equal(await marked(e), "/model [model]", "the marked row");
      await e.key("tab");
      await t.until(async () => (await words(e)) === "/model ", "Tab did not complete");
      await clear(e, t);
    },
  },
  {
    name: "after Escape the lists open again for a new / and @",
    async run(e, t) {
      await chat(e, t);
      for (const c of ["/", "@"]) {
        await e.type(c);
        await t.until(async () => (await rows(e)).length > 0, `${c} opened nothing`);
        await e.key("escape");
        await gone(e, t, `the ${c} list`);
        t.equal(await words(e), c, "Escape took the words");
        await e.key("backspace");
        await e.type(c);
        await t.until(async () => (await rows(e)).length > 0, `${c} does not open again after Escape`);
        await clear(e, t);
        await gone(e, t, `the ${c} list`);
      }
    },
  },
  {
    name: "every row of the lists is one line and its purpose",
    async run(e, t) {
      await chat(e, t);
      await e.type("/");
      await t.until(async () => (await rows(e)).length > 30, "the list did not open");
      const tall = await e.js(`return [...(${list}).querySelectorAll('[role="option"]')].filter((r) => r.offsetHeight > 56).map((r) => r.innerText)`);
      t.equal(tall, [], "rows that wrap");
      await clear(e, t);
      await e.type("look at @auth");
      await t.until(async () => (await rows(e))[0] === "auth.ts", "the file is not found");
      await e.key("enter");
      t.equal(await words(e), "look at @src/auth.ts ", "the picked file");
      await typesOn(e, t, "a picked file");
      await clear(e, t);
    },
  },
  {
    name: "a command that cannot be undone asks first",
    async run(e, t) {
      await chat(e, t);
      for (const close of ["escape", "Cancel"]) {
        await e.type("/clear");
        await sleep(300);
        await e.key("enter");
        await t.until(() => e.js(`return [...document.querySelectorAll('[role="alertdialog"]')].some((x) => x.innerText.includes("/clear"))`), "nothing asks");
        await sleep(500);
        const said = await t.frames(`const d = [...document.querySelectorAll('[role="alertdialog"]')].find((x) => x.checkVisibility({ visibilityProperty: true })); return d ? d.innerText.length : null;`, () => (close === "escape" ? e.key(close) : e.click(close)), 600);
        t.equal([...new Set(said)].length, 1, "its words left before it did");
        await gone(e, t, "the question");
        await clear(e, t);
      }
    },
  },
  {
    name: "the mode list opens, changes the mode and gives the cursor back",
    async run(e, t) {
      const k = await standIn(e);
      await chat(e, t);
      await e.click("Permission mode: Manual");
      await t.until(() => e.js(`return [...document.querySelectorAll('[role="option"], [role="menuitemradio"]')].some((x) => x.offsetWidth && /Accept edits/.test(x.innerText))`), "the modes are not there");
      await sleep(500);
      await e.click("Accept edits");
      await gone(e, t, "the mode list");
      await typesOn(e, t, "choosing a mode");
      await t.until(() => inBar(e, `return !!bar.querySelector('[aria-label^="Permission mode: Accept"]') || /Accept edits/.test(bar.innerText)`), "the pill does not say the mode");
      const from = Date.now();
      await e.key("shift+tab");
      t.ok(await k.waitLog(stageOf(e).S.long, from - 50, (l) => l.mode), "Shift+Tab did not reach the CLI");
      for (let i = 0; i < 3 && !(await inBar(e, `return /Manual/.test(bar.innerText)`)); i++) (await e.key("shift+tab"), await sleep(900));
      t.ok(await inBar(e, `return /Manual/.test(bar.innerText)`), "the mode did not come back");
      await clear(e, t);
    },
  },
  {
    name: "the model list starts at its top and closes twice without a trace",
    async run(e, t) {
      await chat(e, t);
      await twice(e, t, "the model list", async () => {
        await e.click("Model: Opus 5.5 · High");
        await sleep(400);
        t.equal(await e.js(`const p = ${panel}; return [p, ...p.querySelectorAll("*")].map((x) => x.scrollTop).filter(Boolean)`), [], "it opens scrolled");
      }, /^Model[\s\S]*Effort[\s\S]*Advisor/);
    },
  },
  {
    name: "one light in a list, as wide as its rows; the mouse leaves no ring on the button when Escape closes it",
    async run(e, t) {
      await chat(e, t);
      await e.click("css=.cc-composer [aria-label^='Model'], .cc-composer .fg-cc-model-picker");
      await opened(e, t, "model");
      await sleep(700);
      const seen = await e.js(`const p = ${panel}, l = p.querySelector(".fg-list"), on = l.querySelector('[aria-selected="true"]'), d = l.querySelector(".fg-list__drop");
        const lit = [...l.querySelectorAll('[role="option"]')].filter((x) => { const c = getComputedStyle(x).backgroundColor; return c !== "transparent" && !/, 0\\)$/.test(c); }).length;
        return { lit, check: !!on.querySelector("svg"), row: Math.round(on.getBoundingClientRect().right), drop: Math.round(d.getBoundingClientRect().right), capitals: [...document.querySelectorAll(".fg-poured *")].filter((x) => getComputedStyle(x).textTransform === "uppercase").length };`);
      t.equal(seen.lit, 0, "rows with a ground of their own besides the light that glides");
      t.ok(seen.check, "the chosen row has no check mark");
      t.equal(seen.drop, seen.row, "the light's right edge and the row's");
      t.equal(seen.capitals, 0, "headings in capitals");
      await e.key("escape");
      await gone(e, t, "model");
      // (the sidebar's row and a button of the bar: what was pressed has the keyboard again, and no ring)
      for (const open of [() => e.click("wall", { button: "right" }), () => e.click("New agent")]) {
        await open();
        await t.until(() => e.js(`return !!document.querySelector(".fg-poured.is-out")`), "no menu");
        await sleep(500);
        await e.key("escape");
        await t.until(() => e.js(`return !document.querySelector(".fg-poured.is-out")`), "the menu stays");
        const ring = await e.js(`const a = document.activeElement, c = getComputedStyle(a); return a !== document.body && a.matches(":focus-visible") && !a.matches("textarea, input") && c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0 && !/, 0\\)$|transparent/.test(c.outlineColor) ? a.outerHTML.slice(0, 80) : null`);
        t.equal(ring, null, "a keyboard's ring after a click");
      }
    },
  },
  {
    name: "Chat and Terminal: one round light glides from one to the other",
    async run(e, t) {
      await chat(e, t);
      const look = `const s = [...document.querySelectorAll(".na-view-switch")].find((x) => x.checkVisibility({ visibilityProperty: true })); if (!s) return null; const d = s.querySelector(".fg-segmented__thumb"); return { shown: getComputedStyle(d).display !== "none", r: d.style.getPropertyValue("--fg-drop-r"), grounds: [...s.querySelectorAll(".fg-segmented__item")].filter((x) => { const c = getComputedStyle(x).backgroundColor; return c !== "transparent" && !/, 0\\)$/.test(c); }).length };`;
      for (const to of ["Terminal", "Chat"]) {
        const seen = await t.frames(look, () => e.click(`css=.na-view-switch [aria-checked="false"]`), 900);
        t.ok(seen.length > 3 && seen.every((f) => f.shown && parseFloat(f.r) > 8), `on the way to ${to} the light is no round drop: ${JSON.stringify(seen.at(-1))}`);
        t.equal(Math.max(...seen.map((f) => f.grounds)), 0, "a second ground under it");
      }
    },
  },
  {
    name: "context and usage open from the bar",
    async run(e, t) {
      await chat(e, t);
      const k = await standIn(e);
      k.ctl(stageOf(e).S.long, { op: "hook", event: "statusline", payload: { cost: { total_cost_usd: 1.25, total_duration_ms: 620000, total_api_duration_ms: 240000, total_lines_added: 40, total_lines_removed: 12 } } });
      await sleep(900);
      await twice(e, t, "the context", async () => (await e.hover("Message Claude"), await e.click(`xy=${await inBar(e, `const r = bar.querySelector('[aria-label^="Context:"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]`)}`)), /Used/);
      await twice(e, t, "the usage", async () => {
        await e.type("/usage");
        await sleep(300);
        await e.key("enter");
      }, /1\.25/);
      await clear(e, t);
    },
  },
  {
    name: "rewind shows its newest message and its end, and never lies under the title bar",
    async run(e, t) {
      const { S } = stageOf(e);
      for (const size of [[1440, 900], [1000, 650]]) {
        await e.resize(...size);
        await chat(e, t);
        await sleep(400);
        await e.js(`window.dispatchEvent(new CustomEvent("na-cv-rewind", { detail: { sid: ${JSON.stringify(S.long)} } })); return true`);
        await opened(e, t, "rewind");
        await sleep(900);
        const at = await e.js(`const p = ${panel}, r = p.getBoundingClientRect(); const body = p.querySelector(".fg-popover-panel__body"); const list = p.querySelector(".fg-cc-rewind__scroll"); const last = [...p.querySelectorAll('[role="option"], [role="menuitem"], button')].filter((x) => /Step 30/.test(x.innerText)).at(-1)?.getBoundingClientRect(); return { top: r.top, hidden: body.scrollHeight - body.clientHeight, left: list.scrollHeight - list.clientHeight - list.scrollTop, last: last && last.bottom <= r.bottom }`);
        t.ok(at.top >= 36, `rewind starts ${at.top} px under the window's top (${size})`);
        t.ok(at.hidden <= 1, `${at.hidden} px of rewind are cut off (${size})`);
        t.ok(at.left <= 1 && at.last, `the newest message is not in view (${size}): ${JSON.stringify(at)}`);
        await e.key("escape");
        await gone(e, t, "rewind");
        await typesOn(e, t, "rewind");
      }
    },
  },
  {
    name: "a second step of rewind and back",
    async run(e, t) {
      const { S } = stageOf(e);
      await chat(e, t);
      await e.js(`window.dispatchEvent(new CustomEvent("na-cv-rewind", { detail: { sid: ${JSON.stringify(S.long)} } })); return true`);
      await opened(e, t, "rewind");
      await sleep(700);
      await e.key("enter");
      await t.until(() => e.js(`return /Restore/.test((${panel})?.innerText ?? "")`), "the choices did not come");
      await sleep(600);
      await e.key("escape");
      await sleep(600);
      if (await e.js(`return !!(${panel})`)) await e.key("escape");
      await gone(e, t, "rewind");
      t.ok(await focused(e), "the cursor is not in the field");
    },
  },
  {
    name: "work in the background: its row opens what it does",
    async run(e, t) {
      const { S } = stageOf(e);
      await chat(e, t);
      const line = (o) => appendFileSync(`${e.home}-cli/claude/projects/ask/${S.long}.jsonl`, `${JSON.stringify({ timestamp: new Date().toISOString(), sessionId: S.long, uuid: `bar-${Date.now()}-${Math.random()}`, ...o })}\n`);
      const start = (id, name) => {
        line({ type: "assistant", message: { id: `m-${id}`, role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id: `toolu_${id}`, name: "Bash", input: { command: "sleep 600", description: name, run_in_background: true } }], usage: { input_tokens: 1200, output_tokens: 300 } } });
        line({ type: "user", toolUseResult: { stdout: "", backgroundTaskId: id }, message: { role: "user", content: [{ type: "tool_result", tool_use_id: `toolu_${id}`, content: `Command running in background with ID: ${id}` }] } });
      };
      start("b1", "Watch the build");
      start("b2", "Serve the site");
      // (How many, depends on what the cases before left at work.)
      const pill = `[...document.querySelectorAll("button")].find((b) => /^\\d+ working/.test(b.innerText) && b.checkVisibility({ visibilityProperty: true }) && !b.closest("[inert]"))`;
      await t.until(() => e.js(`return !!${pill}`), "nothing says that something works", 8000);
      await sleep(600);
      for (let i = 0; i < 2; i++) {
        await e.click(`xy=${await e.js(`const r = ${pill}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`)}`);
        t.ok(/Watch the build[\s\S]*Serve the site|Serve the site[\s\S]*Watch the build/.test(await opened(e, t, "the list of tasks")), "a task is missing");
        await sleep(600);
        const off = await e.js(`return [...document.querySelectorAll(".fg-cc-activity-row")].map((r) => { const [a, b] = [".fg-cc-activity-row__icon svg", ".fg-cc-activity-row__title"].map((s) => r.querySelector(s)?.getBoundingClientRect()); return a && b ? Math.round(a.top + a.height / 2 - b.top - b.height / 2) : null; })`);
        t.ok(off.every((x) => x !== null && Math.abs(x) <= 1), `the symbols stand ${off} px off their words`);
        await e.key("escape");
        await gone(e, t, "the list of tasks");
      }
      // Whatever has something to show opens from the list, by hand and by key.
      for (const how of ["click", "key"]) {
        await e.click(`xy=${await e.js(`const r = ${pill}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`)}`);
        await opened(e, t, "the list of tasks");
        await sleep(500);
        if (how === "click") await e.js(`[...document.querySelectorAll(".fg-cc-activity-row")].find((r) => r.innerText.includes("Serve the site")).querySelector('button[aria-label*="Open"], button').click(); return true`);
        else {
          await e.js(`[...document.querySelectorAll(".fg-cc-activity-row")].find((r) => r.innerText.includes("Serve the site")).focus(); return true`);
          await e.key("enter");
        }
        await t.until(() => e.js(`return [...document.querySelectorAll('[role="dialog"]')].some((d) => d.innerText.includes("Serve the site") && !d.querySelector(".fg-cc-activity-row"))`), `its output does not open (${how})`);
        await sleep(400);
        await e.key("escape");
        await gone(e, t, "its output");
      }
    },
  },
];
