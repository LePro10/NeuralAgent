// The changes drawer: from the bar and from a file, its diffs, refresh, and an agent's own worktree.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect, sleep } from "../../lib.mjs";
import { choose } from "./files.mjs";
import { FRONT, go, rest, tiles } from "./panes.mjs";
import { calm } from "./tabs.mjs";

const D = ".na-changes-sheet";
const ws = (e, p) => `${e.home}-cli/ws/landing-site/${p}`;
const shown = (e) => e.js(`return [...document.querySelectorAll("${D} .na-changes")].some((x) => x.checkVisibility())`);
const text = (e) => e.js(`return document.querySelector("${D}")?.innerText ?? ""`);
const gone = (e, t) => t.until(async () => !(await e.js(`return !!document.querySelector("${D}")`)), "the drawer stays");
const inPane = (e) => e.js(`return !!document.activeElement.closest("${FRONT} [data-pane-id]")`);
const open = async (e, t) => {
  await e.click("css=.na-wsbar__group [aria-label*='Show changes']");
  await t.until(() => shown(e), "no drawer");
  await t.until(async () => (await text(e)).includes("auth.ts"), "no files in it");
};

export const cases = [
  {
    name: "from the bar: whole in every frame, a diff opens without a wrong word, closes by Escape, cross and a click beside",
    async run(e, t) {
      await go(e, t, "landing-site");
      await e.click(`css=${FRONT} .fg-composer__input`);
      for (const way of ["escape", "cross", "beside"]) {
        await open(e, t);
        await sleep(400);
        const seen = await t.frames(`return document.querySelector("${D}")?.innerText ?? ""`, () => e.click("auth.ts"), 900);
        t.ok(seen.at(-1).includes("if (!token) return false;"), "no diff");
        t.ok(!seen.some((x) => x.includes("No diff to show")), "it said that there is no diff");
        await e.click("auth.ts");
        await t.until(async () => !(await text(e)).includes("if (!token)"), "the diff does not close");
        if (way === "escape") await e.key("escape");
        else if (way === "cross") await e.click(`css=${D} [aria-label="Close"]`);
        else await e.click("xy=420,700");
        await gone(e, t);
        await calm(e, t, "the drawer");
        await t.until(() => inPane(e), `${way}: the keyboard is not in the pane but ${await e.js("return document.activeElement.outerHTML.slice(0, 120)")}`, 1000);
      }
    },
  },
  {
    name: "Refresh: the open diff stands until the new one is there, and shows what changed",
    async run(e, t) {
      const file = ws(e, "src/auth.ts");
      const was = readFileSync(file, "utf8");
      await go(e, t, "landing-site");
      await open(e, t);
      await e.click("auth.ts");
      await t.until(async () => (await text(e)).includes("if (!token)"), "no diff");
      try {
        writeFileSync(file, `${was}export const fresh = true;\n`);
        const seen = await t.frames(`const x = document.querySelector("${D}").innerText; return { old: x.includes("if (!token)"), now: x.includes("export const fresh") };`, () => e.click("Refresh"), 1200);
        t.ok(seen.every((f) => f.old), `the diff was gone in ${seen.filter((f) => !f.old).length} of ${seen.length} frames`);
        t.ok(seen.at(-1).now, "it does not show the new line");
      } finally {
        writeFileSync(file, was);
      }
      await e.key("escape");
      await gone(e, t);
    },
  },
  {
    name: "it follows the agents by itself, counts files as people do, and its panel has the window's corners",
    async run(e, t) {
      const made = [10, 9, 1].map((n) => ws(e, `part-${n}.txt`));
      await go(e, t, "landing-site");
      await open(e, t);
      try {
        for (const f of made) writeFileSync(f, "x\n");
        await t.until(async () => (await text(e)).includes("part-10"), "a new file does not come by itself", 9000);
        t.equal((await text(e)).match(/part-\d+/g).filter((x, i, l) => x !== l[i - 1]), ["part-1", "part-9", "part-10"], "the order");
        const r = await e.js(`const p = document.querySelector("${D}").closest(".fg-drawer").querySelector(".fg-drawer__panel"); if (!p) return null; const b = p.getBoundingClientRect(), c = getComputedStyle(p); return { gaps: [b.top, innerWidth - b.right, innerHeight - b.bottom].map(Math.round), radii: [...new Set([c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomLeftRadius, c.borderBottomRightRadius])] };`);
        t.ok(r, "no panel with corners");
        t.ok(new Set(r.gaps).size === 1 && r.radii.length === 1 && Number(r.radii[0].match(/\d+/)?.[0]) > 8, `gaps and corners are not alike: ${JSON.stringify(r)}`);
      } finally {
        for (const f of made) rmSync(f, { force: true });
      }
      await t.until(async () => !(await text(e)).includes("part-"), "files that are gone stay in the list", 9000);
      await e.key("escape");
      await gone(e, t);
    },
  },
  {
    name: "from a file: the drawer opens at its diff, and Escape gives the keyboard back to the file",
    async run(e, t) {
      await go(e, t, "landing-site");
      const before = (await tiles(e)).length;
      await e.click("Files");
      // (The list remembered from before stands there first; it may still have the files tests' own folder in it.)
      await t.until(() => e.js(`return [...document.querySelectorAll('${FRONT} .na-files [data-row]')].map((x) => x.dataset.row).join() === "src,README.md"`), "no folder");
      await rest(e, t);
      await e.click(`css=${FRONT} .na-files [data-row="src"] button`);
      await e.click(`css=${FRONT} .na-files [data-row="auth.ts"] button`);
      for (let i = 0; i < 2; i++) {
        await e.click("css=.na-file__changes");
        await t.until(async () => (await shown(e)) && (await text(e)).includes("if (!token)"), "the file's diff is not open");
        await sleep(350);
        await e.key("escape");
        await gone(e, t);
        t.ok(await e.js(`return !!document.activeElement.closest("${FRONT} .na-files")`), "the keyboard is not in the file's pane");
      }
      await e.key("cmd+w");
      await t.until(async () => (await tiles(e)).length === before, "the pane does not close");
    },
  },
  {
    name: "an agent's own worktree: Discard asks, Cancel and Escape keep it, a yes deletes it and closes the agent",
    async run(e, t) {
      const c = await connect(e.home, { name: "eyes-check", subscribe: true });
      const { W } = JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));
      const { layouts } = c.state();
      const was = layouts[W["landing-site"]];
      let id;
      try {
        await go(e, t, "landing-site");
        const made = await c.req("session_start", { workspace_id: W["landing-site"], profile_id: "ask", cols: 100, rows: 32, worktree: true });
        id = made.id;
        await c.req("session_rename", { id, title: "Try another way" });
        const tree = made.worktree;
        t.ok(tree, "it has no worktree");
        writeFileSync(`${tree.path}/idea.md`, "# An idea\n");
        await t.until(() => e.js(`return document.querySelector("${FRONT}").innerText.includes("Try another way")`), "its pane does not come", 8000);
        await sleep(500);
        const more = `css=[data-pane-id="${await e.js(`return [...document.querySelectorAll("${FRONT} [data-pane-id]")].find((p) => p.innerText.includes("Try another way")).dataset.paneId`)}"] [aria-label="More"]`;
        await e.click(more);
        await choose(e, t, "Review changes");
        await t.until(async () => (await text(e)).includes("idea.md"), "its changes do not show", 8000);
        await sleep(400);
        for (const way of ["Cancel", "escape", "Discard"]) {
          await e.click(`css=${D} .na-changes__actions button`);
          const asks = () => e.js(`return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((d) => d.innerText.includes("Discard the work of") && d.innerText.includes("1 changed file is nowhere else"))`);
          await t.until(asks, "it does not ask");
          await sleep(350);
          if (way === "escape") await e.key("escape");
          else await e.click(`css=.fg-dialog__action${way === "Discard" ? "" : ":not("}.fg-dialog__action--destructive${way === "Discard" ? "" : ")"}`);
          await t.until(async () => !(await asks()), "the question stays");
          if (way !== "Discard") t.ok((await shown(e)) && existsSync(`${tree.path}/idea.md`), `${way} did not keep everything`);
        }
        await t.until(() => !existsSync(`${tree.path}/idea.md`), "it is not discarded", 9000);
        await gone(e, t);
        await calm(e, t, "Discard");
      } finally {
        if (id) await c.req("session_close", { id }).catch(() => {});
        await c.req("layout_set", { workspace_id: W["landing-site"], layout: was });
        c.close();
      }
    },
  },
];
