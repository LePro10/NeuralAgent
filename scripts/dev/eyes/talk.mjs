// Writes into an agent's transcript on the stage, as the CLI would: words, steps, pictures, subagents.
//   const w = writer(e, "long"); w.say("Hello"); const id = w.call("Bash", { command: "ls" }); w.result(id, "a\nb");
// `e` is the window (attach() in ../eyes.mjs), the agent one of the stage's keys (stage.mjs) or an id.
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { sleep } from "../lib.mjs";
import { writeFixture } from "../subagent-fixture.mjs";

let n = Date.now() % 1e9;

export function writer(e, agent) {
  const sid = JSON.parse(readFileSync(join(e.home, "stage.json"), "utf8")).S[agent] ?? agent;
  const cli = `${e.home}-cli`;
  const line = (o) => appendFileSync(`${cli}/claude/projects/ask/${sid}.jsonl`, `${JSON.stringify({ timestamp: new Date().toISOString(), sessionId: sid, uuid: `talk-${++n}`, ...o })}\n`);
  const ctl = (o) => appendFileSync(`${cli}/ctl/${sid}.jsonl`, `${JSON.stringify(o)}\n`);
  const said = (content) => line({ type: "assistant", message: { id: `t${n}`, role: "assistant", model: "claude-opus-5-5", content, usage: { input_tokens: 1200, output_tokens: 300 } } });
  const w = {
    sid,
    line,
    ctl,
    user: (content, extra) => line({ type: "user", message: { role: "user", content }, ...extra }),
    say: (text) => said([{ type: "text", text }]),
    think: (text) => said([{ type: "thinking", thinking: text }]),
    call(name, input) {
      const id = `toolu_talk_${++n}`;
      said([{ type: "tool_use", id, name, input }]);
      return id;
    },
    result: (id, content, extra = {}) => {
      const { error, ...rest } = extra;
      line({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content, ...(error ? { is_error: true } : {}) }] }, ...rest });
    },
    /** A call and its result. */
    ran: (command, out = "ok", extra) => w.result(w.call("Bash", { command, description: command }), out, extra),
    /** Claude looks at a picture. */
    picture: (path, png, extra) => w.result(w.call("Read", { file_path: path }), [{ type: "image", source: { type: "base64", media_type: "image/png", data: png.toString("base64") } }], extra),
    /** A command that runs on in the background; returns the file it writes to. */
    background(command, out = "") {
      const task = `b${(++n).toString(36)}`;
      const file = `${cli}/claude/tasks/${task}.output`;
      mkdirSync(`${cli}/claude/tasks`, { recursive: true });
      writeFileSync(file, out);
      w.result(w.call("Bash", { command, description: command, run_in_background: true }), `Command running in background with ID: ${task}. Output is being written to: ${file}`, { toolUseResult: { stdout: "", stderr: "", backgroundTaskId: task } });
      return file;
    },
    /** A turn full of subagents, a shell and a monitor (subagent-fixture.mjs), with the subagents' own transcripts. */
    agents() {
      const dir = mkdtempSync("/tmp/na-eyes-talk-");
      const { main } = writeFixture(dir);
      cpSync(`${dir}/subagents-demo`, `${cli}/claude/projects/ask/${sid}`, { recursive: true });
      for (const l of readFileSync(main, "utf8").trim().split("\n")) w.line({ ...JSON.parse(l), sessionId: sid });
      rmSync(dir, { recursive: true });
    },
    plan: (md, said = "User has approved your plan. You can now start coding.") => w.result(w.call("ExitPlanMode", { plan: md }), said),
    /** Another agent writes to this one. */
    peer: (name, text) => w.user(text, { isMeta: true, origin: { kind: "peer", name, from: name } }),
    /** The agent works, until `rest()`. */
    async busy() {
      ctl({ op: "busy" });
      await sleep(700);
    },
    async rest() {
      ctl({ op: "reset" });
      await sleep(600);
    },
  };
  return w;
}

/** A PNG of `w` × `h`; `at(x, y)` gives `[r, g, b, a]`. */
export function png(w, h, at = (x, y) => [40 + ((x * 180) / w) | 0, 90 + ((y * 120) / h) | 0, 170, 255]) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(at(x, y), y * (w * 4 + 1) + 1 + x * 4);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

// ── looking at a chat (checks/chat.mjs, steps.mjs, pictures.mjs) ──

/**
 * Page code for `t.frames` and `e.js`, before a `return`: `S` is what scrolls in the chat on screen (the
 * layer over it, when there is one), `all(css, text)` its elements, `topOf(css, text)` where the last of
 * them stands, `end` how far the view is from the end
 * (there are always up to two pixels more, readingPlace.ts).
 */
