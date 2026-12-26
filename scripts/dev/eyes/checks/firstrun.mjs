// The first minutes: the tour over a filled window, the welcome screen without a project, and a service that does not answer.
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { connect, sleep } from "../../lib.mjs";
import { FLOAT, comesAsOne, rest } from "./shell.mjs";

const card = (e) => e.js(`const c = [...document.querySelectorAll(".na-tour [role=dialog], .na-tour .fg-tour__card")].find((x) => x.checkVisibility()); if (!c) return null; const r = c.getBoundingClientRect(); return { text: c.innerText, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };`);
const step = async (e, t, words) => {
  const c = await t.until(async () => ((await card(e))?.text.includes(words) ? card(e) : null), `the tour does not say "${words}"`, 9000);
  t.ok(c.inside, `"${words}" stands partly outside the window`);
  await sleep(500);
};
const STEPS = ["Your projects", "Agents side by side", "Chat or terminal", "Orange means it’s your turn", "Find anything", "On your phone too"];
const over = (e, t) => t.until(() => e.js(`return !document.querySelector(".na-tour")`), "the tour stays");
const again = (e) => e.js(`window.dispatchEvent(new CustomEvent("na:tour")); return true;`);

export const cases = [
  {
    name: "the welcome tour comes by itself over a workspace, runs to its end and back a step, and does not come twice",
    fresh: "first run",
    async run(e, t) {
      await e.click("wall");
      await step(e, t, STEPS[0]);
      await e.click("Next");
      await step(e, t, STEPS[1]);
      await e.click("Back");
      await step(e, t, STEPS[0]);
      for (const words of STEPS.slice(1)) {
        await e.click("Next");
        await step(e, t, words);
      }
      await e.click("Done");
      await over(e, t);
      await e.reload();
      await sleep(3500);
      t.ok(!(await card(e)), "it comes again after a reload");
    },
  },
  {
    name: "the tour ends with Skip, Escape and a click beside it, and the window works at once",
    async run(e, t) {
      await e.click("wall");
      await sleep(400);
      for (const end of [() => e.click("Skip"), () => e.key("escape"), () => e.click("xy=1000,860")]) {
        await again(e);
        await step(e, t, STEPS[0]);
        await end();
        await over(e, t);
        await e.click("Usage");
        await t.until(() => e.js(`return [...document.querySelectorAll(".na-sheet")].some((x) => x.checkVisibility() && x.innerText.includes("Left on your plan"))`), "a click after the tour does nothing");
        await e.click("wall");
        await sleep(300);
      }
    },
  },
  {
    name: "without a project: the welcome screen, and its button opens the folder dialog",
    stage: "empty",
    async run(e, t) {
      const said = await e.js(`return document.querySelector(".na-welcome")?.innerText ?? ""`);
      t.ok(said.includes("Choose a folder…"), "the welcome screen is not there");
      for (const close of [() => e.key("escape"), () => e.click("css=.fg-dialog [aria-label=Close]")]) {
        const seen = await t.frames(FLOAT(".fg-dialog"), () => e.click("css=.na-welcome button"), 800);
        comesAsOne(t, seen, "the folder dialog", { from: 0.2 });
        await close();
        await rest(e, t);
        t.ok(await e.js(`return Number(getComputedStyle(document.querySelector(".na-welcome button")).opacity) === 1`), "the button that the dialog lay on is not back");
      }
      t.ok(!(await card(e)), "the tour comes before there is a project");
    },
  },
  {
    name: "the first project: the folder dialog goes where it is, not to a button that is gone",
    stage: "empty",
    async run(e, t) {
      const name = `first-${Date.now() % 100000}`;
      await e.click("css=.na-welcome button");
      await e.click("New folder");
      await t.until(() => e.js(`return document.activeElement.matches("input")`), "the field has no keyboard");
      await e.type(name);
      await e.key("enter");
      await t.until(() => e.js(`return document.querySelector(".na-add__do").innerText.includes(${JSON.stringify(name)})`), "the new folder is not the one to add");
      await sleep(400);
      const seen = await t.frames(FLOAT(".fg-dialog"), () => e.click("css=.na-add__do"), 1200);
      const small = seen.filter((f) => f.show > 0.05 && f.w < seen[0].w * 0.8);
      t.equal(small.length, 0, "frames in which it is a miniature");
      await t.until(() => e.js(`return !!document.querySelector(".na-launch")?.checkVisibility()`), "the project does not open");
      t.equal(await e.js(`return document.querySelectorAll(".fg-dialog").length`), 0, "dialogs that are left");
      const c = await connect(e.home, { name: "eyes-check", subscribe: true });
      try {
        await c.req("workspace_remove", { id: c.state().workspaces[0].id });
      } finally {
        c.close();
      }
      await t.until(() => e.js(`return !!document.querySelector(".na-welcome")`), "the welcome screen is not back");
      rmSync(join(`${e.home}-cli`, "user", name), { recursive: true, force: true });
    },
  },
  {
    name: "a service that does not answer: said after a while, the window opens anyway and fills when it is back",
    stage: "empty",
    async run(e, t) {
      const { daemon } = JSON.parse(readFileSync(`${e.home}/eyes-env.json`, "utf8"));
      process.kill(daemon, "SIGSTOP");
      try {
        await e.cmd({ cmd: "reload" });
        const says = (words) => e.js(`return document.body?.innerText.includes(${JSON.stringify(words)})`).catch(() => false);
        await t.until(() => says("not answering yet"), "nothing is said", 15000);
        await e.click("Try again");
        await sleep(300);
        await e.click("Continue anyway");
        await t.until(() => e.js(`return !document.getElementById("na-launch") && !!document.querySelector(".na-desk")`), "the window does not open", 5000);
      } finally {
        process.kill(daemon, "SIGCONT");
      }
      await t.until(() => e.js(`return document.body.innerText.includes("Choose a folder…")`), "the window stays empty after the service is back", 20000);
      await t.until(() => e.js(`return !document.body.innerText.includes("Can't reach")`), "it still says that nothing answers");
    },
  },
];
