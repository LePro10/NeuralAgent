// The end of an agent's own folder (its git worktree): the row over the prompt bar, the question when it
// is closed, and what is left over in Settings → Workspaces. Real repositories, no model.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { connect, sleep } from "../../lib.mjs";
import { FRONT, go } from "./panes.mjs";
import { open, press, question, rests, says, shut, yes } from "./settings.mjs";
import { calm } from "./tabs.mjs";

const ROW = `${FRONT} .na-tree`;
const row = (e) => e.js(`return document.querySelector("${ROW}")?.innerText.replace(/\\s+/g, " ") ?? ""`);
const dialog = (e) => e.js(`return document.querySelector(".na-tree-ask")?.innerText ?? ""`);
const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=eyes", "-c", "user.email=eyes@localhost", "-c", "commit.gpgsign=false", ...a], { cwd, encoding: "utf8" }).trim();
/** A button of the row or the question by its words. */
const tap = async (e, box, words) => {
  await e.js(`document.querySelector("[data-check]")?.removeAttribute("data-check"); [...document.querySelectorAll('${box} button')].find((b) => b.innerText.trim() === ${JSON.stringify(words)})?.setAttribute("data-check", ""); return true`);
  await e.click("css=[data-check]");
};

/** The agent as the service has it now (a connection keeps the state it began with). */
async function now(e, sid) {
  const c = await connect(e.home, { name: "eyes-check", subscribe: true });
  c.close();
  return c.state().sessions[sid];
}

/** An agent of its own in "wall", in a tab of its own, with work in its folder. */
async function agent(e, t, title, files, more = async () => {}) {
  const c = await connect(e.home, { name: "eyes-check", subscribe: true });
  const { W } = JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));
  const repo = `${e.home}-cli/ws/wall`;
  const was = c.state().layouts[W.wall];
  await go(e, t, "wall");
  await c.req("layout_set", { workspace_id: W.wall, layout: { tabs: [...was.tabs, { id: "trees", title: "Own folder", root: { type: "pane", id: "trees-p", content: { kind: "empty" } }, focused: "trees-p" }], active_tab: "trees" } });
  const s = await c.req("session_start", { workspace_id: W.wall, profile_id: "ask", pane_id: "trees-p", cols: 100, rows: 32, worktree: true });
  await c.req("session_rename", { id: s.id, title });
  for (const [name, text] of Object.entries(files)) writeFileSync(`${s.worktree.path}/${name}`, text);
  // Its turn: the row comes when that is over.
  const { ctl, waitLog } = await import("../../ask/kit.mjs");
  await waitLog(s.id, 0, (l) => l.up, 10000);
  ctl(s.id, { op: "busy" });
  await t.until(async () => (await now(e, s.id))?.status === "working", "it does not work", 8000);
  await t.until(async () => (await row(e)) === "", "the row stands there while it works");
  ctl(s.id, { op: "reset" });
  await more({ c, s, repo });
  const end = async () => {
    await c.req("worktree_discard", { session_id: s.id }).catch(() => {});
    for (const l of await c.req("worktrees_left")) await c.req("worktree_left_discard", { path: l.path }).catch(() => {});
    await c.req("layout_set", { workspace_id: W.wall, layout: was });
    c.close();
  };
  return { c, s, repo, end, tree: s.worktree.path };
}

