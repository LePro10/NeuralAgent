// The Usage page: what is left of the plan, the cost, the rankings, the token table. The figures come
// from transcripts written here, the limits the way Claude Code sends them.
import { appendFileSync, readFileSync } from "node:fs";
import { sleep } from "../../lib.mjs";

const U = ".na-usage";
const text = (e) => e.js(`return document.querySelector("${U}")?.innerText ?? ""`);
const read = (e, t) => t.until(async () => /\$\d/.test(await text(e)) && !(await e.js(`return !!document.querySelector("${U} [aria-busy=true], ${U} [data-busy]")`)), "no figures", 15000);
/** Brings a button of the page on the screen, and presses it. */
const press = async (e, name) => {
  await e.js(`[...document.querySelectorAll("${U} button")].find((b) => b.innerText.trim() === ${JSON.stringify(name)})?.scrollIntoView({ block: "center" }); return true;`);
  await e.click(name);
};
const LONG = "claude-a-model-with-a-remarkably-long-name-20991231";

/** Seven models, one with a long name, and what Claude Code reports about the plan. */
async function spend(e) {
  const { S } = JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));
  const sid = S.long;
  const at = Date.now();
  const line = (o) => JSON.stringify(o) + "\n";
  const models = [LONG, "claude-opus-4-1", "claude-sonnet-4-5", "claude-haiku-4-5", "claude-sonnet-4", "claude-opus-4"];
  appendFileSync(
    `${e.home}-cli/claude/projects/ask/usage-check.jsonl`,
    models.map((model, i) => line({ type: "assistant", timestamp: new Date(at).toISOString(), sessionId: "usage-check", cwd: `${e.home}-cli/ws/wall`, uuid: `u${at}${i}`, requestId: `r${at}${i}`, message: { id: `m${at}${i}`, role: "assistant", model, content: [], usage: { input_tokens: 90_000 * (i + 1), output_tokens: 8_000, cache_read_input_tokens: 1_200_000, cache_creation_input_tokens: 40_000 } } })).join(""),
  );
  const soon = (h) => Math.round(at / 1000) + h * 3600;
  appendFileSync(`${e.home}-cli/ctl/${sid}.jsonl`, line({ op: "hook", event: "statusline", payload: { rate_limits: { five_hour: { used_percentage: 42, resets_at: soon(2) }, seven_day: { used_percentage: 100, resets_at: soon(70) }, seven_day_opus: { used_percentage: 3, resets_at: soon(70) } } } }));
}

