#!/usr/bin/env node
// Stand-in for the Claude CLI: draws its dialogs like the real one, fires the real hooks, and
// writes down every key it gets, so a check can say what an act in the app really did. Driven by
// lines in $NA_ASK/ctl/<session>.jsonl, logs to $NA_ASK/log/<session>.jsonl (kit.mjs).
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";

const R = process.env.NA_ASK;
const sid = process.env.NEURALAGENT_SESSION;
const cfg = process.env.CLAUDE_CONFIG_DIR;
for (const d of [`${R}/ctl`, `${R}/log`, `${cfg}/projects/ask`]) mkdirSync(d, { recursive: true });
const ctl = `${R}/ctl/${sid}.jsonl`;
const transcript = `${cfg}/projects/ask/${sid}.jsonl`;
for (const f of [ctl, transcript]) if (!existsSync(f)) writeFileSync(f, "");
const log = (o) => appendFileSync(`${R}/log/${sid}.jsonl`, JSON.stringify({ at: Date.now(), ...o }) + "\n");
let n = 0;
const line = (o) => appendFileSync(transcript, JSON.stringify({ timestamp: new Date().toISOString(), sessionId: sid, uuid: `x${sid}-${process.pid}-${++n}`, ...o }) + "\n");
const hook = (ev, payload = {}) =>
  new Promise((r) => {
    const c = spawn(process.env.NA_ASK_BIN, ["hook", ev], { stdio: ["pipe", "ignore", "ignore"] });
    c.on("exit", r);
    c.stdin.on("error", () => {});
    c.stdin.end(JSON.stringify({ session_id: sid, transcript_path: transcript, ...payload }));
  });

let busy = false, card = null, field = "", queue = [], sec = 0, mode = "default", hl = 0, cards = [], gap = 150, own = null;
const RULE = "─".repeat(96);
const FOOT = { default: "  ? for shortcuts", acceptEdits: "  ⏵⏵ accept edits on (shift+tab to cycle)", plan: "  ⏸ plan mode on (shift+tab to cycle)" };
/** How long it stands still at the next key (a busy machine, a slow hook). */
let stall = 0;
/** A long option goes on in the next row, under its first word. */
const wrapped = (t) => {
  const w = Math.max(20, (process.stdout.columns || 100) - 8);
  const rows = [""];
  for (const x of t.split(" ")) {
    if (rows.at(-1) && rows.at(-1).length + x.length + 1 > w) rows.push(x);
    else rows[rows.length - 1] += (rows.at(-1) ? " " : "") + x;
  }
  return rows.join("\n     ");
};
/** Options with a text field of their own. */
const FREE = /^(Type something|Tell Claude what to change)/;
function draw() {
  const l = card
    ? [...card.lines.flatMap((x) => String(x).split("\n")).slice(-26), ...card.options.map((o, i) => `${i === hl ? "❯" : " "} ${i + 1}. ${own !== null && i === hl && own ? own : wrapped(o)}`), "", "Esc to cancel"]
    : ["", busy ? `✻ Pondering… (${sec}s · esc to interrupt)` : "", ...queue.map((q) => "  > " + q.split("\n")[0]), RULE, "❯ " + field.split("\n").join("\n  "), RULE, FOOT[mode]];
  process.stdout.write("\x1b[2J\x1b[H" + l.join("\n").split("\n").join("\r\n"));
}
setInterval(() => busy && !card && (sec++, draw()), 700);

