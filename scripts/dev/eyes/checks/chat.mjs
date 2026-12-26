// Reading a chat: nothing the reader did not ask for moves the words before them.
import { chat, leap, LOOK, press, rises, scrollTo, still, there, way, writer } from "../talk.mjs";
import { connect, sleep } from "../../lib.mjs";
import { readFileSync } from "node:fs";

const see = (what) => `${LOOK} return ${what};`;
const LINES = ".cc-say p, .cc-prompt__text, .fg-tool-step__row";
const LONG = "The check accepted a missing token, and nobody saw it, as the test only asked for a user. ".repeat(4);

export const cases = [
  {
    name: "a long chat is there at once and at its end, also the first time",
    fresh: true,
    async run(e, t) {
      await e.click("Usage");
      await sleep(300);
      const seen = await t.frames(see(`all(".cc-say").length ? [Math.round(end), Math.round(topOf(${JSON.stringify(LINES)})), S.closest(".cc-view").querySelector(".cc-dock") ? 1 : 0] : null`), () => e.click("landing-site"), 1500);
      t.ok(seen.length > 5, "the chat did not come");
      t.ok(seen.every(([end]) => end <= 1), `not at the end in ${seen.filter(([end]) => end > 1).length} frames, by up to ${Math.max(...seen.map(([end]) => end))} px`);
      t.ok(still(seen.map(([, y]) => y)), `the last line moved: ${way(seen.map(([, y]) => y))}`);
      const filled = await e.js(see(`topOf(${JSON.stringify(LINES)}) !== null && all(${JSON.stringify(LINES)})[0].getBoundingClientRect().top < S.getBoundingClientRect().top + 80`));
      t.ok(filled, "the pane is not full of lines");
    },
  },
  {
    name: "new words at the end push the old ones up, once and softly; the last line always ends at the same place",
    async run(e, t) {
      const w = await chat(e, t);
      const k = `three${Date.now() % 1e6}`;
      w.user(`Say three things, ${k}.`);
      w.say(`First, ${k}: ${LONG}`);
      await there(e, t, `First, ${k}`);
      const foot = await e.js(see(`all(".cc-say").at(-1).getBoundingClientRect().bottom`));
      const timed = await t.frames(see(`((y) => (y === null ? null : [y, performance.now()]))(topOf(".cc-say p", ${JSON.stringify(`First, ${k}`)}))`), async () => {
        w.say(`Second: ${LONG}`);
        await sleep(500);
        w.say(`Third: ${LONG}`);
      }, 1200);
      const seen = timed.map(([y]) => y);
      t.ok(rises(seen), `the first answer came down again on its way up: ${way(seen)}`);
      const all = seen[0] - seen.at(-1);
      t.ok(all > 100, `it went up by ${all} px only`);
      t.ok(leap(timed) < 0.97, `one frame took ${(leap(timed) * 100).toFixed(0)} % of a way up: ${way(seen)}`);
      const now = await e.js(see(`all(".cc-say").at(-1).getBoundingClientRect().bottom`));
      t.ok(Math.abs(now - foot) < 1.5, `the last line ends at ${now}, before at ${foot}`);
    },
  },
  {
    name: "further up nothing moves while new words, steps and pictures come; the button counts them and goes there",
    async run(e, t) {
      const w = await chat(e, t);
      w.user("A question to read while the next one runs.");
      const k = `read${Date.now() % 1e6}`;
      w.say(`Read this, ${k}: ${LONG}`);
      for (let i = 0; i < 4; i++) w.say(`More to read, ${k} ${i}: ${LONG}`);
      await there(e, t, `${k} 3`);
      await scrollTo(e, ".cc-say p", `Read this, ${k}`);
      const seen = await t.frames(see(`topOf(".cc-say p", ${JSON.stringify(`Read this, ${k}`)})`), async () => {
        w.user("The next question.");
        w.say(`An answer. ${LONG}`);
        await sleep(300);
        w.ran("pnpm test", "ok\n".repeat(20));
        w.say("Done.");
      }, 900);
      t.ok(still(seen), `the line moved between ${Math.min(...seen)} and ${Math.max(...seen)}`);
      t.ok(/new/.test(await e.js(`return [...document.querySelectorAll(".cc-jump")].map((b) => b.innerText).join()`)), "the button does not say that something new came");
      const down = await t.frames(see(`[Math.round(end), Math.min(innerHeight, topOf(".cc-say p", "Done.") ?? innerHeight)]`), () => e.click("css=.cc-jump"), 900);
      t.ok(down.at(-1)[0] <= 1, "the button did not go to the end");
      t.ok(rises(down.map(([, y]) => y)), `the way down went back and forth: ${way(down.map(([, y]) => y))}`);
      t.ok(new Set(down.map(([, y]) => Math.round(y))).size > 4, "it is there without a way");
      t.ok(await e.js(`return !document.querySelector(".cc-jump")`), "the button stayed");
    },
  },
  {
    name: "a sent message is there at once and stays where it is when Claude has it",
    async run(e, t) {
      await chat(e, t);
      await e.click("css=.cc-dock textarea");
      const words = `Hello from the click test ${Date.now()}`;
      await e.type(words);
      const seen = await t.frames(see(`(() => { const p = all(".cc-prompt__text", ${JSON.stringify(words)}).at(-1); const old = all(".cc-prompt__text").filter((x) => x !== p).at(-1); return p ? [p.getBoundingClientRect().top, old.getBoundingClientRect().top, all(".cc-prompt__text", ${JSON.stringify(words)}).length] : null; })()`), () => e.key("return"), 2500);
      t.ok(seen.length > 10, "the message did not come");
      t.ok(seen.every(([, , n]) => n === 1), "it stood there twice");
      t.ok(rises(seen.map(([y]) => y)), `it came down again: ${way(seen.map(([y]) => y))}`);
      t.ok(rises(seen.map(([, y]) => y)), "the message before it came down again");
    },
  },
  {
    name: "a long prompt unfolds under its first line and folds again, at the end and further up",
    async run(e, t) {
      const w = await chat(e, t);
      const words = `Unfold me ${Date.now()}`;
      w.user(`${words}\n${Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join("\n")}`);
      await there(e, t, words);
      for (const place of ["at the end", "further up"]) {
        if (place === "further up") {
          for (let i = 0; i < 4; i++) w.say(`Then ${words} ${i}: ${LONG}`);
          await there(e, t, `${words} 3`);
          await scrollTo(e, ".cc-prompt__text", words, 160);
        }
        for (const label of ["Show all", "Show less"]) {
          if (label === "Show less") await scrollTo(e, ".cc-prompt__more", label, 400);
          const seen = await t.frames(see(`topOf(".cc-prompt__text", ${JSON.stringify(words)})`), () => press(e, ".cc-prompt__more", label), 700);
          t.ok(still(seen), `${label}, ${place}: the message moved between ${Math.min(...seen)} and ${Math.max(...seen)}`);
        }
      }
    },
  },
  {
    name: "a turn folds and unfolds under its message, and says how many steps it holds",
    async run(e, t) {
      const w = await chat(e, t);
      const words = `Fold this turn ${Date.now()}`;
      w.user(words);
      w.ran("ls");
      w.say(`Under it: ${LONG}`);
      w.user("And one more.");
      w.say(`After it, ${words.slice(-6)}. ${LONG}`);
      await there(e, t, `After it, ${words.slice(-6)}`);
      const fold = async (want) => {
        const seen = await t.frames(see(`topOf(".cc-prompt__text", ${JSON.stringify(words)})`), () => e.js(see(`(all(".fg-agent-turn", ${JSON.stringify(words)}).at(-1).querySelector(".fg-agent-turn__fold").click(), true)`)), 700);
        t.ok(still(seen), `the message moved between ${Math.min(...seen)} and ${Math.max(...seen)}`);
        t.equal(await e.js(see(`all(".fg-agent-turn", ${JSON.stringify(words)}).at(-1).classList.contains("is-collapsed")`)), want, "folded");
      };
      await scrollTo(e, ".cc-prompt__text", words, 200);
      await fold(true);
      await fold(false);
      await fold(true);
      await fold(false);
    },
  },
  {
    name: "what a message can do: copy, and going back to it; Escape leaves",
    async run(e, t) {
      const w = await chat(e, t);
      w.user("Go back to this one.");
      w.say("Yes, that one.");
      await there(e, t, "Yes, that one.");
      const p = await e.js(see(`(() => { const r = all(".cc-prompt__text", "Go back to this one.").at(-1).getBoundingClientRect(); return [r.left + 40, r.top + 10]; })()`));
      for (let i = 0; i < 2; i++) {
        await e.cmd({ cmd: "mouse", type: "move", x: p[0], y: p[1] });
        await sleep(250);
        t.ok(await e.js(see(`+getComputedStyle(all(".cc-prompt", "Go back to this one.").at(-1).querySelector(".cc-prompt__actions")).opacity > 0.5`)), "the actions do not show under the pointer");
        await e.js(see(`(all(".cc-prompt", "Go back to this one.").at(-1).querySelector('[aria-label="Rewind to here"]').click(), true)`));
        await t.until(() => e.js(`return !!document.querySelector(".fg-cc-rewind")`), "the way back did not open");
        await sleep(400);
        await e.key("escape");
        await t.until(() => e.js(`return !document.querySelector(".fg-cc-rewind")`), "Escape did not close it");
        await sleep(300);
      }
    },
  },
  {
    name: "a summary and another agent's message stand apart from Claude's words",
    async run(e, t) {
      const w = await chat(e, t);
      w.peer("api-server reviewer", "The tests need Node 22.");
      w.user("The story so far, in short.", { isCompactSummary: true });
      w.say("Back to work.");
      await there(e, t, "Back to work.");
      const look = (css) => `(() => { const el = all(${css}).at(-1); return el ? [Math.round(el.getBoundingClientRect().left), getComputedStyle(el).color] : null; })()`;
      const [peer, own] = await e.js(see(`[${look('".cc-aside p", "Node 22"')}, ${look('".cc-say p", "Back to work"')}]`));
      t.ok(peer[0] > own[0] + 12 && peer[1] !== own[1], `it looks like Claude's own: ${peer} and ${own}`);
      for (const label of ["Show summary", "Hide summary", "Show summary", "Hide summary"]) {
        const seen = await t.frames(see(`topOf("button", "summary")`), () => press(e, "button", label), 500);
        t.ok(still(seen), `${label}: the line moved between ${Math.min(...seen)} and ${Math.max(...seen)}`);
        t.equal(await e.js(see(`all(".cc-aside", "The story so far").length`)), label === "Show summary" ? 1 : 0, label);
      }
    },
  },
  {
    name: "an answer that reads from the right starts there, code in it does not",
    async run(e, t) {
      const w = await chat(e, t);
      w.say("الشرح هنا.\n\n- عنصر\n\n```ts\nconst a = 1;\n```");
      await there(e, t, "الشرح");
      const [p, code] = await e.js(see(`(() => { const s = all(".cc-say", "الشرح").at(-1); return [s.querySelector("p"), s.querySelector("pre code, pre")].map((x) => { const r = document.createRange(); r.selectNodeContents(x); const [a, b] = [r.getClientRects()[0], s.getBoundingClientRect()]; return [a.left - b.left, b.right - a.right]; }); })()`));
      t.ok(p[1] < 4 && p[0] > 100, `the paragraph is ${p.map(Math.round)} px from the edges`);
      t.ok(code[0] < 40, "the code is not on its left");
    },
  },
  {
    name: "an agent that ended says why, and gives back the words that were not sent",
    async run(e, t) {
      await chat(e, t);
      const { W } = JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));
      const c = await connect(e.home, { name: "eyes-chat", subscribe: true });
      const made = [];
      const layout = c.state().layouts[W["landing-site"]];
      const start = async (profile_id) => {
        const s = await c.req("session_start", { workspace_id: W["landing-site"], profile_id, cols: 100, rows: 32 });
        made.push(s.id);
        return s.id;
      };
      try {
        const { env } = c.state().profiles.find((p) => p.id === "ask");
        await c.req("profile_save", { profile: { id: "dies", name: "Dies", engine: "claude", command: "/bin/ls", args: ["--nope"], env, icon: "claude", builtin: false } });
        await start("dies");
        const said = await t.until(() => e.js(`return document.querySelector(".cc-over")?.innerText`), "it does not say why it ended", 8000);
        t.ok(/stopped with an error/.test(said) && /usage: ls/.test(said) && /Exit code 1/.test(said), `it says: ${said}`);
        const bar = await e.js(`return document.querySelector(".cc-dock .na-pane__ended")?.innerText.trim()`);
        t.equal(bar, "Restart", "the bar under it");
        const sid = await start("ask");
        await t.until(() => e.js(`return [...document.querySelectorAll(".cc-lead")].some((l) => l.innerText.includes("I am ready"))`), "the second agent did not come", 8000);
        await sleep(600);
        await e.type("these words never went out");
        await sleep(300);
        writer(e, sid).ctl({ op: "exit" });
        const left = await t.until(() => e.js(`return document.querySelector(".cc-unsent")?.innerText`), "the words are gone", 8000);
        t.ok(/were not sent/.test(left) && /these words never went out/.test(left) && !/·/.test(left), `it says: ${left}`);
        await e.click("css=.cc-unsent button");
        await t.until(() => e.js(`return document.body.innerText.includes("Copied")`), "Copy did not say that it did");
      } finally {
        for (const id of made) await c.req("session_close", { id }).catch(() => {});
        await c.req("profile_delete", { id: "dies" }).catch(() => {});
        await c.req("layout_set", { workspace_id: W["landing-site"], layout });
        c.close();
      }
      await sleep(600);
      t.equal(await e.js(`return document.querySelectorAll(".cc-over, .cc-unsent").length`), 0, "what was left behind");
    },
  },
];