export const cases = [
  {
    name: "the page holds its form from the first frame, the figures come into it",
    fresh: true,
    async run(e, t) {
      const seen = await t.frames(
        `const u = document.querySelector("${U}"); if (!u?.checkVisibility()) return null; const y = (q) => { const n = u.querySelector(q); return n ? Math.round(n.getBoundingClientRect().top) : null; }; return { sum: y(".na-usage__sum"), chart: y(".na-usage__chart"), lists: y(".na-usage__lists") };`,
        () => e.click("Usage"),
        2500,
      );
      t.ok(seen.length > 5, "no page");
      for (const k of ["sum", "chart", "lists"]) t.equal([...new Set(seen.map((f) => f[k]))].length, 1, `places of ${k} (${[...new Set(seen.map((f) => f[k]))]})`);
      await read(e, t);
    },
  },
  {
    name: "what is left of the plan: one grid, a full one says so, no row is lost",
    async run(e, t) {
      await spend(e);
      await e.click("Usage");
      await t.until(async () => (await text(e)).includes("58% left"), "no limits", 8000);
      const bars = await e.js(`return [...document.querySelectorAll("${U} .na-usage__limit")].map((l) => ({ text: l.innerText, x: Math.round(l.getBoundingClientRect().left), out: !!l.querySelector("[data-out]") }))`);
      t.equal([bars.length, bars.filter((b) => b.out).map((b) => b.text.includes("Used up"))], [3, [true]], "bars, and the full one");
      const left = await e.js(`return Math.round(document.querySelector("${U} .na-usage__title").getBoundingClientRect().left)`);
      t.equal(bars[0].x, left, "left edge of the bars");
      t.ok(/Resets/.test(bars[0].text), "it does not say when it comes back");
    },
  },
  {
    name: "Today, 7 days, 30 days, Refresh: the old figures stand until the new ones are there, twice",
    async run(e, t) {
      await e.click("Usage");
      await read(e, t);
      for (const r of ["30 days", "Today", "7 days", "Today", "7 days"]) {
        const seen = await t.frames(`return document.querySelector("${U} .na-usage__cost").innerText.trim().length`, () => e.click(r), 500);
        t.ok(seen.every(Boolean), `${r}: the figure was empty in ${seen.filter((x) => !x).length} frames`);
        await read(e, t);
        t.equal(await e.js(`return !!document.querySelector("${U} .na-usage__chart")`), r !== "Today", `${r}: a chart`);
      }
      await e.click("Refresh");
      await sleep(100);
      await read(e, t);
    },
  },
  {
    name: "the lists show all and fold again; the token table shows its total at every width, long names give way",
    async run(e, t) {
      await spend(e);
      await e.click("Usage");
      await e.click("Refresh");
      await t.until(async () => /Show all \d+/.test(await text(e)), "no long list", 15000);
      const rows = () => e.js(`return document.querySelectorAll("${U} .na-usage__lists section:last-child .na-usage__row").length`);
      const all = Number(/Show all (\d+)/.exec(await text(e))[1]);
      t.equal(await rows(), 5, "rows before");
      for (let i = 0; i < 2; i++) {
        await press(e, `Show all ${all}`);
        await t.until(async () => (await rows()) === all, "not all rows");
        await press(e, "Show fewer");
        await t.until(async () => (await rows()) === 5, "it does not fold");
      }
      await press(e, "Token details");
      for (const [w, h] of [[1440, 900], [1000, 650], [760, 600]]) {
        await e.resize(w, h);
        await sleep(400);
        const r = await e.js(`const b = document.querySelector("${U} .na-usage__table table"); b.scrollIntoView({ block: "center" }); const u = document.querySelector("${U} .na-usage__lists").getBoundingClientRect(); const words = (n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect(); }; const row = [...b.querySelectorAll("tbody tr")].at(-1).querySelectorAll("td"); return { left: Math.round(words(row[0]).left - u.left), right: Math.round(words(row[row.length - 1]).right - u.right), title: [...b.querySelectorAll("td:first-child > *")].every((x) => x.title === x.textContent) };`);
        t.ok(Math.abs(r.left) <= 1 && Math.abs(r.right) <= 1, `${w}x${h}: name and total are not on the column's edges: ${JSON.stringify(r)}`);
        t.ok(r.title, "a name that is cut off cannot be read");
      }
      await e.resize(1440, 900);
      // Another page and back: the details stand open as they were left.
      await e.click("Agents");
      await e.click("Usage");
      await t.until(() => e.js(`return !!document.querySelector("${U} .na-usage__table table")`), "the details have folded behind one's back");
      t.ok(await e.js(`return [...document.querySelectorAll("${U} button")].some((b) => b.innerText.trim() === "Token details" && b.getAttribute("aria-expanded") === "true")`), "the button does not say that it is open");
      await press(e, "Token details");
      await t.until(() => e.js(`return !document.querySelector("${U} .na-usage__table table")`), "the table stays");
    },
  },
  {
    name: "nothing used yet: it says so, without a chart or lists of nothing",
    stage: "empty",
    async run(e, t) {
      await e.click("Usage");
      await t.until(async () => (await text(e)).includes("Nothing used in this range."), "it does not say so", 9000);
      t.ok(!(await e.js(`return !!document.querySelector("${U} .na-usage__lists, ${U} table")`)), "empty lists");
      t.ok((await text(e)).includes("No plan limit reported yet"), "no word about the plan");
    },
  },
];
