// The prompt bar and its card as the eyes' checks use them (checks/prompt, pickers, permission).
import { appendFileSync, readFileSync } from "node:fs";
import { sleep } from "../lib.mjs";

export { sleep };
let kit;
/** The stand-in CLI of this window's home: `ask.ctl`, `ask.bash`, `ask.answers`, … */
export const standIn = async (e) => ((process.env.NEURALAGENT_HOME = e.home), (kit ??= await import("../ask/kit.mjs")));

/** The ids of the stage: `S` agents, `W` workspaces. */
export const stageOf = (e) => JSON.parse(readFileSync(`${e.home}/stage.json`, "utf8"));

const BAR = `[...document.querySelectorAll(".cc-composer")].find((x) => x.checkVisibility({ visibilityProperty: true }) && !x.closest('[aria-hidden="true"], [inert]'))`;
/** Runs in the page with `bar` and `field`. */
export const inBar = (e, code) => e.js(`const bar = ${BAR}; const field = bar?.querySelector("textarea.fg-composer__input"); ${code}`);
export const words = (e) => inBar(e, "return field.value");
export const focused = (e) => inBar(e, "return document.activeElement === field");
/** What a letter typed now does: it has to land behind the words. */
export async function typesOn(e, t, after) {
  const was = await words(e);
  await e.type("x");
  await t.until(async () => (await words(e)) === `${was}x`, `after ${after}, a typed letter did not land behind the words`, 2000);
  await e.key("backspace");
}
/** An agent's chat is open and its field empty, whatever the case before left. */
export async function chat(e, t, title = "Fix the login test") {
  const open = () => e.js(`return [...document.querySelectorAll('[aria-label^="Rename the agent"]')].some((x) => x.checkVisibility({ visibilityProperty: true }) && !x.closest('[aria-hidden="true"], [inert]') && x.getAttribute("aria-label").includes(${JSON.stringify(title)})) && !!(${BAR})`);
  // (After a start with an empty store: no welcome tour over the bar.)
  if (await e.js(`if (JSON.parse(localStorage.getItem("neuralagent.seen"))?.tours.includes("welcome")) return false; localStorage.setItem("neuralagent.seen", JSON.stringify({ version: "99.0.0", tours: ["welcome"], owed: [] })); return true`)) await e.reload();
  if (!(await open())) {
    // (The case before may have left its workspace folded, or its pane on the terminal.)
    await e.js(`for (const b of document.querySelectorAll('.na-side__nav [aria-label="Show its agents"]')) b.click(); return true`);
    await e.click(title);
    await sleep(500);
    if (!(await open())) await e.click("Chat");
  }
  await t.until(open, `the chat of ${title} did not open`);
  await clear(e, t);
}
export async function clear(e, t) {
  await e.click("Message Claude");
  await inBar(e, "field.select(); return true");
  if (await words(e)) await e.key("backspace");
  await t.until(async () => !(await words(e)), "the field did not empty");
}
/** Nothing of a panel, a list or a dialog stands in the page any more. (A place that is kept lies there unseen.) */
export const gone = (e, t, what, ms = 2000) =>
  t.until(() => e.js(`return ![...document.querySelectorAll('.fg-popover-content, .fg-agent-composer__popup, .fg-menu, [role="dialog"], [role="alertdialog"], [role="menu"]')].some((x) => x.checkVisibility({ visibilityProperty: true }) && !x.closest('[aria-hidden="true"]'))`), `${what} left something behind`, ms);
/** A picture in the field's strip, as a pasted one arrives. */
export const picture = (e, name = "shot.png") =>
  e.js(`const c = document.createElement("canvas"); c.width = 320; c.height = 200; const g = c.getContext("2d"); g.fillStyle = "#48f"; g.fillRect(0, 0, 320, 200);
    const b = await new Promise((r) => c.toBlob(r)); window.dispatchEvent(new CustomEvent("na-paste-image", { detail: new File([b], ${JSON.stringify(name)}, { type: "image/png" }) })); return true;`);
/** Text from the clipboard. */
export const paste = (e, text) => inBar(e, `const d = new DataTransfer(); d.setData("text/plain", ${JSON.stringify(text)}); field.focus(); return field.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }))`);
/** The agent of `chat()` starts a command that goes on in the background. */
export function inBackground(e, id, name) {
  const { S } = stageOf(e);
  const line = (o) => appendFileSync(`${e.home}-cli/claude/projects/ask/${S.long}.jsonl`, `${JSON.stringify({ timestamp: new Date().toISOString(), sessionId: S.long, uuid: `bar-${Date.now()}-${Math.random()}`, ...o })}\n`);
  line({ type: "assistant", message: { id: `m-${id}`, role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id: `toolu_${id}`, name: "Bash", input: { command: "sleep 600", description: name, run_in_background: true } }], usage: { input_tokens: 1200, output_tokens: 300 } } });
  line({ type: "user", toolUseResult: { stdout: "", backgroundTaskId: id }, message: { role: "user", content: [{ type: "tool_result", tool_use_id: `toolu_${id}`, content: `Command running in background with ID: ${id}` }] } });
}
