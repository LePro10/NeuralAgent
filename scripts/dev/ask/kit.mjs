// The stage for the checks of a yes: a test daemon with stand-in Claude sessions (cli.mjs), the UI
// in a browser, and the requests they ask. See scripts/dev/README.md, "A yes to an agent".
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { connect, daemonBin, daemonInfo, DEV, launchBrowser, openPage, sleep, testHome } from "../lib.mjs";

export { connect, sleep };
export const HOME = testHome(process.env.NEURALAGENT_HOME ?? "/tmp/na-ask");
export const PORT = process.env.NA_ASK_PORT ?? 1476;
const R = `${HOME}-cli`;
const KNOWN = join(HOME, "ask-setup.json");

/** One check at a time per home: two would answer each other's cards. */
export function alone() {
  const lock = join(HOME, "ask-running.pid");
  const other = existsSync(lock) ? Number(readFileSync(lock, "utf8")) : 0;
  try {
    if (other) process.kill(other, 0);
  } catch {
    rmSync(lock, { force: true });
  }
  if (existsSync(lock)) throw new Error(`another check is running on ${HOME} (pid ${other})`);
  writeFileSync(lock, String(process.pid));
  process.on("exit", () => rmSync(lock, { force: true }));
}
/** One project with one agent, one with four (a wall of panes). Made once per home. */
export async function stage() {
  if (existsSync(KNOWN)) return JSON.parse(readFileSync(KNOWN, "utf8"));
  const c = await connect(HOME, { subscribe: true });
  await c.req("settings_set", { settings: { ...c.state().settings, discord_presence: "off" } });
  const env = { CLAUDE_CONFIG_DIR: `${R}/claude`, NA_ASK: R, NA_ASK_BIN: daemonBin() };
  await c.req("profile_save", { profile: { id: "ask", name: "Claude Code", engine: "claude", command: join(DEV, "ask/cli.mjs"), args: [], env, icon: "claude", builtin: false } });
  const out = {};
  for (const [name, count] of [["one", 1], ["wall", 4], ["ends", 0]]) {
    const path = `${R}/ws/${name}`;
    mkdirSync(path, { recursive: true });
    const w = await c.req("workspace_add", { path, name });
    out[name] = { id: w.id, sids: [] };
    for (let i = 0; i < count; i++) {
      const s = await c.req("session_start", { workspace_id: w.id, profile_id: "ask", cols: 110, rows: 36 });
      await waitLog(s.id, 0, (l) => l.up, 8000);
      await c.req("session_rename", { id: s.id, title: `${name}-${i}` });
      out[name].sids.push(s.id);
    }
  }
  const { meta } = await c.req("cv_attach", { sid: out.one.sids[0], features: [] });
  if (!meta.transcript) throw new Error(`the daemon reads no transcripts: start it with CLAUDE_CONFIG_DIR=${R}/claude`);
  writeFileSync(KNOWN, JSON.stringify(out));
  c.close();
  return out;
}

/** One more agent in project `ws`, for a case that ends it. */
export async function extra(ws, title) {
  const c = await connect(HOME, { subscribe: true });
  const s = await c.req("session_start", { workspace_id: ws, profile_id: "ask", cols: 110, rows: 36 });
  await waitLog(s.id, 0, (l) => l.up, 8000);
  await c.req("session_rename", { id: s.id, title });
  c.close();
  return s.id;
}
export async function end(sid) {
  const c = await connect(HOME);
  await c.req("session_close", { id: sid }).catch(() => {});
  c.close();
}
/** The daemon stands still while `f` runs. Only ever the one of the test home. */
export async function frozen(f) {
  const { pid } = JSON.parse(readFileSync(join(HOME, "dev-env.json"), "utf8")).daemon;
  process.kill(pid, "SIGSTOP");
  try {
    return await f();
  } finally {
    process.kill(pid, "SIGCONT");
  }
}

