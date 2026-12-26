// Cmd+Q while agents work or wait (D-next): one question that names them, and nothing stops by a habit.
import { connect, sleep } from "../../lib.mjs";
import { open, press, shut } from "./settings.mjs";
import { rest } from "./shell.mjs";

const DIALOG = `document.querySelector(".fg-dialog--alert")`;
const said = (e) => e.js(`return ${DIALOG}?.innerText ?? ""`);
const buttons = (e) => e.js(`return [...${DIALOG}.querySelectorAll(".fg-dialog__actions button")].map((b) => b.innerText.trim())`);
const focus = (e) => e.js(`return document.activeElement?.innerText?.trim() ?? ""`);
const gone = (e, t) => t.until(() => e.js("return 1").then(() => false, () => true), "the app is still there");
/** The agents as the service has them: id, title, status. */
async function agents(e) {
  const c = await connect(e.home, { name: "eyes-check", subscribe: true });
  try {
    return Object.values(c.state().sessions).filter((s) => s.alive && s.profile_id !== "shell").map((s) => [s.id, s.title, s.status]).sort();
  } finally {
    c.close();
  }
}
async function ask(e, t) {
  const busy = (await agents(e)).filter(([, , s]) => s === "working" || s === "waiting");
  t.ok(busy.length > 1, "nobody works or waits on this stage");
  await e.key("cmd+q");
  await t.until(() => said(e), "no question came");
  await sleep(500);
  return busy;
}

export const cases = [
  {
    name: "Cmd+Q asks, names who would stop, and Escape, Cancel and patience change nothing",
    async run(e, t) {
      const before = (await agents(e)).map(([id]) => id);
      for (const back of [() => e.key("escape"), () => e.click("Cancel")]) {
        const busy = await ask(e, t);
        const text = await said(e);
        t.ok(text.includes(`Quit and stop ${busy.length} agents?`), `it says: ${text}`);
        for (const [, title] of busy) t.ok(text.includes(title), `"${title}" is not named: ${text}`);
        t.equal(await buttons(e), ["Keep them running", "Quit", "Cancel"], "the answers");
        t.equal(await focus(e), "Keep them running", "Return would do something else");
        // (The shell waits three seconds for a page that hangs; this one does not.)
        await sleep(3400);
        t.ok(await said(e), "the question went by itself");
        await back();
        await rest(e, t);
      }
      t.equal((await agents(e)).map(([id]) => id), before, "an agent is gone");
    },
  },
  {
    // Not a proof for the agents: a window of this harness never stops its service (lib.rs, `if !eyes`).
    // That "keep" leaves the service and "stop" ends it is seen with scripts/dev/test-app.sh.
    name: "Return closes the app",
    ends: true,
    async run(e, t) {
      const before = (await agents(e)).map(([id]) => id);
      await ask(e, t);
      await e.key("enter");
      await gone(e, t);
      t.equal((await agents(e)).map(([id]) => id), before, "an agent is gone");
    },
  },
  {
    name: "turned off in Settings, Cmd+Q quits at once",
    ends: true,
    async run(e, t) {
      await open(e, t, "system");
      await press(e, "Ask before quitting");
      await t.until(() => e.js(`return localStorage.getItem("na:quit-asks") === "0"`), "the switch does nothing");
      await shut(e, t);
      await e.key("cmd+q");
      await gone(e, t);
    },
  },
];
