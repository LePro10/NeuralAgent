// Pictures in the chat, the viewer over it, and the switch between chat and terminal.
import { chat, LOOK, png, press, rises, scrollTo, still, there, way } from "../talk.mjs";
import { sleep } from "../../lib.mjs";

const see = (what) => `${LOOK} return ${what};`;
const LONG = "The check accepted a missing token, and nobody saw it, as the test only asked for a user. ".repeat(4);
const viewer = (e) => e.js(`const v = document.querySelector(".cc-viewer"); return v ? { name: v.querySelector(".cc-viewer__name").innerText, meta: v.querySelector(".cc-viewer__meta").innerText } : null;`);
const focused = (e) => e.js(`const a = document.activeElement; return a.getAttribute("aria-label") || a.tagName;`);

/** Nothing is left in the prompt field. */
async function empty(e) {
  for (let n = await e.js(`return document.querySelector(".cc-dock textarea").value.length`); n > 0; n--) await e.key("backspace");
}

/** Pictures of every kind under a prompt of their own, and words after them. */
async function gallery(e, t) {
  const w = await chat(e, t);
  const k = `p${Date.now() % 1e6}`;
  w.user(`Pictures, ${k}.`);
  w.picture(`/tmp/${k}-wide.png`, png(1600, 400));
  w.picture(`/tmp/${k}-tall.png`, png(300, 900));
  w.picture(`/tmp/${k}-icon.png`, png(48, 48, (x, y) => (Math.hypot(x - 24, y - 24) < 20 ? [16, 16, 20, 255] : [0, 0, 0, 0])));
  w.picture(`/tmp/${k}-broken.png`, Buffer.from("not a picture at all"));
  w.say(`Under the pictures, ${k}. ${LONG}`);
  await there(e, t, `Under the pictures, ${k}`);
  await t.until(() => e.js(see(`all('[aria-label="Open ${k}-icon.png"] img').length === 1`)), "the pictures did not come");
  await sleep(700);
  const open = async (name) => {
    await scrollTo(e, `.cc-img:has([aria-label="Open ${k}-${name}.png"])`, "", 200);
    await press(e, `[aria-label="Open ${k}-${name}.png"]`);
    await t.until(async () => (await viewer(e))?.name === `${k}-${name}.png`, `${name} did not open`);
    await sleep(400);
  };
  return { w, k, open };
}

