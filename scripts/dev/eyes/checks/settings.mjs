// Settings: the window and every section in it but Voice (voice.mjs) and About (about.mjs).
// A section is one sheet: head and content are there in its first frame, a detail slides over it whole.
import { mkdirSync } from "node:fs";
import { connect, sleep } from "../../lib.mjs";
import { ask, inside, say } from "../inside.mjs";

const MAIN = ".na-settings__main";
/** Every sheet in sight: where it is, what stands over it, how much it says. */
const SHEETS = `const m = document.querySelector("${MAIN}"); if (!m) return null; const b = m.getBoundingClientRect(); return [...m.querySelectorAll(".na-settings__sheet")].filter((x) => x.checkVisibility({ visibilityProperty: true })).map((x) => { const c = x.querySelector(".na-settings__scroll"); return { x: Math.round(x.getBoundingClientRect().x - b.x), title: x.querySelector("h2").textContent, words: c.innerText.trim().length, high: c.scrollHeight, waits: !!c.querySelector(".fg-skeleton") }; });`;
export const title = (e) => e.js(`return [...document.querySelectorAll("${MAIN} h2")].at(-1)?.textContent`);
export const isOpen = (e) => e.js(`return !!document.querySelector(".na-settings")`);
export async function open(e, t, section) {
  if (!(await isOpen(e))) await e.key("cmd+,");
  await t.until(() => e.js(`return !!document.querySelector(".na-settings .fg-nav__item") && !document.querySelector(".fg-dialog__backdrop.is-leaving")`), "Settings does not open");
  if (!section) return;
  await e.click(`css=.na-settings__nav [data-value="${section}"] button`);
  await t.until(() => e.js(`return !!document.querySelector('.na-settings__nav [data-value="${section}"][data-active]') && !!document.querySelector("${MAIN} h2")`), `the section ${section} does not come`);
}
export async function shut(e, t) {
  for (let i = 0; i < 5 && (await isOpen(e)); i++) {
    await e.key("escape");
    await sleep(350);
  }
  await t.until(() => e.js(`return !document.querySelector(".fg-dialog, .fg-poured, .fg-drawer")`), "something of Settings is left on the screen");
}
/** One sheet at rest, with this title. */
export const rests = (e, t, name) => t.until(() => e.js(`const s = (() => { ${SHEETS} })(); return s?.length === 1 && s[0].x === 0 && s[0].title === ${JSON.stringify(name)}`), `the page "${name}" does not come to rest`);
/** The words in the row or button that has the keyboard. */
const focus = (e) => e.js(`const a = document.activeElement; return (a?.getAttribute("aria-label") || a?.labels?.[0]?.textContent || a?.textContent || "").trim()`);
const text = (e) => e.js(`return document.querySelector("${MAIN}")?.innerText ?? ""`);
export const says = (e, t, words) => t.until(async () => (await text(e)).includes(words), `"${words}" is not on the page`);
/** The question over Settings: what it says; null when there is none. */
const asks = (e) => e.js(`const d = document.querySelector(".na-set-ask"); return d ? d.innerText : null`);
export const question = (e, t, words) => t.until(async () => (await asks(e))?.includes(words), `no question that says "${words}"`);
export const answered = (e, t) => t.until(async () => (await asks(e)) === null, "the question stays");
export const pick = async (e, t, select, option) => {
  await e.click(`css=${select}`);
  await t.until(() => e.js(`return !!document.querySelector('.fg-poured [role="option"], .fg-poured [role="menuitemradio"]')`), "the menu does not open");
  await sleep(250);
  await e.click(option);
  await t.until(() => e.js(`return !document.querySelector(".fg-poured")`), "the menu stays");
};
/** The button of the question that does it. */
export const yes = (e) => e.click("css=.na-set-ask .fg-dialog__actions button:last-child"); // (Allow right: a case that chooses left puts it back.)
/** A button or row of the page (never one behind Settings), also one further down. */
export const press = async (e, name) => {
  await e.js(`document.querySelector("[data-check]")?.removeAttribute("data-check"); const b = [...document.querySelectorAll("${MAIN} button, ${MAIN} .fg-setting__hit")].filter((x) => x.checkVisibility({ visibilityProperty: true })).find((x) => (x.getAttribute("aria-label") || x.innerText || x.closest(".fg-setting")?.innerText || "").trim().startsWith(${JSON.stringify(name)})); b?.setAttribute("data-check", ""); b?.scrollIntoView({ block: "center" }); return true`);
  await sleep(120);
  await e.click("css=[data-check]");
};
const service = async (e, run) => {
  const c = await connect(e.home, { name: "eyes-check", subscribe: true });
  try {
    return await run(c);
  } finally {
    c.close();
  }
};
const row = (label) => `[...document.querySelectorAll("${MAIN} .fg-setting")].find((r) => r.innerText.trim().startsWith(${JSON.stringify(label)}))`;

