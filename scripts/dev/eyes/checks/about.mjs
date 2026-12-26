// About and updates: release notes, an update that comes, fails and goes on, the way back into the tour.
// No update is ever really installed: the app's own update functions are replaced for the test (../inside.mjs).
import { sleep } from "../../lib.mjs";
import { inside } from "../inside.mjs";
import { isOpen, open, press, says, shut } from "./settings.mjs";

const NOTES = `[{ version: "99.0.0", date: "2026-12-26", summary: "A stand-in version.", groups: [{ title: "New", items: ${JSON.stringify(Array.from({ length: 40 }, (_, i) => `Stand-in note ${i + 1}, long enough to fill a line of the dialog.`))} }] }, { version, date: "2026-12-20", summary: "This version.", groups: [{ title: "New", items: ["What came with this version."] }] }]`;
const notes = (e) => inside(e, `return platform.updates.versions().then(({ app: version }) => { platform.updates.changelog = async () => ${NOTES}; return true; })`);
const offer = (e, install) => inside(e, `platform.updates.check = async () => ({ version: "99.0.0", current: undefined, notes: null }); platform.updates.install = ${install}`);
const SHEET = `const d = document.querySelector(".na-notes-dialog"); return d ? { title: d.innerText.includes("What’s new") || d.innerText.includes("is ready"), words: d.querySelector(".na-notes")?.innerText.trim().length ?? 0, high: Math.round(d.offsetHeight) } : null;`;
const sheet = (e) => e.js(`return document.querySelector(".na-notes-dialog")?.innerText ?? null`);
const shows = (e, t, words) => t.until(async () => (await sheet(e))?.includes(words), `the release notes do not say "${words}"`);
const gone = (e, t) => t.until(async () => (await sheet(e)) === null, "the release notes stay");

