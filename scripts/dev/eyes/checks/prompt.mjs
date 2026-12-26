// The prompt bar: typing, drafts, attachments, dictation, the queue.
import { mkdirSync, rmSync } from "node:fs";
import { chat, clear, focused, gone, inBackground, inBar, paste, picture, sleep, stageOf, standIn, typesOn, words } from "../bar.mjs";

const chips = (e) => inBar(e, `return bar.querySelectorAll(".fg-composer__attachment:not(.is-leaving)").length`);
const emptyStrip = async (e, t) => {
  await inBar(e, `bar.querySelectorAll(".fg-composer__unattach").forEach((x) => x.click()); return true`);
  await t.until(async () => (await chips(e)) === 0, "the chips did not go");
};
/** The microphone is a quiet tone that starts after `ms`. */
const tone = (e, ms) =>
  e.js(`window.__heard ??= []; window.__late = ${ms}; MediaDevices.prototype.getUserMedia = () => new Promise((r) => setTimeout(() => { const c = new AudioContext(), o = c.createOscillator(), d = c.createMediaStreamDestination(); o.connect(d); o.start(); window.__heard.push(d.stream); r(d.stream); }, window.__late)); return true;`);
const says = (e) => inBar(e, `return bar.querySelector(".cc-hears")?.textContent ?? null`);
const live = (e) => e.js(`return window.__heard.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length`);
const PARAKEET = "models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8";

