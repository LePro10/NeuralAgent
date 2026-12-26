// Voice: the section, the recent dictations, and the call screen that "Hey Neural" opens.
// No microphone is opened, no model is loaded: the app's own voice functions are replaced (../inside.mjs).
import { readFileSync } from "node:fs";
import { DEV, sleep } from "../../lib.mjs";
import { inside, say } from "../inside.mjs";
import { answered, isOpen, open, press, question, rests, says, shut, yes } from "./settings.mjs";

/** Neural is shelved (lib/archive.ts): the wake word is not offered and starts nothing. Its own cases wait until it is back. */
const SHELVED = /^\s*neural: true/m.test(readFileSync(`${DEV}/../../packages/app/src/lib/archive.ts`, "utf8"));

const TEXTS = ["Short one.", `A long dictation. ${"It goes on and on about the login test. ".repeat(12)}`, "The third."];
const dictations = (e) =>
  inside(e, `window.__list = ${JSON.stringify(TEXTS.map((text, i) => ({ id: `d${i}`, at: 1_798_000_000_000 - i * 3_600_000, text })))}; platform.voice.history = async () => window.__list; platform.voice.deleteDictation = async (id) => { window.__list = window.__list.filter((d) => d.id !== id); }; platform.voice.clearHistory = async () => { window.__list = []; }`);
const wake = (e) => e.js(`return window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: "voice-wake", payload: null }).then(() => true)`);
const CALL = `[role="dialog"][aria-label="Call with Neural"]`;
const calls = (e) => e.js(`return !!document.querySelector('${CALL}')`);
const words = (e) => e.js(`return document.querySelector(".na-settings__main")?.innerText ?? ""`);

const always = [
  {
    name: "the section says what is there: no wake word without a model, levels fold out, a model is asked about",
    async run(e, t) {
      await inside(e, `answers.host_models = async () => [{ id: "parakeet", name: "Stand-in model", purpose: "Dictation", size: 487e6, installed: true }, { id: "wake", name: "Wake word spotter", purpose: "Listens", size: 5e6, installed: false }]; answers.host_model_delete = async () => null`);
      await open(e, t, "voice");
      await says(e, t, "Hold to dictate");
      t.ok(!(await words(e)).includes("Hey Neural"), "it offers a wake word that can only fail");
      t.ok(!(await words(e)).includes("Wake word spotter"), "it offers the model of a wake word that can only fail");
      await e.click("Lower other audio while I talk");
      await t.until(() => e.js(`return !!document.querySelector('[aria-label="Down to"]')?.checkVisibility() && !document.querySelector('[aria-label="Down to"]').closest("[inert]")`), "the level does not fold out");
      await sleep(400);
      await e.click("Lower other audio while I talk");
      await t.until(() => e.js(`return !!document.querySelector('[aria-label="Down to"]').closest("[inert]")`), "the level does not fold away");
      await says(e, t, "Stand-in model");
      await press(e, "Delete Stand-in model");
      await question(e, t, "Delete Stand-in model?");
      await e.key("escape");
      await answered(e, t);
      t.ok(await isOpen(e), "Settings closed with the question");
      await say(e, { orchestrator: { ready: true } });
      if (!SHELVED) {
        await says(e, t, "Listen for “Hey Neural”");
        await says(e, t, "Wake word spotter");
        // Off limits until its models are here: its name can be read all the same.
        const seen = await e.js(`const x = document.querySelector('[data-setting="wake"]'), c = (n) => getComputedStyle(x.querySelector(n)).color; return [x.classList.contains("is-disabled"), c(".fg-setting__label") === c(".fg-setting__description")]`);
        t.equal(seen, [true, true], "a switch that is off limits, its label as readable as the line under it");
      } else {
        await sleep(600);
        t.ok(!(await words(e)).includes("Hey Neural"), "a shelved wake word is offered");
      }
      await say(e, { orchestrator: { ready: false } });
      await shut(e, t);
    },
  },
  {
    name: "recent dictations: there at once, a long one opens, one goes, all go after a question",
    async run(e, t) {
      await dictations(e);
      await open(e, t, "voice");
      await sleep(300);
      const seen = await t.frames(`const s = [...document.querySelectorAll(".na-settings__sheet")].find((x) => x.querySelector("h2").textContent === "Recent dictations"); return s ? s.innerText.includes("Short one.") : null`, () => press(e, "Recent dictations"), 700);
      t.ok(seen.length > 3 && seen.every(Boolean), "the page comes without its dictations");
      await rests(e, t, "Recent dictations");
      const high = () => e.js(`return document.querySelectorAll(".na-set-note__text")[1].offsetHeight`);
      const before = await high();
      await press(e, "Show all");
      t.ok((await high()) > before, "the long one does not open");
      await press(e, "Show less");
      await press(e, "Delete dictation");
      await t.until(async () => !(await words(e)).includes("Short one."), "it is not deleted");
      await press(e, "Clear all");
      await question(e, t, "Clear all dictations?");
      await e.click("Cancel");
      await answered(e, t);
      await press(e, "Clear all");
      await question(e, t, "Clear all dictations?");
      await sleep(300);
      await yes(e);
      await answered(e, t);
      await says(e, t, "Nothing yet");
      await shut(e, t);
    },
  },
];

