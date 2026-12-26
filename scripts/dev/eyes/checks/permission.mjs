// What Claude asks, on the bar: a tool, a change, a plan, questions, the CLI's own menus, tight places.
// (That a yes is only ever a meant one is ask/check.mjs; here is how the card looks and moves.)
import { chat, focused, sleep, stageOf, standIn, words } from "../bar.mjs";

const CARD = `[...document.querySelectorAll("[data-ask]")].find((x) => x.checkVisibility({ visibilityProperty: true }) && !x.closest('[aria-hidden="true"], [inert]'))`;
const onCard = (e, code) => e.js(`const card = ${CARD}; ${code}`);
const text = (e) => onCard(e, `return card?.innerText ?? ""`);
/** Where the buttons, the microphone and the field's words stand. */
const PLACES = `const card = ${CARD}; if (!card) return null; const bar = card.closest(".cc-composer");
  const at = (x) => { const r = x?.getBoundingClientRect(); return r && r.height ? [Math.round(r.left), Math.round(r.top), Math.round(r.width)].join(":") : "-"; };
  return [...card.querySelectorAll(".fg-ask__actions button"), bar.querySelector(".cc-mic")].map(at).join(" ")`;
const places = (e) => e.js(PLACES);

/** Puts `cards` on the chat's terminal, one after the other, and waits for the first. */
async function put(e, t, cards, sid = stageOf(e).S.long) {
  const ask = await standIn(e);
  const from = Date.now();
  ask.ctl(sid, { op: "cards", cards });
  await t.until(() => text(e), "no card came");
  return { answers: () => ask.answers(sid, from), sent: () => ask.sentTo(sid, from) };
}
async function none(e, t, sid) {
  const ask = await standIn(e);
  ask.ctl(sid ?? stageOf(e).S.long, { op: "reset" });
  await t.until(async () => !(await text(e)), "a card stayed");
}
async function start(e, t) {
  await chat(e, t);
  await none(e, t);
  await sleep(400);
  return standIn(e);
}
/** Long enough to have been read. */
const read = () => sleep(1100);

const LONG = Array.from({ length: 40 }, (_, i) => `touch made-${i + 1}.txt`).join("\n");
const TABS = (id) => ({
  id,
  tool: { name: "AskUserQuestion", input: { questions: [
    { question: "Which database may I drop?", header: "Database", multiSelect: false, options: [{ label: "Staging", description: "Only test data" }, { label: "Production", description: "Real users" }] },
    { question: "What else should go?", header: "Cleanup", multiSelect: true, options: [{ label: "Logs", description: "Old ones" }, { label: "Caches", description: "All of them" }] },
  ] } },
  lines: ["←  ☐ Database  ☐ Cleanup  ✔ Submit  →", "", "Which database may I drop?", ""],
  options: ["Staging", "Production", "Type something."],
});