export const LOOK = `
const S = [...document.querySelectorAll(".cc-scroll")].filter((x) => x.offsetHeight && !x.closest("[inert]") && x.checkVisibility({ visibilityProperty: true })).at(-1);
if (!S) return null;
const all = (css, text) => [...S.querySelectorAll(css)].filter((x) => !text || x.innerText.includes(text));
const topOf = (css, text) => all(css, text).at(-1)?.getBoundingClientRect().top ?? null;
const end = S.scrollHeight - S.clientHeight - S.scrollTop - 2;
`;
/** A row that opens: a step, a fold, a subagent. */
export const ROW = "button.fg-tool-step__row, .fg-cc-subagent__row, .fg-agent-msg__thinking-toggle, button[aria-expanded]";

/** All the same, give or take what the screen rounds. */
export const still = (v) => v.length > 3 && Math.max(...v) - Math.min(...v) < 1;
/**
 * The largest part of one movement (px over `least`) that a single frame took: 1 is a jump. `v`: [place, time] per frame.
 * (The compositor draws a glide by the clock and goes on while the page is busy, so a look after 60 ms rightly
 * finds most of the way done, and one after 100 ms says nothing: pixels per frame are no measure.)
 */
export const leap = (v, least = 24) => {
  let most = 0;
  let [from, big] = [v[0][0], 0];
  for (let i = 1; i < v.length; i++) {
    const [y, at] = v[i];
    if (at - v[i - 1][1] < 100) big = Math.max(big, Math.abs(y - v[i - 1][0]));
    if (i < v.length - 1 && Math.abs(v[i + 1][0] - y) > 0.05) continue;
    if (Math.abs(y - from) > least) most = Math.max(most, big / Math.abs(y - from));
    [from, big] = [y, 0];
  }
  return most;
};
/** Only ever up (or still). */
export const rises = (v) => v.every((y, i) => !i || y - v[i - 1] < 1);
/** A way as a list, each place once. */
export const way = (v) => v.map((y) => Math.round(y * 10) / 10).filter((y, i, l) => !i || y !== l[i - 1]).join(", ");

/** Shows the chat of a workspace at its end; its writer. */
export async function chat(e, t, place = "landing-site", agent = "long") {
  await e.click(place);
  const w = writer(e, agent);
  const at = () => e.js(`${LOOK} return S.closest(".na-pane, .cc-view") ? Math.round(end) : null`);
  await t.until(async () => (await at()) !== null, "the chat is not on screen");
  if ((await at()) > 1) await e.js(`${LOOK} S.closest(".cc-scroll-box").querySelector(".cc-jump")?.click(); return true`);
  await t.until(async () => (await at()) <= 1, "the chat is not at its end");
  await sleep(450);
  return w;
}

/** Waits until these words are in the chat and have come to rest. */
export async function there(e, t, words) {
  await t.until(() => e.js(`${LOOK} return S.innerText.includes(${JSON.stringify(words)})`), `"${words}" did not come`, 8000);
  await sleep(500);
}

/** Clicks the last element like that in the chat, where it is. */
export async function press(e, css, text, o = {}) {
  const p = await e.js(`${LOOK} const el = all(${JSON.stringify(css)}, ${JSON.stringify(text)}).at(-1); if (!el) return null; const r = el.getBoundingClientRect(); return [r.left + Math.min(60, r.width / 2), r.top + Math.min(14, r.height / 2)]`);
  if (!p) throw new Error(`nothing like ${css} "${text ?? ""}" in the chat`);
  await e.cmd({ cmd: "mouse", type: "click", x: p[0], y: p[1], count: 1, button: "left", ...o });
}

/** The reader scrolls (a wheel over the chat) until the element stands at `y`. */
export async function scrollTo(e, css, text, y = 300) {
  const wheel = async (dy) => {
    await e.cmd({ cmd: "scroll", ...(await e.js(`${LOOK} const r = S.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }`)), dy, momentum: true });
    await sleep(500);
  };
  await wheel(-120);
  // (Rows far above the end are drawn as one gets near them.)
  for (let i = 0; i < 12 && (await e.js(`${LOOK} return topOf(${JSON.stringify(css)}, ${JSON.stringify(text)})`)) === null; i++) await wheel(-600);
  await e.js(`${LOOK} S.scrollTop += topOf(${JSON.stringify(css)}, ${JSON.stringify(text)}) - ${y}; return true`);
  await sleep(300);
}