const withNeural = [
  {
    name: "Hey Neural without a model: no call, a word about it that leads to the switch",
    async run(e, t) {
      await wake(e);
      await t.until(() => e.js(`return document.querySelector(".fg-toast")?.innerText.includes("cannot take calls")`), "nothing is said");
      t.ok(!(await calls(e)), "a call opens that can only fail");
      await sleep(500);
      await e.click("Wake word");
      await t.until(() => e.js(`return document.querySelector(".na-settings__main h2")?.textContent === "Voice"`), "it does not lead to Voice");
      await shut(e, t);
    },
  },
  {
    name: "a call: over everything, with the keyboard; Escape and End hang up; a denied microphone says where to go",
    async run(e, t) {
      await inside(e, `client.callStart = () => {}; platform.voice.preroll = async () => null; MediaDevices.prototype.getUserMedia = () => new Promise(() => {})`);
      await say(e, { orchestrator: { ready: true } });
      for (const end of [() => e.key("escape"), () => e.click(`css=${CALL} button[aria-label="End"], ${CALL} [aria-label*="End"], ${CALL} [aria-label*="Hang"]`)]) {
        await open(e, t);
        await wake(e);
        await t.until(() => calls(e), "the call does not open");
        await t.until(async () => !(await isOpen(e)), "Settings lies over the call");
        const at = await e.js(`const c = document.querySelector('${CALL}'), r = c.getBoundingClientRect(); return { all: r.width === innerWidth && r.height === innerHeight, keys: c.contains(document.activeElement), behind: document.getElementById("root").inert, says: c.innerText.split("Connecting").length - 1 }`);
        t.ok(at.all && at.behind, "the window behind the call can still be used");
        t.ok(at.keys, "the keyboard is not in the call");
        t.equal(at.says, 1, "how often it says Connecting");
        await sleep(300);
        // It can open while somebody types: a space, Return or a shortcut meant for the page does nothing to it, or to the page.
        const panes = () => e.js(`return document.querySelectorAll(".na-tile").length + " " + [...document.querySelectorAll("textarea")].map((x) => x.value).join("|")`);
        const before = await panes();
        await e.type(" words and more ");
        for (const k of ["enter", "cmd+w", "cmd+d", "cmd+k"]) await e.key(k);
        await sleep(200);
        t.equal([await calls(e), await panes(), await e.js(`return !!document.querySelector(".fg-command, .fg-dialog")`)], [true, before, false], "the call, the page behind it, something over it");
        await end();
        await t.until(async () => !(await calls(e)), "the call does not end");
        t.ok(!(await e.js(`return document.getElementById("root").inert`)), "the window stays locked after the call");
      }
      await inside(e, `MediaDevices.prototype.getUserMedia = () => Promise.reject(Object.assign(new Error("no"), { name: "NotAllowedError" }))`);
      await wake(e);
      await t.until(() => e.js(`return document.querySelector(".fg-toast")?.innerText.includes("Settings → System")`), "it does not say where to allow the microphone");
      await sleep(400);
      t.equal(await e.js(`return [...document.querySelectorAll(".fg-toast :is(.fg-toast__title, .fg-toast__description)")].filter((x) => x.scrollHeight > x.clientHeight + 1).map((x) => x.innerText)`), [], "words cut off in the note");
      await t.until(async () => !(await calls(e)), "the call stays open");
      await say(e, { orchestrator: { ready: false } });
    },
  },
];

const whileShelved = [
  {
    name: "Hey Neural while Neural is shelved: no call and no word, also with everything ready",
    async run(e, t) {
      for (const ready of [false, true]) {
        await say(e, { orchestrator: { ready } });
        await wake(e);
        await sleep(900);
        t.ok(!(await calls(e)), "a call opens");
        t.ok(!(await e.js(`return !!document.querySelector(".fg-toast")`)), "it speaks about something that is not there");
      }
      await say(e, { orchestrator: { ready: false } });
    },
  },
];

export const cases = [...always, ...(SHELVED ? whileShelved : withNeural)];