export const cases = [
  {
    name: "what is new: missing notes can be asked for again; then they are there in the first frame, over Settings",
    fresh: true,
    async run(e, t) {
      await open(e, t, "about");
      await press(e, "What's new in");
      await shows(e, t, "could not be loaded");
      await notes(e);
      await e.click("Try again");
      await shows(e, t, "What came with this version.");
      await e.click("Done");
      await gone(e, t);
      for (const close of [() => e.key("escape"), () => e.click("Done")]) {
        const seen = await t.frames(SHEET, () => press(e, "What's new in"), 900);
        t.ok(seen.length > 5, "the release notes do not open");
        t.ok(seen.every((s) => s.title && s.words > 20 && s.high === seen[0].high), "they came without their notes, or grew");
        await close();
        await gone(e, t);
        t.ok(await isOpen(e), "Settings closed with them");
      }
      await shut(e, t);
    },
  },
  {
    name: "an update: offered in About and in its dialog; a failed install is said above the notes and can be tried again",
    fresh: true,
    async run(e, t) {
      await notes(e);
      await offer(e, `() => new Promise((_, no) => setTimeout(() => no(new Error("the stand-in download stopped")), 900))`);
      await open(e, t, "about");
      await press(e, "Check now");
      await t.until(async () => (await sheet(e)) || (await e.js(`return document.querySelector(".na-settings__main").innerText.includes("Version 99.0.0 is available")`)), "the update is not offered");
      if (!(await sheet(e))) await press(e, "What's new");
      await shows(e, t, "Version 99.0.0 is ready");
      await shows(e, t, "Stand-in note 1,");
      await e.click("Install now");
      await shows(e, t, "Downloading");
      await shows(e, t, "did not install");
      const place = await e.js(`const d = document.querySelector(".na-notes-dialog"), b = d.querySelector(".fg-banner").getBoundingClientRect(), n = d.querySelector(".na-notes").getBoundingClientRect(), a = d.querySelector(".fg-dialog__actions").getBoundingClientRect(); return { over: b.bottom <= n.top + 1, inside: a.bottom <= d.getBoundingClientRect().bottom && n.height > 60 }`);
      t.ok(place.over && place.inside, "the error lies on the notes or pushes the buttons out");
      t.ok((await sheet(e)).includes("Try again") && (await sheet(e)).includes("Later"), "no way on");
      await e.click("Later");
      await gone(e, t);
      await says(e, t, "It did not install");
      // With the dialog closed the failure is a toast, in words without the cause.
      await press(e, "Install");
      await t.until(() => e.js(`return document.querySelector(".fg-toast")?.innerText.includes("The update did not install")`), "nothing is said when it fails with the dialog closed");
      t.ok(!(await e.js(`return document.querySelector(".fg-toast").innerText.includes("stand-in")`)), "the toast speaks of the cause");
      await shut(e, t);
    },
  },
  {
    name: "a check that fails says so in plain words",
    fresh: true,
    async run(e, t) {
      await inside(e, `platform.updates.check = async () => { throw new Error("connection refused (os error 61)") }`);
      await open(e, t, "about");
      await press(e, "Check now");
      await says(e, t, "Could not check for updates");
      t.ok(!(await e.js(`return document.querySelector(".na-settings__main").innerText.includes("os error")`)), "it shows the raw cause");
      await shut(e, t);
    },
  },
  {
    name: "the tour again: Settings makes room, Escape ends it, and it comes a second time",
    async run(e, t) {
      // (a workspace is on the screen: the tour need not open one first)
      await e.click("wall");
      await sleep(600);
      for (let time = 0; time < 2; time++) {
        await open(e, t, "about");
        const seen = await t.frames(`return { at: performance.now(), idle: !document.querySelector(".na-settings, .fg-tour, .fg-tour__panel"), on: !!document.querySelector(".fg-tour, .fg-tour__panel") }`, () => press(e, "Take the tour again"), 2500);
        t.ok(seen.at(-1).on, "the tour does not start");
        const idle = seen.filter((f) => f.idle).map((f) => f.at);
        t.ok(!idle.length || idle.at(-1) - idle[0] < 500, `between Settings and the tour nothing happens for ${Math.round(idle.at(-1) - idle[0])} ms`);
        await sleep(400);
        await e.key("escape");
        await t.until(() => e.js(`return !document.querySelector(".fg-tour, .fg-tour__panel")`), "Escape does not end the tour");
      }
    },
  },
  {
    name: "an update that waits for the agents: one button in the sidebar, a question that says what stops, and a way to wait",
    fresh: true,
    async run(e, t) {
      const foot = () => e.js(`return [...document.querySelectorAll(".na-side__note")].find((n) => n.checkVisibility())?.parentElement.innerText ?? ""`);
      const dialog = () => e.js(`return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].find((d) => d.innerText.includes("Finish the update now?"))?.innerText ?? null`);
      // The switch itself is a stand-in: the service stays.
      await inside(e, `window.__switched = 0; platform.updates.service.now = () => void window.__switched++; platform.updates.service.connected("0.0.1")`);
      try {
        await t.until(async () => (await foot()).includes("Finish the update"), "the sidebar does not say it");
        await e.click("Finish the update");
        const said = await t.until(dialog, "it does not ask");
        t.ok(/in the middle of|Still running|can’t tell|new conversation/.test(said), `it does not say what stops: ${said}`);
        await sleep(400);
        t.equal(await e.js("return window.__switched"), 0, "switched before the answer");
        await e.click(said.includes("When done") ? "When done" : "When closed");
        await t.until(async () => (await foot()).includes("Updates when all is done"), "it does not wait");
        await t.until(async () => (await dialog()) === null, "the question stays");
        await e.click("Updates when all is done");
        await t.until(dialog, "it cannot be asked again");
        await sleep(400);
        await e.click("Switch now");
        t.equal(await e.js("return window.__switched"), 1, "how often it switched");
      } finally {
        await inside(e, `platform.updates.service.whenIdle(false); platform.updates.versions().then(({ app }) => platform.updates.service.connected(app))`);
      }
      await t.until(async () => !(await foot()), "the sidebar still says it");
    },
  },
];