export const cases = [
  {
    name: "opens with its content, also the first time; closes by Escape, the button and a click beside it",
    fresh: true,
    async run(e, t) {
      const ways = [() => e.key("escape"), () => e.click("Close Settings"), () => e.click("xy=1300,860")];
      for (const close of ways) {
        const seen = await t.frames(`const d = document.querySelector(".na-settings"); return d ? d.querySelector(".na-settings__scroll").innerText.length > 40 && !!d.querySelector('[aria-label="Close Settings"]') : null;`, () => e.click("css=.na-account"), 900);
        t.ok(seen.length > 5, "Settings did not open");
        t.ok(seen.every(Boolean), `its content or its close button was missing in ${seen.filter((x) => !x).length} of ${seen.length} frames`);
        await close();
        await t.until(() => e.js(`return !document.querySelector(".fg-dialog")`), "Settings does not close");
      }
    },
  },
  {
    name: "every section stands there whole in its first frame",
    fresh: true,
    async run(e, t) {
      await open(e, t);
      await sleep(900);
      const list = await e.js(`return [...document.querySelectorAll(".na-settings__nav [data-value]")].map((x) => [x.dataset.value, x.innerText.trim()])`);
      t.ok(list.length >= 12, `only ${list.length} sections`);
      t.ok(!list.some(([id]) => id === "neural" || id === "calls"), "an archived section is in the list");
      for (const [id, name] of list.reverse()) {
        const seen = (await t.frames(SHEETS, () => e.click(`css=.na-settings__nav [data-value="${id}"] button`), 450)).filter((s) => s.some((x) => x.title === name));
        t.ok(seen.length > 3, `${name}: nothing was seen`);
        t.ok(seen.every((s) => s.length === 1 && s[0].x === 0 && s[0].words > 20 && !s[0].waits), `${name}: not whole at once: ${JSON.stringify(seen.find((s) => s.length !== 1 || s[0].x || s[0].words <= 20 || s[0].waits))}`);
        const high = seen.map((s) => s[0].high);
        t.ok(Math.max(...high) - Math.min(...high) < 3, `${name}: grew from ${Math.min(...high)} to ${Math.max(...high)} px while it stood there`);
      }
      await shut(e, t);
    },
  },
  {
    name: "a detail slides over whole and starts in its first field; Escape and Back lead to the row it came from",
    async run(e, t) {
      await open(e, t, "profiles");
      await rests(e, t, "Profiles");
      for (const back of [() => e.key("escape"), () => press(e, "Back")]) {
        const seen = await t.frames(SHEETS, () => press(e, "New profile"), 900);
        const on = seen.filter((s) => s.length === 2);
        t.ok(on.length > 3, "the detail does not slide");
        t.ok(on.every((s) => s[0].title === "Profiles" && s[1].title === "New profile" && s.every((x) => x.words > 20)), "a sheet had no title or no content on the way");
        const way = on.map((s) => s[1].x);
        t.ok(way.every((x, i) => !i || x <= way[i - 1] + 1), "it does not come in one move");
        await rests(e, t, "New profile");
        t.equal(await focus(e), "Name", "the first field has not got the keyboard");
        await back();
        await rests(e, t, "Profiles");
        t.equal(await focus(e), "New profile", "the row has not got the keyboard back");
        t.ok(await isOpen(e), "Settings closed with its detail");
      }
      // Turned around on its way.
      await press(e, "New profile");
      await sleep(110);
      await e.key("escape");
      await rests(e, t, "Profiles");
      await press(e, "New profile");
      await rests(e, t, "New profile");
      // Another section leaves the detail behind.
      await open(e, t, "privacy");
      await rests(e, t, "Privacy and support");
      await shut(e, t);
    },
  },
  {
    name: "one press closes one layer: the menu first, then Settings",
    async run(e, t) {
      await open(e, t, "notifications");
      for (const close of [() => e.key("escape"), () => e.click("xy=1300,860")]) {
        await e.click(`css=${MAIN} [data-setting="alerts"] .fg-select__button`);
        await t.until(() => e.js(`return !!document.querySelector(".fg-poured.is-ready")`), "the menu does not open");
        await close();
        await t.until(() => e.js(`return !document.querySelector(".fg-poured")`), "the menu stays");
        await sleep(700);
        t.ok((await e.js(`return document.querySelector(".fg-dialog")?.dataset.state`)) === "open", "Settings closed with the menu");
      }
      await e.click("xy=1300,860");
      await t.until(async () => !(await isOpen(e)), "a click beside Settings does not close it");
    },
  },
  {
    name: "the window or the interface changes its size: one rim, and it is the dialog's",
    async run(e, t) {
      await open(e, t);
      // (its line lies over the whole dialog: with an old size it runs through the middle of it)
      const rim = () => e.js(`const p = document.querySelector(".na-settings"), r = getComputedStyle(p, "::after"); return [parseFloat(r.width) - p.offsetWidth, parseFloat(r.height) - p.offsetHeight].map(Math.round)`);
      await e.resize(900, 600);
      await sleep(400);
      t.equal(await rim(), [0, 0], "the rim beside the dialog's edge in a smaller window");
      await e.resize(1440, 900);
      await sleep(400);
      t.equal(await rim(), [0, 0], "the rim beside the dialog's edge in the large window again");
      for (let i = 0; i < 3; i++) await e.key("cmd+=");
      await sleep(400);
      t.equal(await rim(), [0, 0], "the rim beside the dialog's edge with a large interface");
      await e.key("cmd+0");
      await sleep(400);
      t.equal(await rim(), [0, 0], "the rim beside the dialog's edge at 100 % again");
      await shut(e, t);
    },
  },
  {
    name: "a small window: clear of the window's own buttons, nothing runs through the head",
    size: [901, 600],
    async run(e, t) {
      await open(e, t, "agents");
      await rests(e, t, "Agents");
      const top = await e.js(`return document.querySelector(".na-settings").getBoundingClientRect().top`);
      t.ok(top >= 46, `Settings begins at ${top} px, over the window's buttons`);
      await e.js(`document.querySelector("${MAIN} .na-settings__scroll").scrollTop = 300; return true`);
      await sleep(200);
      const head = await e.js(`const h = document.querySelector("${MAIN} h2").getBoundingClientRect(), x = document.querySelector('[aria-label="Close Settings"]').getBoundingClientRect(), bar = document.querySelector(".na-settings__bar"), p = getComputedStyle(bar, "::before"); return { apart: h.right <= x.left, line: Math.abs(h.y + h.height / 2 - x.y - x.height / 2), covers: parseFloat(p.height) >= h.bottom - bar.getBoundingClientRect().top && p.backgroundImage.includes("gradient") }`);
      t.ok(head.apart && head.covers, "title, close button or what scrolls lie over each other");
      t.ok(head.line < 2, `title and close button stand ${head.line} px apart`);
      // Opened again in a larger window, its painted rim has the new size too.
      await shut(e, t);
      await e.resize(1440, 900);
      await sleep(500);
      await open(e, t, "agents");
      await rests(e, t, "Agents");
      const [panel, rim] = await e.js(`const p = document.querySelector(".na-settings"); return [p.clientHeight, parseFloat(getComputedStyle(p, "::after").height)]`);
      t.ok(Math.abs(panel - rim) <= 1, `the rim is ${rim} px high, Settings ${panel} px`);
      await shut(e, t);
      await e.resize(901, 600);
      await open(e, t, "mcp");
      await rests(e, t, "MCP servers");
      await press(e, "Add server");
      await rests(e, t, "Add server");
      const lines = await e.js(`const s = document.querySelector("${MAIN} .na-settings__sheet:last-of-type"), all = [...document.querySelectorAll("${MAIN} .na-settings__scroll")].at(-1); return [...all.querySelectorAll(".fg-field__label")].map((x) => Math.round(x.getBoundingClientRect().x))`);
      t.ok(new Set(lines).size === 1, `the labels begin at ${lines.join(", ")} px`);
      await shut(e, t);
    },
  },
  {
    name: "search: hits under their sections with the word marked, by keyboard; the row comes into view",
    async run(e, t) {
      await open(e, t, "notifications");
      await e.click("Search settings");
      await e.type("awake");
      await t.until(() => e.js(`return document.querySelector(".na-settings__nav").innerText.includes("Keep the computer awake") && document.querySelectorAll(".na-settings__nav mark").length > 0`), "the row is not found or not marked");
      await e.key("arrowdown");
      t.ok((await focus(e)).length > 0 && (await e.js(`return !!document.activeElement.closest(".na-settings__nav")`)), "the arrow does not lead into the list");
      await e.key("arrowup");
      await e.click("Keep the computer awake");
      await rests(e, t, "System");
      await t.until(() => e.js(`const r = document.querySelector('[data-setting="keep-awake"]')?.getBoundingClientRect(), b = document.querySelector("${MAIN}").getBoundingClientRect(); return r && r.top > b.top + 50 && r.bottom < b.bottom`), "the row is not in view");
      await e.click("Search settings");
      await e.type("theme");
      await e.key("enter");
      await rests(e, t, "Appearance");
      // Return on a word that is in one setting leads to the setting, not to the top of its section.
      await e.click("Search settings");
      await e.type("resume");
      await sleep(200);
      await e.key("enter");
      await rests(e, t, "System");
      await t.until(() => e.js(`const r = [...document.querySelectorAll("${MAIN} .fg-setting")].find((x) => x.innerText.startsWith("Resume agents"))?.getBoundingClientRect(), b = document.querySelector("${MAIN}").getBoundingClientRect(); return r && r.top > b.top + 50 && r.bottom < b.bottom`), "Return does not lead to the setting that was found");
      await e.click("Search settings");
      await e.type("sound");
      await t.until(() => e.js(`return document.querySelectorAll(".na-settings__nav mark").length > 0`), "nothing found for sound");
      t.equal(await e.js(`return [...document.querySelectorAll(".na-settings__nav .fg-nav__text")].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.innerText)`), [], "hits that are cut");
      await e.key("cmd+a");
      await e.type("hey neural");
      await sleep(200);
      t.ok(await e.js(`return document.querySelector(".na-settings__nav").innerText.includes("No settings found")`), "it finds the wake word, which is not on the page");
      await e.key("cmd+a");
      await e.type("qqqq");
      await t.until(() => e.js(`return document.querySelector(".na-settings__nav").innerText.includes("No settings found")`), "nothing is said when nothing is found");
      await shut(e, t);
    },
  },
  {
    name: "Appearance: theme, glass, accent, background; the size slider holds still under the hand",
    async run(e, t) {
      await open(e, t, "appearance");
      const look = () => e.js(`return document.documentElement.dataset.appearance ?? document.documentElement.dataset.theme`);
      const was = await look();
      await e.click(was === "light" ? "Dark" : "Light");
      await t.until(async () => (await look()) !== was, "the theme does not change");
      await e.click(was === "light" ? "Light" : "Dark");
      await t.until(async () => (await look()) === was, "the theme does not come back");
      const glass = () => e.js(`return document.documentElement.getAttribute("style") + document.body.getAttribute("style")`);
      const before = await glass();
      await e.click("Frosted");
      await t.until(async () => (await glass()) !== before, "Glass changes nothing");
      await e.click("Regular");
      await e.click(`css=${MAIN} [data-setting="wallpaper"] .fg-setting__hit, ${MAIN} [data-setting="wallpaper"]`);
      await rests(e, t, "Background");
      t.equal(await e.js(`return [...document.querySelectorAll(".na-wp__tile:not([data-none]) .na-wp__thumb")].map((x) => !!x.style.backgroundImage)`), Array(9).fill(true), "tiles with their picture");
      await e.click("None");
      await press(e, "Back");
      await t.until(async () => (await e.js(`return ${row("Background")}?.innerText ?? ""`)).includes("None"), "the row does not say which background it is");
      // The window takes the size when the slider is let go, not under the pointer.
      await e.js(`document.querySelector('${MAIN} [data-setting="zoom"]').scrollIntoView({ block: "center" }); return true`);
      await sleep(200);
      const at = await e.js(`const r = document.querySelector('${MAIN} [data-setting="zoom"] .na-set-slider').getBoundingClientRect(); return [r.x, r.y + r.height / 2, r.width]`);
      const from = await e.js(`const r = document.querySelector('${MAIN} [data-setting="zoom"] [role="slider"], ${MAIN} [data-setting="zoom"] input').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`);
      const seen = await t.frames(`const s = document.querySelector('${MAIN} [data-setting="zoom"]'); return s && { w: innerWidth, says: s.innerText.match(/\\d+%/)?.[0] };`, () => e.do(`drag:xy=${from[0]},${from[1]}>xy=${at[0] + at[2] * 0.8},${at[1]}`), 900);
      const sizes = seen.map((s) => s.w).filter((w, i, l) => w !== l[i - 1]);
      t.ok(sizes.length === 2, `the window took ${sizes.length} sizes on the way (${sizes.join(", ")})`);
      t.ok(new Set(seen.map((s) => s.says)).size > 1, "the number does not follow");
      await press(e, "Reset");
      await t.until(() => e.js(`return innerWidth === 1440 && [...document.querySelectorAll('${MAIN} [data-setting="zoom"] button')].at(-1).disabled`), "Reset does not bring 100% back");
      await shut(e, t);
    },
  },
  {
    name: "Appearance: the side of Allow turns a question round, for the eye and the Tab key; the light around agents, by arrow keys",
    async run(e, t) {
      const kept = (what) => e.js(`return JSON.parse(localStorage.getItem("neuralagent.design") ?? "{}")${what}`);
      const chosen = (anchor) => e.js(`return document.querySelector('${MAIN} [data-setting="${anchor}"] input:checked')?.value`);
      const buttons = () => e.js(`return [...document.querySelectorAll(".na-set-ask .fg-dialog__actions button")].map((b) => [Math.round(b.getBoundingClientRect().x), b.innerText.trim()]).sort((a, b) => a[0] - b[0]).map((b) => b[1])`);
      const pic = async (anchor, value) => {
        await e.js(`document.querySelector('${MAIN} [data-setting="${anchor}"]').scrollIntoView({ block: "center" }); return true`);
        await sleep(200);
        await e.click(`css=${MAIN} [data-setting="${anchor}"] .na-set-pick__option:has([value="${value}"]) .na-set-pick__name`);
        await t.until(async () => (await chosen(anchor)) === value, `${anchor} does not become ${value}`);
      };
      /** The question of Workspaces, as it stands now. */
      const asked = async () => {
        await open(e, t, "workspaces");
        await press(e, "wall");
        await rests(e, t, "wall");
        await press(e, "Remove workspace");
        await question(e, t, "Remove wall?");
        await sleep(300);
        const [seen, order] = [await buttons(), await e.js(`return [...document.querySelectorAll(".na-set-ask .fg-dialog__actions button")].map((b) => b.innerText.trim())`)];
        t.equal(order, seen, "what is seen and what the Tab key follows");
        await e.click("Cancel");
        await answered(e, t);
        t.ok((await title(e)) === "wall", "Cancel did not cancel");
        return seen;
      };
      await open(e, t, "appearance");
      await rests(e, t, "Appearance");
      const light = await chosen("light");
      try {
        t.equal(await chosen("allow-button"), "right", "Allow stands right unless somebody chose");
        t.equal((await asked()).indexOf("Cancel"), 0, "place of Cancel, Allow right");
        await open(e, t, "appearance");
        await rests(e, t, "Appearance");
        await pic("allow-button", "left");
        t.equal(await kept(".yes"), "left", "what is kept");
        t.equal((await asked()).indexOf("Cancel"), 1, "place of Cancel, Allow left");
        await open(e, t, "appearance");
        await rests(e, t, "Appearance");
        // The pictures: real buttons that nobody can press or reach.
        t.ok(await e.js(`return [...document.querySelectorAll("${MAIN} .na-set-pick__picture")].every((x) => x.inert)`), "a button in a picture can be pressed");
        await pic("light", "alerts");
        await e.key("arrowright");
        await t.until(async () => (await chosen("light")) === "always", "the arrow key does not choose");
        await pic("light", "off");
        t.equal(await kept(".light.window"), "off", "what is kept");
        t.equal(await e.js(`return document.querySelectorAll(".na-pane[data-lit]").length`), 0, "panes that are lit with the light off");
        t.equal(await kept(".yes"), "left", "the side of Allow after another choice");
      } finally {
        if (!(await isOpen(e)) || (await title(e)) !== "Appearance") await open(e, t, "appearance");
        await pic("allow-button", "right");
        await pic("light", light);
      }
      await shut(e, t);
    },
  },
  {
    name: "Notifications and Agents: choices are kept",
    async run(e, t) {
      await open(e, t, "notifications");
      const alerts = `${MAIN} [data-setting="alerts"] .fg-select__button`;
      const was = await e.js(`return document.querySelector(\`${alerts}\`).innerText.trim()`);
      await pick(e, t, alerts, "Nothing");
      await t.until(() => e.js(`return document.querySelector(\`${alerts}\`).innerText.includes("Nothing")`), "the choice does not stick");
      await pick(e, t, alerts, was);
      await open(e, t, "agents");
      await rests(e, t, "Agents");
      await press(e, "Chat");
      await sleep(300);
      const chat = await e.js(`return ${row("Open Claude agents as")}.querySelector('[aria-checked="true"], [aria-selected="true"], [aria-pressed="true"]')?.innerText`);
      t.equal(chat, "Chat", "the switch does not stay");
      await press(e, "Terminal");
      await sleep(700);
      await says(e, t, "Available");
      // (The cases after this one look at chats.)
      await press(e, "Chat");
      await sleep(300);
      await shut(e, t);
    },
  },
  {
    name: "Profiles: made, opened, asked about, deleted; the list never shows an old page behind",
    async run(e, t) {
      await open(e, t, "profiles");
      await press(e, "New profile");
      await rests(e, t, "New profile");
      await e.type("Check profile");
      await press(e, "Save");
      await rests(e, t, "Profiles");
      await says(e, t, "Check profile");
      await press(e, "Check profile");
      await rests(e, t, "Check profile");
      await press(e, "Delete profile");
      await question(e, t, "Delete");
      await e.key("escape");
      await answered(e, t);
      t.equal(await title(e), "Check profile", "Escape closed more than the question");
      await press(e, "Delete profile");
      await question(e, t, "Delete");
      await sleep(300);
      const seen = await t.frames(SHEETS, () => yes(e), 1200);
      t.ok(seen.every((s) => s.every((x) => x.words > 10)), "the page went blank while it left");
      await rests(e, t, "Profiles");
      t.ok(!(await text(e)).includes("Check profile"), "the profile is still there");
      await shut(e, t);
    },
  },
  {
    name: "MCP servers: added with a secret that is never shown again, switched, edited, deleted",
    async run(e, t) {
      await open(e, t, "mcp");
      await press(e, "Add server");
      await rests(e, t, "Add server");
      t.equal(await focus(e), "Name", "the first field has not got the keyboard");
      await e.type("check");
      await e.click('css=input[placeholder="npx"]');
      await e.type("true");
      await press(e, "Add variable");
      await t.until(() => e.js(`return document.activeElement.matches('input[placeholder="GITHUB_TOKEN"]')`), "the new variable has no keyboard");
      await e.type("CHECK");
      await e.click('css=input[placeholder="Value"]');
      await e.type("not-a-secret");
      await press(e, "Save");
      await rests(e, t, "MCP servers");
      await says(e, t, "check");
      await press(e, "check on");
      await t.until(() => service(e, (c) => c.state().mcp.find((s) => s.id === "check")?.enabled === false), "the switch does nothing");
      await press(e, "check actions");
      await sleep(400);
      await e.click("Edit");
      await rests(e, t, "check");
      t.ok(!(await e.js(`return document.querySelector("${MAIN}").innerHTML.includes("not-a-secret")`)), "the stored value is shown");
      await press(e, "Cancel");
      await rests(e, t, "MCP servers");
      await press(e, "check actions");
      await sleep(400);
      await e.click("Delete");
      await question(e, t, "Delete");
      await sleep(300);
      await e.key("escape");
      await answered(e, t);
      await t.until(async () => (await focus(e)) === "check actions", "after Escape the keyboard is not at the button it came from");
      await press(e, "check actions");
      await sleep(400);
      await e.click("Delete");
      await question(e, t, "Delete");
      await sleep(300);
      await yes(e);
      await answered(e, t);
      await t.until(async () => !(await text(e)).includes("check actions") && (await text(e)).includes("None yet"), "the server is still there");
      await shut(e, t);
    },
  },
  {
    name: "Workspaces: a new name shows at once; removing says what ends and leads back to the list",
    async run(e, t) {
      const path = `${e.home}-cli/ws/removable`;
      mkdirSync(path, { recursive: true });
      await service(e, (c) => c.req("workspace_add", { path }));
      await open(e, t, "workspaces");
      await press(e, "removable");
      await rests(e, t, "removable");
      await e.do("dbl:Name");
      await e.type("renamed");
      await e.key("enter");
      await t.until(async () => (await title(e)) === "renamed", "Return does not rename");
      await press(e, "Remove workspace");
      await question(e, t, "Remove renamed?");
      await e.click("Cancel");
      await answered(e, t);
      await press(e, "Remove workspace");
      await question(e, t, "files");
      await sleep(300);
      const seen = await t.frames(SHEETS, () => yes(e), 1200);
      t.ok(seen.every((s) => s.every((x) => x.title !== "Workspace removed" && x.words > 10)), "the page lost its words while it left");
      await rests(e, t, "Workspaces");
      t.ok(!(await text(e)).includes("renamed"), "the workspace is still there");
      // One with agents in it: the question says that they end.
      await press(e, "wall");
      await rests(e, t, "wall");
      await press(e, "Remove workspace");
      await question(e, t, "agents");
      await e.key("escape");
      await answered(e, t);
      await shut(e, t);
    },
  },
  {
    name: "a small window at 140 %: no section is wider than its page, a path is one line with its end",
    size: [901, 600],
    async run(e, t) {
      const path = `${e.home}-cli/ws/a-folder-with-quite-a-long-name/and-one-more-of-them/the-project`;
      mkdirSync(path, { recursive: true });
      const id = (await service(e, (c) => c.req("workspace_add", { path }))).id;
      await open(e, t, "appearance");
      for (let i = 0; i < 4; i++) await e.key("cmd+=");
      await t.until(() => e.js(`return innerWidth < 650`), "the interface does not grow");
      try {
        for (const s of await e.js(`return [...document.querySelectorAll(".na-settings__nav [data-value]")].map((x) => x.dataset.value)`)) {
          await e.js(`document.querySelector('.na-settings__nav [data-value="${s}"] button').click(); return 1`);
          await t.until(() => e.js(`return !!document.querySelector('.na-settings__nav [data-value="${s}"][data-active]')`), `${s} does not come`);
          await sleep(500);
          const out = await e.js(`const c = [...document.querySelectorAll("${MAIN} .na-settings__scroll")].at(-1); return c.scrollWidth - c.clientWidth;`);
          t.ok(out <= 1, `${s} is ${out} px wider than its page`);
          // The page is 339 px wide: a row's control stands under its words (lib/containerUnits.ts).
          if (s === "agents") t.ok(await e.js(`const x = document.querySelector("${MAIN} .na-set-row--stack"); return x.querySelector(".fg-setting__control").getBoundingClientRect().top >= x.querySelector(".fg-setting__label").getBoundingClientRect().bottom;`), "the narrow layout does not come at 140 %");
          if (s !== "workspaces") continue;
          await t.until(() => e.js(`return !!document.querySelector("${MAIN} .na-set-pathline")`), "no path");
          const lines = await e.js(`return [...document.querySelectorAll("${MAIN} .na-set-pathline")].map((x) => { const last = x.lastElementChild; return { high: x.getBoundingClientRect().height / parseFloat(getComputedStyle(x).fontSize), end: last.scrollWidth <= last.clientWidth + 1, says: x.title }; })`);
          t.ok(lines.some((l) => l.says.endsWith("the-project")) && lines.every((l) => l.high < 3 && l.end), JSON.stringify(lines));
        }
      } finally {
        await e.key("cmd+0");
        await service(e, (c) => c.req("workspace_remove", { id })).catch(() => {});
      }
      await shut(e, t);
    },
  },
  {
    name: "System: repair and restart ask first; the service has its own page",
    async run(e, t) {
      await open(e, t, "system");
      await says(e, t, "Full Disk Access");
      await press(e, "Repair");
      await t.until(() => e.js(`return !!document.querySelector(".fg-poured.is-ready")`), "the menu does not open");
      await e.key("escape");
      await t.until(() => e.js(`return !document.querySelector(".fg-poured")`), "the menu stays");
      await e.js(`document.querySelector('[data-setting="service"]').scrollIntoView({ block: "center" }); return true`);
      await press(e, "Background service");
      await rests(e, t, "Background service");
      if ((await text(e)).includes("Restart the service")) {
        await press(e, "Restart the service");
        await question(e, t, "resume");
        await e.key("escape");
        await answered(e, t);
      }
      await e.key("escape");
      await rests(e, t, "System");
      await shut(e, t);
    },
  },
  {
    name: "Remote access: signed out, unreachable and online say what is true; the code folds out and in",
    async run(e, t) {
      const none = { status: "signed_out", relay: "http://127.0.0.1:9", account: null, devices: [], paused: false, error: null, fingerprint: null };
      const device = { id: "d1", name: "Test phone", online: false, last_seen: null };
      const signedIn = { ...none, account: { name: "Test Person", email: "test@example.com" }, devices: [device], fingerprint: "AB12 CD34" };
      await open(e, t, "remote");
      await says(e, t, "Continue with Google");
      await inside(e, `answers.audit_list = () => []; answers.remote_pair = () => ({ svg: '<svg viewBox="0 0 10 10" width="160" height="160"></svg>', expires_in: 60 });`);
      await say(e, { remote: { ...signedIn, status: "offline", error: "This computer cannot reach the relay. It keeps trying." } });
      await says(e, t, "Relay unreachable");
      t.ok(!/phones .*can reach/i.test(await text(e)), "it says phones can reach a computer that is not online");
      await say(e, { remote: { ...signedIn, status: "online" } });
      await says(e, t, "Online");
      const seen = await t.frames(`const s = document.querySelector("${MAIN} .na-settings__scroll"); return Math.round(document.querySelector('[data-setting="devices"]').getBoundingClientRect().top);`, () => press(e, "Show code"), 900);
      const way = seen.filter((y, i, l) => y !== l[i - 1]);
      t.ok(way.length > 3 && way.every((y, i) => !i || y >= way[i - 1] - 1), "the code does not unfold in one move");
      t.equal(await focus(e), "Done", "the keyboard is not at the code");
      await press(e, "Done");
      await t.until(async () => (await focus(e)).includes("code"), "the keyboard does not go back");
      await sleep(500);
      await press(e, "Remove");
      await question(e, t, "Remove Test phone?");
      await e.key("escape");
      await answered(e, t);
      await e.js(`document.querySelector('[data-setting="sign-out"]').scrollIntoView(); return true`);
      await press(e, "Sign out everywhere");
      await question(e, t, "Every phone");
      await e.click("Cancel");
      await answered(e, t);
      await say(e, { remote: none });
      await says(e, t, "Continue with Google");
      await shut(e, t);
    },
  },
  {
    name: "Discord: the card comes with its place, its size control stays under the pointer, Off takes it all away",
    async run(e, t) {
      await open(e, t, "discord");
      const level = `${MAIN} [data-setting="level"] .fg-select__button`;
      t.ok(!(await text(e)).includes("Preview"), "a preview while Discord shows nothing");
      await e.click(`css=${level}`);
      await sleep(400);
      const options = await e.js(`return [...document.querySelectorAll('.fg-poured [role="option"]')].map((x) => x.innerText.split("\\n")[0])`);
      t.ok(options.length > 2, "no levels to choose from");
      await e.click(options[1]);
      await says(e, t, "Full profile");
      const place = () => e.js(`return Math.round([...document.querySelectorAll("${MAIN} button, ${MAIN} [role=radio]")].find((x) => x.innerText.trim() === "Full profile").getBoundingClientRect().y)`);
      const y = await place();
      await e.click("Full profile");
      await sleep(500);
      t.equal(await place(), y, "the size control moved");
      await pick(e, t, level, "Off");
      await t.until(async () => !(await text(e)).includes("Preview"), "the card stays");
      await shut(e, t);
    },
  },
  {
    name: "Report a problem: what is written survives closing; a wrong address and a report that did not go are said",
    async run(e, t) {
      await open(e, t, "privacy");
      await press(e, "Show");
      await t.until(() => e.js(`return !!document.querySelector("${MAIN} .na-set-code")`), "what is sent is not shown");
      await press(e, "Hide");
      await press(e, "Report a problem");
      await rests(e, t, "Report a problem");
      await e.type("It stops");
      await e.key("escape");
      await e.key("escape");
      await shut(e, t);
      await open(e, t, "privacy");
      await press(e, "Report a problem");
      await rests(e, t, "Report a problem");
      t.equal(await e.js(`return document.activeElement.value`), "It stops", "what was written is gone");
      await e.click('css=input[type="email"]');
      await e.type("nobody");
      await e.key("tab");
      await says(e, t, "not an email address");
      t.ok(!(await text(e)).includes("Neural requests"), "it offers requests to Neural, which nobody can have made");
      await e.key("escape");
      await rests(e, t, "Privacy and support");
      await press(e, "Report a problem");
      await rests(e, t, "Report a problem");
      await says(e, t, "not an email address");
      t.ok(await e.js(`return [...document.querySelectorAll("${MAIN} button")].find((x) => x.innerText.trim() === "Send report").disabled`), "it can be sent with a wrong address");
      await e.click('css=input[type="email"]');
      await e.type("@example.com");
      await press(e, "Look at the report");
      await t.until(() => e.js(`return document.querySelector("${MAIN} .na-set-code")?.innerText.includes("It stops")`), "the report does not show what was written");
      await inside(e, `answers.diagnostics_send = () => Promise.reject(new Error("stand-in"))`);
      await press(e, "Send report");
      await says(e, t, "The report was not sent");
      t.equal(await ask(e, `document.querySelector('${MAIN} input').value`), "It stops", "what was written is gone");
      await inside(e, `answers.diagnostics_send = () => ({ id: "TEST-1" })`);
      await press(e, "Send report");
      await says(e, t, "Report TEST-1 sent");
      await shut(e, t);
    },
  },
];