export const cases = [
  {
    name: "a picture has its place before it is there: words around it never move for it",
    async run(e, t) {
      const w = await chat(e, t);
      const k = `load${Date.now() % 1e6}`;
      w.user(`Look at this, ${k}.`);
      w.say(`Above it, ${k}. ${LONG}`);
      await there(e, t, `Above it, ${k}`);
      // (Both are read in one go: a glide goes on by the clock between two reads that are apart.)
      const seen = await t.frames(see(`(() => { const a = all(".cc-say p", ${JSON.stringify(`Above it, ${k}`)}).at(-1); const b = all(".cc-say p", ${JSON.stringify(`Below it, ${k}`)}).at(-1); if (!a) return null; const [y, z] = [a, b ?? a].map((x) => x.getBoundingClientRect().top); return [y, b ? z - y : null]; })()`), () => {
        w.picture(`/tmp/${k}.png`, png(1200, 700, (x, y) => [x % 256, y % 256, (x * y) % 256, 255]));
        w.say(`Below it, ${k}. ${LONG}`);
      }, 1800);
      t.ok(rises(seen.map(([a]) => a)), `the words above it came down: ${way(seen.map(([a]) => a))}`);
      const apart = seen.map(([, d]) => d).filter((d) => d !== null);
      t.ok(still(apart), `the words under it moved against the ones above: ${way(apart)}`);
      t.ok(await e.js(see(`all('[aria-label="Open ${k}.png"] img').at(-1)?.complete`)), "the picture did not load");
    },
  },
  {
    name: "a small picture stays small, one that is none says so, one with holes can be seen",
    async run(e, t) {
      const { k } = await gallery(e, t);
      const [fit, ground, tall] = await e.js(see(`(() => { const i = all('[aria-label="Open ${k}-icon.png"] img').at(-1); const l = all('[aria-label="Open ${k}-tall.png"]').at(-1).getBoundingClientRect(); return [getComputedStyle(i).objectFit, getComputedStyle(i).backgroundImage, l.width / l.height]; })()`));
      t.equal(fit, "scale-down", "how the small one is drawn");
      t.ok(/gradient/.test(ground), "a dark drawing with holes has no ground of its own");
      t.ok(Math.abs(tall - 1 / 3) < 0.03, `the tall one has a box of ${tall.toFixed(2)} instead of 0.33`);
      t.ok(await e.js(see(`all(".cc-img", "This picture cannot be shown.").length > 0`)), "the broken one says nothing");
    },
  },
  {
    name: "the viewer comes out of the picture and goes back, by Escape, Close and a click beside it",
    async run(e, t) {
      const { open } = await gallery(e, t);
      const leave = [() => e.key("escape"), () => e.click("css=.cc-viewer [aria-label=Close]"), () => e.cmd({ cmd: "mouse", type: "click", x: 720, y: 840, count: 1, button: "left" })];
      for (const go of leave) {
        await open("wide");
        t.equal(await focused(e), "Close", "who has the keyboard");
        for (let i = 0; i < 7; i++) await e.key("tab");
        t.ok(await e.js(`return !!document.activeElement.closest(".cc-viewer")`), "Tab left the viewer");
        const [name, lights] = await e.js(`return [document.querySelector(".cc-viewer__name").getBoundingClientRect().left, 78]`);
        t.ok(name >= lights, `the name starts at ${name}, under the window's buttons`);
        const y = await e.js(see(`topOf(".cc-say p", "Under the pictures")`)).catch(() => null);
        const seen = await t.frames(`const p = document.querySelector(".cc-viewer__pic"); return p ? Math.round(p.getBoundingClientRect().width) : null;`, go, 600);
        t.ok(new Set(seen).size > 4 && seen.at(-1) < seen[0], `it went without a way: ${way(seen)}`);
        t.equal(await viewer(e), null, "the viewer");
        t.ok(await e.js(`return !document.getElementById("root").inert && ![...document.querySelectorAll(".cc-img")].some((x) => x.style.visibility === "hidden")`), "something was left behind");
        if (y !== null) t.ok(Math.abs((await e.js(see(`topOf(".cc-say p", "Under the pictures")`))) - y) < 1, "the chat moved under it");
      }
    },
  },
  {
    name: "a picture of the reader's own message opens and goes back the same way",
    async run(e, t) {
      const w = await chat(e, t);
      const k = `mine${Date.now() % 1e6}`;
      w.user([{ type: "image", source: { type: "base64", media_type: "image/png", data: png(900, 600).toString("base64") } }, { type: "text", text: `What is this, ${k}?` }]);
      w.say("A picture.");
      await t.until(() => e.js(see(`!!all(".cc-prompt", ${JSON.stringify(k)}).at(-1)?.querySelector("img")?.complete`)), "it is not above the words");
      await sleep(600);
      for (let i = 0; i < 2; i++) {
        const y = await e.js(see(`topOf(".cc-prompt__text", ${JSON.stringify(k)})`));
        await press(e, ".cc-prompt .cc-img__open");
        await t.until(() => viewer(e), "it did not open");
        await sleep(400);
        await e.key("escape");
        await t.until(async () => !(await viewer(e)), "Escape did not close it");
        t.ok(Math.abs((await e.js(see(`topOf(".cc-prompt__text", ${JSON.stringify(k)})`))) - y) < 1, "the chat moved under it");
      }
    },
  },
  {
    name: "with the keyboard: Enter opens, arrows go through all of them, afterwards the picture has the ring again",
    async run(e, t) {
      const { k } = await gallery(e, t);
      await scrollTo(e, `.cc-img:has([aria-label="Open ${k}-wide.png"])`, "", 200);
      await e.key("tab");
      await e.js(see(`(all('[aria-label="Open ${k}-wide.png"]').at(-1).focus({ preventScroll: true }), true)`));
      t.ok(await e.js(see(`getComputedStyle(all('.cc-img:has([aria-label="Open ${k}-wide.png"])').at(-1)).outlineStyle === "solid"`)), "no ring around the picture");
      await e.key("return");
      await t.until(() => viewer(e), "Enter did not open it");
      await sleep(400);
      for (const [key, name] of [["arrowright", "tall"], ["arrowright", "icon"], ["arrowleft", "tall"]]) {
        await e.key(key);
        await t.until(async () => (await viewer(e))?.name === `${k}-${name}.png`, `${key} did not go to ${name}`);
      }
      for (const [label, name] of [["Next image", "icon"], ["Previous image", "tall"], ["Previous image", "wide"]]) {
        await e.click(`css=.cc-viewer [aria-label="${label}"]`);
        await t.until(async () => (await viewer(e))?.name === `${k}-${name}.png`, `${label} did not go to ${name}`);
      }
      const [pic, next] = await e.js(`return [".cc-viewer__pic", '.cc-viewer [aria-label="Next image"]'].map((x) => document.querySelector(x).getBoundingClientRect()).map((r) => [r.left, r.right])`);
      t.ok(next[0] >= pic[1] - 1, "the arrow lies on the picture");
      await e.key("escape");
      await t.until(async () => !(await viewer(e)), "Escape did not close it");
      await sleep(300);
      t.equal(await focused(e), `Open ${k}-wide.png`, "who has the keyboard afterwards");
    },
  },
  {
    name: "a zoomed picture can be moved, but not out of sight",
    async run(e, t) {
      const { open } = await gallery(e, t);
      await open("wide");
      const box = () => e.js(`const r = document.querySelector(".cc-viewer__pic").getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, r.width]`);
      const whole = await box();
      await e.cmd({ cmd: "mouse", type: "click", x: 720, y: 460, count: 2, button: "left" });
      await sleep(600);
      const big = await box();
      t.ok(big[4] > whole[4] * 2, "a double click did not zoom");
      for (const to of [[1400, 860], [40, 80], [1400, 80]]) {
        await e.cmd({ cmd: "mouse", type: "drag", x: 720, y: 460, to });
        await e.cmd({ cmd: "mouse", type: "drag", x: 720, y: 460, to });
        await sleep(350);
        const [l, , r] = await box();
        const [sl, sr] = await e.js(`const r = document.querySelector(".cc-viewer__stage").getBoundingClientRect(); return [r.left, r.right]`);
        t.ok(l <= sl + 60 && r >= sr - 60, `dragged to ${to} it leaves the stage: ${Math.round(l)} to ${Math.round(r)}`);
      }
      await e.cmd({ cmd: "mouse", type: "click", x: 720, y: 460, count: 2, button: "left" });
      await sleep(600);
      t.ok(Math.abs((await box())[4] - whole[4]) < 2, "the second double click did not bring back all of it");
      await e.key("escape");
      await t.until(async () => !(await viewer(e)), "Escape did not close it");
    },
  },
  {
    name: "chat, terminal and back: the chat is at its end in every frame, a draft has its cursor behind the last word",
    async run(e, t) {
      await chat(e, t);
      await e.click("css=.cc-dock textarea");
      await e.type("a draft");
      for (let i = 0; i < 2; i++) {
        await e.click('css=.na-view-switch [aria-checked="false"]'); // ("Terminal" is a row of the sidebar, too.)
        await t.until(() => e.js(`return !![...document.querySelectorAll(".xterm")].find((x) => x.checkVisibility())`), "the terminal did not come");
        await sleep(500);
        const seen = await t.frames(see(`all(".cc-say").length ? [Math.round(end), topOf(".cc-say, .fg-tool-step")] : null`), () => e.click('css=.na-view-switch [aria-checked="false"]'), 900);
        t.ok(seen.length > 5 && seen.every(([end]) => end <= 1), `the chat was up to ${Math.max(...seen.map(([end]) => end))} px from its end`);
        t.ok(still(seen.map(([, y]) => y)), `its last line moved: ${way(seen.map(([, y]) => y))}`);
        t.equal(await e.js(`const f = document.querySelector(".cc-dock textarea"); return [f.value, f.selectionStart, document.activeElement === f]`), ["a draft", 7, true], "the draft, its cursor, the keyboard");
      }
      await empty(e);
    },
  },
  {
    name: "the terminal over the chat takes the keyboard; Done gives it to the prompt field",
    async run(e, t) {
      await chat(e, t);
      for (let i = 0; i < 2; i++) {
        await e.click("css=.cc-dock textarea");
        await e.type("/config");
        await e.key("escape");
        await sleep(200);
        await e.key("return");
        await t.until(() => e.js(`return !!document.querySelector(".cc-layer--top .xterm")`), "the terminal did not come over the chat");
        await sleep(500);
        t.ok(await e.js(`return !!document.activeElement.closest(".cc-layer--top")`), "it does not have the keyboard");
        const [icon, word] = await e.js(`return [...document.querySelector(".cc-layer--top .cc-layer__title").children].map((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; })`);
        t.ok(Math.abs(icon - word) < 1.5, `icon and word stand ${Math.abs(icon - word)} px apart`);
        await e.click("Done");
        await t.until(() => e.js(`return !document.querySelector(".cc-layer")`), "Done did not close it");
        t.ok(await e.js(`return document.activeElement === document.querySelector(".cc-dock textarea")`), "the prompt field does not have the keyboard");
        await empty(e);
      }
    },
  },
  {
    name: "Tab up into a long chat: what has the keyboard stays in view, also while older messages come in",
    async run(e, t) {
      await e.reload();
      await chat(e, t);
      await sleep(600);
      await e.js(`document.activeElement.blur(); return true`);
      const seen = await t.frames(
        `const a = document.activeElement, s = a.closest(".cc-scroll"); if (!s || a === s) return null; const r = a.getBoundingClientRect(), v = s.getBoundingClientRect(); return { on: (a.getAttribute("aria-label") ?? a.innerText).slice(0, 24), out: Math.round(Math.max(v.top - r.top, r.top - v.bottom)) };`,
        async () => {
          for (let i = 0; i < 45; i++) (await e.key("tab"), await sleep(40));
        },
        400,
      );
      const stops = seen.filter(Boolean);
      t.ok(new Set(stops.map((x) => x.on)).size > 3, `Tab did not get into the chat: ${[...new Set(stops.map((x) => x.on))]}`);
      // (The frame in which it arrives may still show where it was.)
      const lost = stops.filter((x, i) => x.out > 0 && stops[i - 1]?.on === x.on && stops[i - 2]?.on === x.on);
      t.equal([...new Set(lost.map((x) => `${x.on}: ${x.out} px`))], [], "out of view with the keyboard");
    },
  },
];