export const cases = [
  {
    name: "nothing in the bar moves while typing",
    async run(e, t) {
      await chat(e, t);
      await sleep(400);
      const look = `const bar = document.querySelector(".cc-composer"); const at = (s) => { const r = bar.querySelector(s)?.getBoundingClientRect(); return r ? [Math.round(r.left + r.right), s.endsWith("field") ? Math.round(2 * r.bottom) : Math.round(r.top + r.bottom)] : null; }; return JSON.stringify([".fg-composer__plus", ".fg-cc-composer__controls", ".cc-mic", ".fg-composer__send", ".fg-composer__field"].map(at));`;
      const seen = await t.frames(look, async () => {
        for (const c of "a quick word") await e.type(c);
        for (let i = 0; i < 3; i++) (await e.key("shift+enter"), await e.type("line"));
      });
      t.equal([...new Set(seen)].length, 1, `the controls stood in more than one place (${[...new Set(seen)].slice(0, 3)})`);
      t.equal((await words(e)).split("\n").length, 4, "the lines");
      await clear(e, t);
    },
  },
  {
    name: "the bar stays the same paper while it grows",
    async run(e, t) {
      await chat(e, t);
      await sleep(500);
      const seen = await t.frames(`const p = document.querySelector(".cc-composer .fg-resize__piece.is-light"); if (!p) return null; const c = getComputedStyle(p); return [c.borderImageSource.slice(0, 20), c.backdropFilter, getComputedStyle(p, "::before").display].join();`, () => e.key("shift+enter"), 700);
      t.ok(seen.length > 2, "the field did not grow in one movement");
      t.equal([...new Set(seen)], ["none,none,none"], "glass shows on the paper");
      await clear(e, t);
    },
  },
  {
    name: "a press on the bar's controls keeps the cursor in the words",
    async run(e, t) {
      await chat(e, t);
      await e.type("one");
      await e.click("Attach files");
      await sleep(500);
      await e.key("escape");
      await gone(e, t, "the + tray");
      await typesOn(e, t, "Escape on the + tray");
      await e.click("Permission mode: Manual");
      await t.until(() => e.js(`return document.activeElement?.closest(".fg-popover-content, .fg-menu, [role=listbox]") !== null`), "the mode list did not open");
      await e.key("escape");
      await gone(e, t, "the mode list");
      await typesOn(e, t, "the mode list");
      await e.click("Dictate");
      await typesOn(e, t, "the microphone");
      await clear(e, t);
      const send = await inBar(e, `const r = bar.querySelector(".fg-composer__send").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]`);
      await e.click(`xy=${send}`);
      await typesOn(e, t, "a click on the faint Send");
      await e.js(`[...document.querySelectorAll('[data-sonner-toast] button, [class*="toast"] button')].forEach((b) => /dismiss|close/i.test(b.ariaLabel ?? "") && b.click()); return true`);
    },
  },
  {
    name: "a kept draft goes on behind its last word",
    async run(e, t) {
      await chat(e, t);
      const long = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n");
      await inBar(e, `Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(field, ${JSON.stringify(long)}); field.dispatchEvent(new Event("input", { bubbles: true })); return true`);
      await e.reload();
      await t.until(async () => (await inBar(e, "return field?.value")) === long, "the draft was not there after a reload");
      await sleep(300);
      const [at, top] = await inBar(e, "field.focus(); return [field.selectionStart, field.scrollHeight - field.clientHeight - field.scrollTop]");
      t.equal(at, long.length, "the cursor");
      t.ok(top < 4, `the last line is ${top} px out of sight`);
      await clear(e, t);
    },
  },
  {
    name: "pictures alone can be sent, and open large",
    async run(e, t) {
      await chat(e, t);
      await picture(e);
      await t.until(async () => (await chips(e)) === 1, "no chip");
      await t.until(() => inBar(e, `return !bar.querySelector(".fg-composer__send").disabled && bar.querySelector(".fg-composer__send").classList.contains("is-visible")`), "Send stays grey with a picture");
      await sleep(500);
      for (const close of ["escape", "Close"]) {
        await e.click("Open shot.png");
        await t.until(() => e.js(`const i = document.querySelector(".cc-preview"); return !!i && i.naturalWidth === 320`), "the picture did not open");
        await sleep(600);
        await (close === "escape" ? e.key(close) : e.click(close));
        t.ok(await e.js(`const d = [...document.querySelectorAll('[role="dialog"]')].find((x) => x.checkVisibility({ visibilityProperty: true })); return !d || !!d.querySelector("img")`), "the picture left before its window");
        await gone(e, t, "the preview");
        await typesOn(e, t, `the preview closed with ${close}`);
      }
      await emptyStrip(e, t);
    },
  },
  {
    name: "a long paste folds into a chip and out again, with its end in view",
    async run(e, t) {
      await chat(e, t);
      await e.type("look:");
      await paste(e, Array.from({ length: 60 }, (_, i) => `log ${i + 1}`).join("\n"));
      await t.until(async () => (await chips(e)) === 1, "the paste did not become a chip");
      t.equal(await words(e), "look:", "the words");
      await sleep(500);
      await e.click("Open Pasted text, 60 lines");
      await t.until(async () => (await words(e)).endsWith("log 60"), "the text did not come back");
      await sleep(300);
      const [at, left, all] = await inBar(e, "return [field.selectionStart, field.scrollHeight - field.clientHeight - field.scrollTop, field.value.length]");
      t.equal(at, all, "the cursor");
      t.ok(left < 4, `the end is ${left} px out of sight`);
      await clear(e, t);
    },
  },
  {
    name: "many files are one strip, and what is behind an edge fades",
    async run(e, t) {
      await chat(e, t);
      for (let i = 0; i < 20; i++) await picture(e, `shot-${i}.png`);
      await t.until(async () => (await chips(e)) === 20, "20 chips");
      await sleep(500);
      const strip = (code) => inBar(e, `const s = bar.querySelector(".fg-composer__attachments"); ${code}`);
      t.equal(await strip("return s.dataset.more"), "start", "the newest is in view, older ones fade out");
      await strip("s.scrollLeft = 60; return true");
      await t.until(async () => (await strip("return s.dataset.more")) === "start end", "both edges fade in the middle");
      t.ok((await strip("return s.offsetHeight")) < 90, "one line");
      await emptyStrip(e, t);
    },
  },
  {
    name: "a file that failed says so where Enter would send",
    async run(e, t) {
      await chat(e, t);
      await e.js(`const f = new File(["x"], "report.pdf"); const no = () => { throw new Error("cannot be read"); }; for (const k of ["arrayBuffer", "slice", "stream", "text"]) f[k] = no; window.dispatchEvent(new CustomEvent("na-paste-image", { detail: f })); return true`);
      await t.until(() => inBar(e, `return !!bar.querySelector('.fg-composer__attachment[data-status="error"]')`), "the upload did not fail");
      t.ok(!/press Enter/.test(await inBar(e, "return field.placeholder")), "the field offers Enter although a file failed");
      await sleep(500);
      await e.click("Retry upload of report.pdf");
      await typesOn(e, t, "Retry");
      await clear(e, t);
      await emptyStrip(e, t);
    },
  },
  {
    name: "a shell command and a memory note say themselves in the same place",
    async run(e, t) {
      const line = () => inBar(e, `const p = bar.querySelector(".fg-cc-composer__bash"); if (!p) return null; const r = p.getBoundingClientRect(); return { text: p.innerText, at: [Math.round(r.left), Math.round(r.top), Math.round(r.height)] }`);
      await chat(e, t);
      const rest = await inBar(e, "return bar.querySelector('.fg-composer__field').getBoundingClientRect().top");
      await e.type("!");
      await sleep(600);
      const bash = await line();
      await clear(e, t);
      for (const c of "# ") await e.type(c);
      await sleep(600);
      const note = await line();
      t.ok(bash?.text.startsWith("Bash mode") && note?.text.startsWith("Memory note"), `the lines say ${bash?.text} and ${note?.text}`);
      t.equal(note.at, bash.at, "the two lines stand in different places");
      await clear(e, t);
      // Work that starts in the background says so above the line, and nothing moves for it.
      for (const c of "# ") await e.type(c);
      await t.until(line, "no memory note");
      inBackground(e, `note${Date.now()}`, "Watch the notes");
      await t.until(() => inBar(e, `return /working/.test(bar.querySelector(".fg-cc-activity")?.innerText ?? "")`), "nothing says that something works", 8000);
      await sleep(500);
      t.equal((await line()).at, bash.at, "the pill of what works moved the line");
      await clear(e, t);
      await t.until(async () => (await line()) === null, "the line stays");
      t.equal(await inBar(e, "return bar.querySelector('.fg-composer__field').getBoundingClientRect().top"), rest, "the field moved");
    },
  },
  {
    name: "the microphone says at once that it starts, and lets go of everything",
    async run(e, t) {
      mkdirSync(`${e.home}/${PARAKEET}`, { recursive: true });
      try {
        await chat(e, t);
        await tone(e, 500);
        const seen = await t.frames(`return document.querySelector(".cc-hears")?.textContent ?? "";`, () => e.click("Dictate"), 1400);
        const first = seen.findIndex(Boolean);
        t.equal([...new Set(seen.slice(first))], ["Starting", "Listening"], "what the bar says");
        t.equal(await live(e), 1, "microphones open");
        await e.key("escape");
        await t.until(async () => (await live(e)) === 0 && (await says(e)) !== "Listening", "Escape did not close the microphone");
        await t.until(async () => (await says(e)) === null, "the bar still hears");
        // Taken back while it starts, and at once started again.
        await e.click("Dictate");
        await sleep(60);
        await e.click("Stop dictating");
        await t.until(async () => (await says(e)) === null, "a start was not taken back", 400);
        await e.click("Dictate");
        await t.until(async () => (await says(e)) === "Listening", "the second start");
        await sleep(600);
        t.equal(await live(e), 1, "microphones open after a start taken back");
        await e.click("Stop dictating");
        await t.until(async () => (await live(e)) === 0, "a microphone stayed open");
        t.ok(await focused(e), "the cursor left the field");
      } finally {
        rmSync(`${e.home}/${PARAKEET}`, { recursive: true, force: true });
      }
    },
  },
  {
    name: "without the speech model nothing is recorded, and the way there is offered",
    fresh: true,
    async run(e, t) {
      await chat(e, t);
      await tone(e, 0);
      await e.click("Dictate");
      await e.point("Voice settings");
      await sleep(700);
      await e.click("Voice settings");
      await t.until(() => e.js(`return [...document.querySelectorAll('[role="dialog"]')].some((d) => /Parakeet/.test(d.innerText))`), "the models are not shown");
      t.equal(await live(e), 0, "the microphone was opened for nothing");
      await e.key("escape");
      await gone(e, t, "Settings");
    },
  },
  {
    name: "a message waits while Claude works and comes back into the field",
    async run(e, t) {
      const k = await standIn(e);
      const { S } = stageOf(e);
      await chat(e, t);
      k.ctl(S.long, { op: "busy" });
      await t.until(() => inBar(e, `return !!bar.querySelector(".fg-composer__send.is-stop") && !!bar.querySelector(".cc-run__clock")`), "the bar does not say that Claude works");
      for (const w of ["first thought", "second thought"]) {
        await e.type(w);
        await e.key("enter");
        await t.until(async () => (await words(e)) === "", "the field did not empty");
      }
      await t.until(() => inBar(e, `return bar.querySelectorAll(".cc-queued").length === 2`), "two messages do not wait");
      await sleep(500);
      await e.click("Take back into the field");
      await t.until(async () => /first thought\s+second thought/.test(await words(e)), "they did not come back");
      await t.until(() => inBar(e, `return !bar.querySelector(".cc-queued")`), "one still waits");
      await typesOn(e, t, "Take back");
      k.ctl(S.long, { op: "reset" });
      await clear(e, t);
      await t.until(() => inBar(e, `return !bar.querySelector(".is-stop")`), "the bar still says that Claude works", 6000);
    },
  },
  {
    name: "at rest the mode and the model can be read, and the scrollbar beside them is whole",
    async run(e, t) {
      await e.click("wall");
      await sleep(900);
      await e.hover("Search").catch(() => {});
      for (const theme of ["light", "dark"]) {
        await e.appearance(theme);
        await sleep(500);
        const got = await e.js(`const see = (x) => x.checkVisibility({ visibilityProperty: true }) && !x.closest('[aria-hidden="true"], [inert]');
          const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
          const rgb = (v, on) => { c.clearRect(0, 0, 1, 1); if (on) { c.fillStyle = on; c.fillRect(0, 0, 1, 1); } c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
          const lum = (v) => { const [r, g, b] = v.map((x) => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
          return [...document.querySelectorAll(".cc-composer--rest .fg-cc-pill")].filter(see).map((x) => { const paper = getComputedStyle(x.closest(".fg-composer").querySelector(".fg-composer__field")).backgroundColor; const [a, b] = [lum(rgb(getComputedStyle(x).color, paper)), lum(rgb(paper))]; return Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10; })`);
        t.ok(got.length >= 4, `only ${got.length} pills at rest`);
        t.ok(Math.min(...got) >= 4.5, `${theme}: contrast ${got}`);
      }
      // (Where the bar takes room of its own, the fade over the prompt bar leaves it alone.)
      const bars = await e.js(`return [...document.querySelectorAll('.cc-body[data-bars="classic"]')].filter((x) => x.offsetWidth).map((b) => { const s = b.querySelector(".cc-scroll"); return [s.offsetWidth - s.clientWidth, parseFloat(getComputedStyle(b.querySelector(".cc-dock"), "::before").right)]; })`);
      t.ok(bars.every(([own, free]) => free >= own - 1), `the fade lies on the scrollbar: ${JSON.stringify(bars)}`);
    },
  },
];