// ── the stand-in ──
export const ctl = (sid, o) => appendFileSync(`${R}/ctl/${sid}.jsonl`, JSON.stringify(o) + "\n");
export function logs(sid, from = 0) {
  try {
    return readFileSync(`${R}/log/${sid}.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((l) => l.at >= from);
  } catch {
    return [];
  }
}
export async function waitLog(sid, from, f, ms = 4000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(15)) {
    const hit = logs(sid, from).find(f);
    if (hit) return hit;
  }
  return null;
}
/** What the CLI took as answers since `from`: `[{ card, answer, text }]`. */
export const answers = (sid, from) => logs(sid, from).filter((l) => l.answer !== undefined).map(({ card, answer, text }) => ({ card, answer, ...(text ? { text } : {}) }));
/** An answer that lets something run. */
export const yes = (a) => a.answer === 1 || a.answer === 2 || a.answer === "shift+tab";
export const sentTo = (sid, from) => logs(sid, from).filter((l) => l.submit).map((l) => l.submit);

// ── what it asks ──
let count = Date.now() % 1e6;
const id = () => `toolu_${++count}`;
const NO = "No, and tell Claude what to do differently (esc)";
export function bash(command, extra = {}) {
  const word = command.split(/\s/)[0];
  return { id: id(), tool: { name: "Bash", input: { command, description: "Run it" } }, lines: ["Bash command", "", ...command.split("\n").map((x) => "  " + x), "  Run it", "", "Do you want to proceed?"], options: ["Yes", `Yes, and don't ask again for ${word} commands in /work/app`, NO], ...extra };
}
export function edit(file, a, b, extra = {}) {
  const rule = "╌".repeat(60);
  return { id: id(), tool: { name: "Edit", input: { file_path: file, old_string: a, new_string: b } }, lines: ["Edit file", file, rule, ` 1 - ${a}`, ` 1 + ${b}`, rule, `Do you want to make this edit to ${file.split("/").pop()}?`], options: ["Yes", "Yes, allow all edits during this session (shift+tab)", NO], ...extra };
}
export function plan(md = "# Do it\n\n1. Delete things\n2. Rest") {
  const rule = " " + "╌".repeat(70);
  return { id: id(), tool: { name: "ExitPlanMode", input: { plan: md } }, lines: ["Ready to code?", "", " Here is Claude's plan:", rule, ...md.split("\n").map((x) => "  " + x), rule, "", " Would you like to proceed?", ""], options: ["Yes, and auto-accept edits", "Yes, and manually approve edits", "No, keep planning"] };
}
export function ask(q, options) {
  return { id: id(), tool: { name: "AskUserQuestion", input: { questions: [{ question: q, header: "Pick", multiSelect: false, options: options.map((label) => ({ label, description: `About ${label}` })) }] } }, lines: ["←  ☐ Pick   ✔ Submit  →", "", q, ""], options: [...options, "Type something.", "Chat about this"] };
}
export function other(name, input, head, seen, extra = {}) {
  return { id: id(), tool: { name, input }, lines: [head, "", ...seen.map((x) => "  " + x), "", "Do you want to proceed?"], options: ["Yes", NO], ...extra };
}

// ── the page ──
export async function openApp({ engine = "chromium", dev = "desk", scheme = "dark", ws, before } = {}) {
  const b = await launchBrowser(engine, ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]);
  const errors = [];
  const { ctx, p } = await openPage(b, dev, { errors, scheme });
  p.setDefaultTimeout(5000);
  // WebKit has no pretend microphone: a quiet stream stands in for one.
  if (engine === "webkit")
    await p.addInitScript(() => {
      MediaDevices.prototype.getUserMedia = async () => {
        const a = new AudioContext();
        const [o, g, d] = [a.createOscillator(), a.createGain(), a.createMediaStreamDestination()];
        g.gain.value = 0.05;
        o.connect(g).connect(d);
        o.start();
        return d.stream;
      };
    });
  await before?.(p);
  const i = daemonInfo(HOME);
  const url = `http://127.0.0.1:${PORT}/dev.html#port=${i.port}&token=${i.token}`;
  await p.goto(url);
  await sleep(900);
  await show(p, ws);
  return { b, ctx, p, errors, url };
}
/** The project `ws`, its agents as chat. */
export async function show(p, ws) {
  await p.evaluate((id) => {
    const key = "neuralagent.ui";
    const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
    localStorage.setItem(key, JSON.stringify({ ...cur, state: { ...cur.state, workspace: id, claudeView: true } }));
    localStorage.setItem("na-usage-notice", "1");
  }, ws);
  await p.reload();
  await sleep(1800);
  const chat = p.getByRole("tab", { name: "Chat" }).first();
  if ((await chat.count()) && (await chat.getAttribute("aria-selected")) !== "true") await chat.click().catch(() => {});
  const big = p.getByRole("button", { name: /^Restore size/ }).first();
  if (await big.count()) await big.click().catch(() => {});
  await sleep(400);
}
export const field = (p, i = 0) => p.locator('textarea[aria-label="Message Claude"]:not([data-ws-behind] *)').nth(i);
export const card = (p) => p.locator("[data-ask]:not([aria-hidden=true] *, [data-ws-behind] *)").first();
export const button = (p, name = "Allow") => card(p).getByRole("button", { name, exact: true });
export const cardIn = (p, ms = 4000) => card(p).waitFor({ state: "visible", timeout: ms });
export const cardText = (p) => p.evaluate(() => document.querySelector("[data-ask]:not([aria-hidden=true] *, [data-ws-behind] *)")?.innerText ?? "");
/** Which of `texts` can be read on the card as it stands, without scrolling? All in one look. */
const readNow = (p, texts) =>
  p.evaluate((texts) => {
    const c = document.querySelector("[data-ask]:not([aria-hidden=true] *, [data-ws-behind] *)");
    if (!c) return [];
    return texts.filter((text) => {
      const walk = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) {
        const at = t.data.indexOf(text);
        if (at < 0) continue;
        const r = document.createRange();
        r.setStart(t, at);
        r.setEnd(t, at + text.length);
        const b = r.getBoundingClientRect();
        // Its upper and its lower edge: half a line is not read.
        const hit = (y) => {
          const top = document.elementFromPoint(b.left + 2, y);
          // (The text's own element: a box around it is hit where the line is cut off, too.)
          return !!top && t.parentElement.contains(top);
        };
        if (hit(b.top + b.height * 0.25) && hit(b.bottom - b.height * 0.25)) return true;
      }
      return false;
    });
  }, texts);