export const cases = [
  {
    name: "a finished agent: one row says what is in its folder; Keep puts it away, Merge brings the work home and closes it",
    async run(e, t) {
      const a = await agent(e, t, "Write the price page", { "prices.md": "# Prices\n\nFree.\n", "größe ä.md": "x\n" });
      try {
        await t.until(async () => (await row(e)).includes("2 files"), async () => `no row, but: ${await row(e)}`, 9000);
        t.ok(/2 files \+4 not committed/.test(await row(e)), `it says: ${await row(e)}`);
        await sleep(700);
        await tap(e, ROW, "Keep");
        await t.until(async () => (await row(e)) === "", "Keep does not put it away");
        t.ok(existsSync(`${a.tree}/prices.md`), "Keep did something");
        // More work is a new question.
        writeFileSync(`${a.tree}/more.md`, "y\n");
        await t.until(async () => (await row(e)).includes("3 files"), "new work brings no row", 18000);
        await sleep(700);
        await tap(e, ROW, `Merge into ${git(a.repo, "branch", "--show-current")}`);
        await t.until(() => existsSync(`${a.repo}/more.md`) && !existsSync(a.tree), "it is not merged", 12000);
        t.ok(existsSync(`${a.repo}/größe ä.md`), "a name with an umlaut got lost");
        await t.until(async () => !(await now(e, a.s.id)), "the agent stays");
        await calm(e, t, "the merge");
      } finally {
        await a.end();
      }
    },
  },
  {
    name: "a conflict is said in words and changes nothing; the agent can be asked to solve it",
    async run(e, t) {
      const a = await agent(e, t, "Rename the cart", { "src/cart.ts": "agent\n" }, async ({ repo }) => {
        writeFileSync(`${repo}/src/cart.ts`, "mine\n");
        git(repo, "commit", "-qm", "mine", "src/cart.ts");
      });
      try {
        await t.until(async () => (await row(e)).includes("1 file"), "no row", 9000);
        await sleep(700);
        await e.click(`css=${ROW} .na-tree__answers button:last-child`);
        await t.until(async () => (await dialog(e)).includes("changed the same lines in src/cart.ts"), async () => `it says: ${await dialog(e)}`, 9000);
        t.equal([readFileSync(`${a.repo}/src/cart.ts`, "utf8"), git(a.repo, "diff", "--name-only", "--diff-filter=U")], ["mine\n", ""], "the project's folder");
        await sleep(400);
        await tap(e, ".na-tree-ask", "Ask the agent");
        const { logs } = await import("../../ask/kit.mjs");
        await t.until(() => logs(a.s.id).some((l) => l.submit?.includes("solve the conflicts")), "the agent hears nothing", 8000);
      } finally {
        await a.end();
      }
    },
  },
  {
    name: "closing it asks what becomes of the folder; kept, it is in Settings, where Discard says what is lost",
    async run(e, t) {
      const a = await agent(e, t, "Try a dark hero", { "hero.md": "dark\n" });
      try {
        await t.until(async () => (await row(e)).includes("1 file"), "no row", 9000);
        await e.key("cmd+w");
        await t.until(async () => (await dialog(e)).includes("Close “Try a dark hero”?"), "closing does not ask");
        await sleep(400);
        await e.key("escape");
        await t.until(async () => (await dialog(e)) === "", "Escape does not take it away");
        t.ok(await now(e, a.s.id), "Escape closed the agent");
        await e.key("cmd+w");
        await t.until(async () => (await dialog(e)).includes("Keep the folder"), "no second time");
        await sleep(400);
        await tap(e, ".na-tree-ask", "Keep the folder");
        await t.until(async () => !(await now(e, a.s.id)), "it is not closed", 6000);
        t.ok(existsSync(`${a.tree}/hero.md`), "the work is gone");
        // One without anything in it goes by itself, one that became empty with one press.
        await open(e, t, "workspaces");
        await says(e, t, "Try a dark hero");
        await says(e, t, "Only here: 1 changed file");
        t.ok(!(await e.js(`return document.querySelector(".na-settings__main").innerText`)).includes("empty\n"), "it is offered as an empty one");
        await press(e, "Try a dark hero");
        await rests(e, t, "Try a dark hero");
        await press(e, "Discard");
        await question(e, t, "1 changed file is nowhere else and cannot be brought back.");
        t.ok(existsSync(`${a.tree}/hero.md`), "deleted before the yes");
        await sleep(400);
        await yes(e);
        await t.until(() => !existsSync(a.tree), "it is not discarded", 8000);
        await rests(e, t, "Workspaces");
        await t.until(async () => !(await e.js(`return document.querySelector(".na-settings__main").innerText`)).includes("Try a dark hero"), "the row stays");
      } finally {
        await shut(e, t);
        await a.end();
      }
    },
  },
];