export const cases = [
  {
    name: "a card grows out of the bar on buttons that stand still, twice, and leaves the same way",
    async run(e, t) {
      const ask = await start(e, t);
      for (const round of ["first", "second"]) {
        const seen = await t.frames(PLACES, () => put(e, t, [ask.bash("rm -rf dist && pnpm build")]), 1400);
        const at = [...new Set(seen.filter(Boolean))];
        t.equal(at.length, 1, `${round}: the buttons moved (${at.join(" | ")})`);
        const top = `const f = [...document.querySelectorAll(".cc-composer .fg-composer__field")].find((x) => x.offsetWidth); return Math.round(f.getBoundingClientRect().top)`;
        const tops = await t.frames(top, () => e.click("Allow"), 900);
        const back = tops.findIndex((y, i) => i && y < tops[i - 1] - 1);
        t.equal(back, -1, `${round}: closing went back up (${[...new Set(tops)]})`);
        await t.until(async () => !(await text(e)), "the answered card stayed");
        await sleep(500);
      }
    },
  },
  {
    name: "the main button fills once, never backwards",
    async run(e, t) {
      const ask = await start(e, t);
      const fill = `const b = (${CARD})?.querySelector(".fg-ask__allow"); if (!b) return null; const s = getComputedStyle(b); return s.animationName.startsWith("na-arm") ? parseFloat(s.backgroundSize) : 100`;
      const seen = (await t.frames(fill, () => put(e, t, [ask.bash("pnpm test")]), 1500)).filter((x) => x !== null);
      const back = seen.findIndex((x, i) => i && x < seen[i - 1] - 1);
      t.equal(back, -1, `it went from ${seen[back - 1]} to ${seen[back]} %`);
      t.equal(seen.at(-1), 100, "it never got full");
      await none(e, t);
    },
  },
  {
    name: "words typed under a card move nothing, and say no with their reason",
    async run(e, t) {
      const ask = await start(e, t);
      const { answers, sent } = await put(e, t, [ask.bash("git push --force")]);
      await read();
      const was = await places(e);
      await e.type("not on main");
      await sleep(300);
      t.equal(await places(e), was, "the buttons or the microphone moved");
      await e.click("Deny with this");
      await t.until(async () => !(await text(e)), "the denied card stayed");
      await t.until(async () => answers()[0]?.answer === 3 && sent().join() === "not on main", "the reason did not arrive");
      await t.until(async () => (await words(e)) === "", "the words stayed in the field");
    },
  },
  {
    name: "a change shows as a diff, a tool's values with the long one last",
    async run(e, t) {
      const ask = await start(e, t);
      const { answers } = await put(e, t, [ask.edit("/w/src/auth.ts", "return user.length > 0;", "if (!token) return false;")]);
      t.ok(/edit a file/.test(await text(e)) && /auth\.ts/.test(await text(e)), "the file is not named");
      t.ok(await onCard(e, `return card.querySelectorAll(".fg-diff [class*=add], .fg-diff [class*=del]").length > 0`), "no diff");
      await read();
      await e.key("escape");
      await t.until(async () => !(await text(e)), "Escape left the card");
      t.ok(!answers().some(ask.yes), "Escape said yes");
      await sleep(500);
      await put(e, t, [ask.other("mcp__github__create_pull_request", { body: "One\n\ndraft: true", draft: false, title: "Filter cards" }, "github - create_pull_request (MCP)", ["title: Filter cards"])]);
      const said = await onCard(e, `return card.querySelector(".fg-ask__input").textContent`);
      t.equal(said, "draft: false\ntitle: Filter cards\nbody:\n  One\n\n  draft: true", "the values of the call");
      await none(e, t);
    },
  },
  {
    name: "a long request says how much is below, beside the text, and what a yes also allows stays in view",
    async run(e, t) {
      const ask = await start(e, t);
      await put(e, t, [ask.plan(`# Clean up\n\n${Array.from({ length: 40 }, (_, i) => `- Step ${i + 1}`).join("\n")}`)]);
      await read();
      const [hint, body, always, actions] = await onCard(e, `const y = (s) => { const r = card.querySelector(s)?.getBoundingClientRect(); return r && [r.top, r.bottom]; }; return [y("[data-ask-hint]"), y(".fg-ask__body"), y(".fg-ask__always"), y(".fg-ask__actions .fg-button--primary")]`);
      t.ok(hint && /^\d+ more lines$/.test(await onCard(e, `return card.querySelector("[data-ask-hint]").textContent`)), "nothing says there is more");
      t.ok(hint[0] >= body[1] && hint[1] <= actions[0], `the hint (${hint}) lies on the text (to ${body[1]}) or the buttons (from ${actions[0]})`);
      t.ok(always && always[1] <= body[1] + 1, "the choice under the plan is out of view");
      await onCard(e, `const b = card.querySelector(".fg-ask__body"); b.scrollTop = b.scrollHeight; return true`);
      await t.until(() => onCard(e, `return !card.querySelector("[data-ask-hint]")`), "at the end it still says there is more");
      await e.click("Keep planning");
      await t.until(async () => !(await text(e)), "the plan stayed");
    },
  },
  {
    name: "the end of a long command is not hidden behind the choice under it",
    async run(e, t) {
      const ask = await start(e, t);
      await put(e, t, [ask.bash(LONG)]);
      await read();
      await e.click("Show the end");
      await t.until(() => onCard(e, `return !!card.querySelector(".fg-ask__allow")?.offsetWidth`), "Allow did not come after the end was shown");
      const [end, row] = await onCard(e, `const r = document.createRange(); r.selectNodeContents(card.querySelector("[data-runs]")); return [[...r.getClientRects()].at(-1).bottom, card.querySelector(".fg-ask__always").getBoundingClientRect().top]`);
      t.ok(end <= row + 2, `the last line ends at ${end}, the row over it begins at ${row}`);
      await none(e, t);
    },
  },
  {
    name: "one question: choosing moves nothing, there is one field for an own answer",
    async run(e, t) {
      const ask = await start(e, t);
      const { answers } = await put(e, t, [ask.ask("Which database may I drop?", ["Staging", "Production", "Neither"])]);
      await read();
      t.ok(!/Other/.test(await text(e)), "a second place for an own answer");
      const was = await places(e);
      await e.click("Staging");
      await sleep(400);
      t.equal(await places(e), was, "the buttons moved when an option was chosen");
      await e.click("Submit");
      await t.until(async () => !(await text(e)), "the answered question stayed");
      await t.until(async () => answers().length > 0, "no answer arrived");
      t.equal(answers()[0].answer, 1, "the answer");
      await sleep(500);
      const own = await put(e, t, [ask.ask("Which one then?", ["A", "B"])]);
      await read();
      await e.type("the old one");
      await e.click("Answer with this");
      await t.until(async () => own.answers()[0]?.text === "the old one", "the own answer did not arrive");
    },
  },
  {
    name: "several questions: a tab is there at once, its buttons stand still, Escape leaves the card's field",
    async run(e, t) {
      const ask = await start(e, t);
      await put(e, t, [TABS(`toolu_tabs${Date.now()}`)]);
      await read();
      const look = `const c = ${CARD}; const p = c.querySelector(".fg-ask__panel"); const b = c.querySelector(".fg-ask__actions .fg-button--primary").getBoundingClientRect(); return [parseFloat(getComputedStyle(p).opacity), Math.round(b.top)]`;
      for (const tab of ["Cleanup", "Database"]) {
        const seen = await t.frames(look, () => e.click(tab), 700);
        t.ok(Math.min(...seen.map(([o]) => o)) >= 0.35, `${tab}: the question was gone for a moment (${Math.min(...seen.map(([o]) => o))})`);
        t.equal([...new Set(seen.map(([, y]) => y))].length, 1, `${tab}: the buttons went up or down`);
      }
      await e.click("Other…");
      await t.until(() => e.js(`return document.activeElement.matches("[data-ask] textarea")`), "Other… opened no field");
      await e.key("escape");
      await t.until(() => focused(e), "Escape did not lead back to the message field");
      t.ok(await text(e), "Escape in the card's field took the card away");
      await e.click("Cancel");
      await t.until(async () => !(await text(e)), "Cancel left the card");
    },
  },
  {
    name: "the CLI's own menus: a title, what it says under it, its options",
    async run(e, t) {
      const ask = await start(e, t);
      const trust = await put(e, t, [{ id: "m1", hook: false, lines: ["Do you trust the files in this folder?", "", "/work/app", "", "Claude Code may run files here.", ""], options: ["Yes, proceed", "No, exit"] }]);
      await read();
      t.equal(await onCard(e, `return [card.querySelector(".fg-ask__title").textContent, ...[...card.querySelectorAll(".fg-ask__context p")].map((p) => p.textContent)]`), ["Do you trust the files in this folder?", "/work/app", "Claude Code may run files here."], "the menu's words");
      await e.click("No, exit");
      await e.click("Submit");
      await t.until(async () => trust.answers()[0]?.answer === 2, "the chosen row did not arrive");
      await none(e, t);
      await sleep(500);
      await put(e, t, [{ id: "m2", hook: false, lines: ["New MCP servers found in .mcp.json", "", "Select any you wish to enable.", ""], options: ["[x] github", "[ ] sentry"] }]);
      const said = await text(e);
      t.ok(/New MCP servers found/.test(said) && /Confirm/.test(said) && !/Review answers/.test(said), `the list says ${said}`);
      await none(e, t);
    },
  },
  {
    name: "the review: each question with its answer, one Cancel, one Submit answers",
    async run(e, t) {
      const lines = ["←  ☒ Database  ☒ Release  ✔ Submit  →", "", "Review your answers", "", " ● Which database may I drop?", "   → Staging", " ● Ship today?", "   → Yes", "", "Ready to submit your answers?", ""];
      await start(e, t);
      const { answers } = await put(e, t, [{ id: "rev", hook: false, lines, options: ["Submit answers", "Cancel"] }]);
      await read();
      t.equal(await onCard(e, `return [card.querySelector(".fg-ask__title").textContent, ...[...card.querySelectorAll("dt, dd, button")].map((x) => x.textContent)]`), ["Review your answers", "Which database may I drop?", "Staging", "Ship today?", "Yes", "Cancel", "Submit answers"], "the review");
      await e.click("Submit answers");
      await t.until(async () => answers()[0]?.answer === 1, "the answers were not submitted");
      await none(e, t);
    },
  },
  {
    name: "letters that only look right are marked in a question too",
    async run(e, t) {
      const ask = await start(e, t);
      await put(e, t, [ask.ask("Open https://ex\u0430mple.com/login\u200b now?", ["Yes, open", "No"])]);
      const marks = await onCard(e, `return [...card.querySelectorAll(".fg-ask__title mark")].map((m) => m.textContent)`);
      t.equal(marks, ["\u0430", "U+200B"], "the marks in the title");
      await none(e, t);
    },
  },
  {
    name: "in a wall Cmd+Enter answers the card beside the cursor and leaves the pane as it is",
    async run(e, t) {
      const ask = await start(e, t);
      const sid = stageOf(e).S.wall3;
      await e.click("wall");
      await sleep(900);
      const { answers } = await put(e, t, [ask.bash("pnpm test")], sid);
      // By hand: a press makes the pane the front one too (another pane may have been it before).
      const at = await onCard(e, `const r = card.closest(".cc-composer").querySelector("textarea").getBoundingClientRect(); return [Math.round(r.left + 40), Math.round(r.top + r.height / 2)]`);
      await e.click(`xy=${at}`);
      await read();
      const wide = () => e.js(`return Math.round([...document.querySelectorAll(".na-pane")].find((x) => x.innerText.includes("Write the release notes") && x.checkVisibility({ visibilityProperty: true })).getBoundingClientRect().width)`);
      const was = await wide();
      await e.key("cmd+enter");
      await t.until(async () => answers()[0]?.answer === 1, "the key did not answer");
      await sleep(400);
      t.equal(await wide(), was, "the pane changed its size");
      await none(e, t, sid);
    },
  },
  {
    name: "a small pane shows every option, and its card opens in one movement",
    size: [1100, 700],
    async run(e, t) {
      const ask = await start(e, t);
      const sid = stageOf(e).S.wall3;
      await e.click("wall");
      await sleep(900);
      const seen = await t.frames(`const c = ${CARD}; const f = c?.closest(".cc-composer").querySelector(".fg-composer__field"); return c ? [Math.round(f.getBoundingClientRect().top), Math.round(c.querySelector(".fg-button--primary").getBoundingClientRect().top)] : null`, () => put(e, t, [ask.ask("Which database may I drop?", ["Staging", "Production", "Neither"])], sid), 1500);
      const s = seen.filter(Boolean);
      t.equal([...new Set(s.map(([, y]) => y))].length, 1, "the buttons moved");
      t.ok(s.every(([y], i) => !i || y <= s[i - 1][0] + 1), `the card did not only grow (${[...new Set(s.map(([y]) => y))]})`);
      t.ok(await onCard(e, `const b = card.querySelector(".fg-ask__body").getBoundingClientRect(); return [...card.querySelectorAll(".fg-ask__option")].every((o) => { const r = o.querySelector(".fg-ask__option-text").getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= b.bottom + 1; })`), "an option is out of view");
      await none(e, t, sid);
    },
  },
  {
    name: "a card in a low pane gives up its empty space before a line is hidden",
    size: [860, 640],
    async run(e, t) {
      await e.resize(1440, 900);
      await sleep(500);
      await e.click("api-server");
      await t.until(() => text(e), "the asking agent's card did not come");
      await e.resize(860, 640);
      await sleep(900);
      const [hint, low] = await onCard(e, `return [card.querySelector("[data-ask-hint]")?.textContent ?? "", card.dataset.low]`);
      t.equal([hint, low], ["", ""], "what the low card says is hidden");
      t.ok(await onCard(e, `const b = card.querySelector(".fg-ask__body"); return b.scrollHeight <= b.clientHeight + 2`), "the card scrolls although it could fit");
    },
  },
  {
    name: "without room a no still counts, by click, by key and in words, and all of it opens over the window",
    size: [901, 600],
    async run(e, t) {
      const ask = await standIn(e);
      const sid = stageOf(e).S.wall3;
      // (So narrow a window folds its sidebar.)
      await e.click("Show sidebar");
      await sleep(500);
      await e.click("wall");
      await sleep(900);
      for (const no of ["click", "key", "words"]) {
        const { answers } = await put(e, t, [ask.bash(LONG)], sid);
        await t.until(() => onCard(e, `return card?.dataset.room === "tight"`), "it does not say that there is no room");
        await read();
        if (no === "click") {
          await e.click("Show all of it");
          await t.until(() => onCard(e, `return card?.matches(":popover-open")`), "all of it did not open");
          await sleep(400);
          await e.key("escape");
          await t.until(() => onCard(e, `return card?.dataset.room === "tight"`), "it did not go back");
          await read();
          await e.click("Deny");
        } else if (no === "key") await e.key("escape");
        else {
          const was = await places(e);
          await e.type("too many");
          await sleep(300);
          t.equal(await places(e), was, "words moved the buttons in the small pane");
          await e.key("enter");
        }
        await t.until(async () => !(await text(e)), `no by ${no} did nothing`);
        await sleep(300);
        t.ok(!answers().some(ask.yes), `no by ${no} let it run`);
        await none(e, t, sid);
        await sleep(500);
      }
    },
  },
];