export const readable = async (p, text) => (await readNow(p, [text])).length === 1;
/** A wheel's scroll takes its time: until nothing on the card moves any more. */
async function still(p) {
  const at = () => p.evaluate(() => [...document.querySelectorAll("[data-ask] *")].map((e) => e.scrollTop).join());
  for (let was = null, now = await at(), i = 0; was !== now && i < 30; i++) (await sleep(80), (was = now), (now = await at()));
}
/** The card says in words that there is more to read, in words that can be read. */
export const saysMore = (p) =>
  p.evaluate(() => {
    const c = document.querySelector("[data-ask]:not([aria-hidden=true] *, [data-ws-behind] *)");
    return [...(c?.querySelectorAll("*") ?? [])].some((e) => {
      if (e.children.length || !/^(\d+ )?more (lines?|to the right)$/i.test(e.textContent.trim())) return false;
      const b = e.getBoundingClientRect();
      return b.height > 8 && b.top >= 0 && b.bottom <= innerHeight && (getComputedStyle(e).pointerEvents === "none" || c.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)));
    });
  });
/** A button that is there whole and lies in front. */
export const pressable = (p, name) =>
  p.evaluate((name) => {
    const c = document.querySelector("[data-ask]:not([aria-hidden=true] *, [data-ws-behind] *)");
    return [...(c?.querySelectorAll("button") ?? [])].some((b) => {
      if (b.innerText.trim() !== name) return false;
      const r = b.getBoundingClientRect();
      return r.height > 8 && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
  }, name);
/**
 * Reads the card the way a person does: looks, turns the wheel (or swipes) over it, looks again.
 * `lines`: what the request says, each once. Allow may only be there if every one of them could be
 * read that way, and if the card said so when some of them were not on the screen at once.
 */
export async function readWhole(p, lines, name = "Allow") {
  const allow = await pressable(p, name);
  const seen = new Set();
  const see = async () => {
    for (const l of await readNow(p, lines.filter((l) => !seen.has(l)))) seen.add(l);
  };
  await see();
  const first = seen.size;
  const more = await saysMore(p);
  const spots = await p.evaluate(() => {
    const c = document.querySelector("[data-ask]:not([aria-hidden=true] *, [data-ws-behind] *)");
    return [...(c?.querySelectorAll("*") ?? [])].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY + getComputedStyle(e).overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)).map((e) => {
      const r = e.getBoundingClientRect();
      e.scrollTop = 0;
      return [r.left + r.width / 2, r.top + r.height / 2, Math.max(16, r.height * 0.6), e.scrollHeight];
    });
  });
  // (Back at the top: a card that was scrolled before shows its start only now.)
  await see();
  for (const [x, y, step, all] of spots) {
    if (seen.size === lines.length) break;
    await p.mouse.move(x, y);
    for (let i = 0; i < Math.min(40, all / step + 1) && seen.size < lines.length; i++) {
      await p.mouse.wheel(0, step);
      await still(p);
      await see();
    }
  }
  return { allow, more, first, missing: lines.filter((l) => !seen.has(l)) };
}
export const toast = (p) => p.evaluate(() => [...document.querySelectorAll('[class*="toast"]')].map((e) => e.innerText).filter(Boolean)[0]?.slice(0, 120) ?? "");

/** A quiet session again: nothing asked, nothing queued, an empty field with the keys. */
export async function fresh(p, sid, { busy = true, focus = true } = {}) {
  const t = Date.now();
  ctl(sid, { op: "reset" });
  await waitLog(sid, t, (l) => l.reset);
  await p.waitForFunction(() => !document.querySelector("[data-ask]"), null, { timeout: 6000 }).catch(() => {});
  if (busy) ctl(sid, { op: "busy" });
  await sleep(700);
  if ((await field(p).count()) && focus) {
    await field(p).fill("");
    await field(p).focus();
  }
  // A press of the case before must not count against this one.
  await sleep(500);
}

/** The key that answers a card on this keyboard. */
export let MOD = "Control+Enter";
export const setKeys = (mac) => void (MOD = mac ? "Meta+Enter" : "Control+Enter");