const usage = { input_tokens: 1, output_tokens: 1 };
const said = (content) => line({ type: "assistant", message: { id: `m${++n}`, role: "assistant", model: "claude-opus-5-5", content, usage } });
const user = (content) => line({ type: "user", message: { role: "user", content } });
/** Calls without a result yet. */
const calls = new Set();
const call = (c) => (calls.add(c.id), said([{ type: "tool_use", id: c.id, name: c.tool.name, input: c.tool.input }]));
const result = (id, content) => (calls.delete(id), user([{ type: "tool_result", tool_use_id: id, content }]));
async function next() {
  const c = cards.shift();
  if (!c) return;
  hl = 0;
  own = null;
  if (c.tool) call(c);
  if (c.hook !== false && c.tool && !["AskUserQuestion", "ExitPlanMode"].includes(c.tool.name)) await hook("PermissionRequest", { tool_name: c.tool.name, tool_input: c.tool.input, tool_use_id: c.id, ...c.hookExtra });
  card = c;
  log({ shown: c.id });
  draw();
}
function answered(what, how, text) {
  const c = card;
  log({ answer: what, card: c.id, how, ...(text ? { text } : {}) });
  card = null;
  own = null;
  draw();
  if (c.tool) result(c.id, "ok");
  if (cards.length) setTimeout(next, gap);
}
function submit() {
  const t = field;
  field = "";
  if (t.trim()) {
    log({ submit: t, busy });
    if (busy) (queue.push(t), line({ type: "queue-operation", operation: "enqueue", content: t }));
    else user(t);
  }
  draw();
}
function key(k) {
  if (card) {
    if (own !== null) {
      if (k === "\r") return own.trim() ? answered(hl + 1, "words", own) : undefined;
      if (k === "\x1b") return answered("esc", "esc");
      if (k.length === 1 && k >= " ") own += k;
      return draw();
    }
    if (/^[1-9]$/.test(k) && Number(k) <= card.options.length) {
      if (FREE.test(card.options[Number(k) - 1])) return (hl = Number(k) - 1), (own = ""), draw();
      return answered(Number(k), "digit");
    }
    if (k === "\r") return answered(hl + 1, "ENTER");
    if (k === "\x1b") return answered("esc", "esc");
    if (k === "\x1b[Z") return answered("shift+tab", "SHIFTTAB");
    if (k === "\x1b[A") return (hl = Math.max(0, hl - 1)), draw();
    if (k === "\x1b[B") return (hl = Math.min(card.options.length - 1, hl + 1)), draw();
    return log({ lost: k });
  }
  if (k === "\r") return submit();
  if (k === "\x1b[Z") return (mode = { default: "acceptEdits", acceptEdits: "plan", plan: "default" }[mode]), log({ mode }), draw();
  if (k === "\x15") return (field = field.includes("\n") ? field.slice(0, field.lastIndexOf("\n")) : ""), draw();
  if (k === "\x1b[A") {
    if (queue.length) {
      field = queue.join("\n");
      // (One line for each, as the real one writes them.)
      for (const q of queue) line({ type: "queue-operation", operation: "popAll", content: q });
      queue = [];
      log({ pulled: field });
    }
    return draw();
  }
  if (k === "\x1b") return log({ interrupt: true });
  if ((k.length === 1 && k >= " ") || k === "\n") return (field += k), draw();
}
let acc = "";
let pasting = false;
function feed(s) {
  if (stall && card) (Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, stall), (stall = 0));
  log({ raw: s.slice(0, 300), menu: card?.id });
  acc += s;
  while (acc) {
    if (pasting || acc.startsWith("\x1b[200~")) {
      if (!pasting) acc = acc.slice(6);
      pasting = true;
      const e = acc.indexOf("\x1b[201~");
      if (e < 0) return;
      const t = acc.slice(0, e);
      acc = acc.slice(e + 6);
      pasting = false;
      if (card && own === null) log({ lost: t.slice(0, 200) });
      else if (card) own += t;
      else field += t;
      draw();
      continue;
    }
    const m = /^\x1b\[[0-9;?]*[A-Za-z]/.exec(acc) || /^[\s\S]/u.exec(acc);
    acc = acc.slice(m[0].length);
    key(m[0]);
  }
}
process.stdin.setRawMode?.(true);
process.stdin.setEncoding("utf8");
process.stdin.on("data", feed);
process.stdout.on("resize", draw);

const ops = {
  busy: async () => ((busy = true), (sec = 0), user("Go on with the work"), draw(), await hook("UserPromptSubmit", { prompt: "go" }), said([{ type: "text", text: "Working on it." }])),
  cards: async (o) => ((cards = o.cards), (gap = o.gap ?? 150), card || (await next())),
  // A call that waits behind the dialog, or was left over by a killed session.
  call: async (o) => call(o),
  stall: async (o) => (stall = o.ms),
  hook: async (o) => hook(o.event, o.payload),
  reset: async () => {
    for (const q of queue) line({ type: "queue-operation", operation: "popAll", content: q });
    if (field) log({ left: field });
    for (const id of calls) result(id, "[Request interrupted by user]");
    (card = null), (own = null), (cards = []), (field = ""), (queue = []), (busy = false), (mode = "default");
    draw();
    await hook("Stop", {});
    log({ reset: 1 });
  },
  exit: async () => process.exit(0),
};
// (Started again with its daemon: what it was told before is done.)
let read = existsSync(`${R}/log/${sid}.jsonl`) ? readFileSync(ctl, "utf8").split("\n").length - 1 : 0;
let chain = Promise.resolve();
setInterval(() => {
  const l = readFileSync(ctl, "utf8").split("\n").slice(0, -1);
  for (; read < l.length; read++) {
    const o = JSON.parse(l[read]);
    chain = chain.then(() => ops[o.op](o)).catch((e) => log({ err: String(e) }));
  }
}, 15);
draw();
hook("Notification", {}).then(() => hook("SessionStart", {}));
said([{ type: "text", text: "Hello. I am ready." }]);
log({ up: 1 });
