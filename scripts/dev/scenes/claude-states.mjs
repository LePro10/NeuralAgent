// The Claude chat view in every live state, so a redesign can be judged with moving data.
// States (scene args; no arg = all, one screenshot per state, `stream` takes three):
//   done        finished conversation: prompts, markdown (table, code), Read/Grep/Bash, Edit diff, TodoWrite
//   stream      turn in progress: busy + spinner line (meta.activity), text growing block by block,
//               then a Bash tool_use without result (running step); 3 shots ~1 s apart
//   permission  waiting + PermissionRequest hook (tool_name/tool_input/tool_use_id) + menu on screen: Bash, then Edit
//   question    AskUserQuestion (2 questions) + the dialog the CLI prints (CvPrompt.kind = question)
//   plan        ExitPlanMode with a markdown plan + the 3-option approval menu
//   error       a turn that ended with a rate-limit error block (StopFailure)
//   queue       statusline feed (model, effort, context %, cost, lines, PR), mode footer, queued
//               messages (queue-operation lines), todos, a busy turn
//   subagents   two running subagents + a background shell + monitor (scripts/dev/subagent-fixture.mjs)
//
// Run (own environment; the daemon must read transcripts from a Claude config dir under /tmp):
//   CLAUDE_CONFIG_DIR=/tmp/na-rd-fix-claude node scripts/dev/env.mjs up --home /tmp/na-rd-fix --port 1471 --seed
//   CLAUDE_CONFIG_DIR=/tmp/na-rd-fix-claude node scripts/dev/shot.mjs claude-states [state …] \
//       --home /tmp/na-rd-fix --port 1471 --devices small,desk --schemes dark
//   node scripts/dev/env.mjs down --home /tmp/na-rd-fix
// Shots: research-local/shots/claude-states-<device>-<scheme>-<state>.png (--out to change).
//
// `play` also plays the interactions and takes a frame of each (files `…-play-*.png`): type and
// send, the mode / model / context pickers, the `/` menu with a search, an `@` mention, the plus
// tray (done); scroll up while the text streams and come back (stream, desktop); Allow, then a
// typed reason that denies (permission); pick an option and submit (question); keep planning
// with typed feedback (plan). The stand-in shell cannot react to keys, so a frame shows what the
// app does, not what the CLI answers.
//   ... claude-states done stream permission question plan play --devices small,desk --schemes dark
//
// Keep one state on screen for a manual look: `hold=60` waits 60 s in the LAST state named while
// the data keeps moving (stream keeps appending text, subagents keep stepping, the spinner counts).
// The scene prints the dev URL (token left out: take it from <home>/dev-env.json / daemon info),
// open it in a browser, workspace "product-docs", Chat tab (a fresh browser needs the localStorage
// flag of openChatView() once: `neuralagent.ui` state.claudeView=true + workspace id from <home>/seed.json):
//   ... claude-states stream hold=120 --devices desk --schemes dark
// `--devices desk` only: the hold runs once per device/scheme combination.
//
// How it feeds the daemon (no real CLI): the transcript is a JSONL under
// <CLAUDE_CONFIG_DIR>/projects/na-states/ (removed at the end), hooks are `neuralagentd hook <Event>`
// typed into the stand-in shell of session "Rewrite the README intro" (payload from a file, so no
// quoting), the CLI's screen (spinner, menu, footer) is plain text `cat`-ed onto that terminal.
// Daemon limits found while building this: see research-local/redesign/claude-states-notes.md.
import { appendFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { daemonBin } from "../lib.mjs";
import { SPINNER } from "../seed.mjs";
import { live as subLive, writeFixture } from "../subagent-fixture.mjs";

// ───────────── UI-DEPENDENT: how the chat view is opened ─────────────
// Today: localStorage flag `neuralagent.ui` state.claudeView=true + the workspace id, reload,
// phone: tap the agent in the inbox, then the "Chat" tab. Adapt ONLY this function when the
// redesign changes how the Claude view is reached; everything else talks to the daemon.
async function openChatView({ p, tap, sleep, phone, workspaceId }) {
  await p.evaluate(
    ([id]) => {
      const key = "neuralagent.ui";
      const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
      cur.state = { ...cur.state, workspace: id, claudeView: true };
      localStorage.setItem(key, JSON.stringify(cur));
      // The one-time usage-statistics toast would sit over the composer in every shot.
      localStorage.setItem("na-usage-notice", "1");
    },
    [workspaceId],
  );
  await p.reload();
  await sleep(3000);
  if (phone) {
    // The phone starts where it was left (often Projects): the agent's row is on the Agents tab
    // (components/agents/rows.tsx).
    await tap(p.locator(".fg-tabbar__item").filter({ hasText: "Agents" }).first()).catch(() => {});
    await sleep(900);
    await tap(p.locator(".na-agent-row__open").filter({ hasText: "Rewrite the README intro" }).first()).catch(() => {});
    await sleep(2000);
  }
  const chat = p.getByRole("tab", { name: "Chat" }).first();
  if (await chat.count()) await chat.click().catch(() => {});
  await sleep(2500);
  if (!(await p.locator(".cc-body").count())) throw new Error("the chat did not open (openChatView)");
}
// Scroll the transcript to its end (UI-dependent selector, `.cc-scroll` today).
const scrollEnd = (p) => p.locator(".cc-scroll").first().evaluate((el) => el.scrollTo(0, el.scrollHeight)).catch(() => {});
// ───────────── end of UI-dependent part ─────────────

const SCRATCH = join(tmpdir(), "na-states");
/** The states that stay working (a turn runs to the end of the state). */
const WORKING = new Set(["stream", "queue"]);
const STATES = ["done", "stream", "permission", "question", "plan", "error", "queue", "subagents"];

// ---- transcript builders (Claude Code JSONL) ----
function builder() {
  let t = Date.now() - 6 * 60_000;
  let n = 0;
  const ts = (dt = 5000) => new Date((t += dt)).toISOString();
  const id = () => ++n;
  const usage = { input_tokens: 12, cache_creation_input_tokens: 400, cache_read_input_tokens: 24000, output_tokens: 180 };
  return {
    ts,
    user: (text) => ({ type: "user", uuid: `u${id()}`, timestamp: ts(), message: { role: "user", content: text } }),
    // Blocks with the same `mid` extend one assistant message, like the CLI writes them.
    asst: (content, mid = `m${id()}`) => ({ type: "assistant", uuid: `a${id()}`, timestamp: ts(2000), message: { id: mid, role: "assistant", model: "claude-opus-5-5", content, usage } }),
    res: (tool, content, extra = {}) => ({ type: "user", uuid: `r${id()}`, timestamp: ts(2000), message: { role: "user", content: [{ type: "tool_result", tool_use_id: tool, content }] }, ...extra }),
  };
}
const write = (path, lines) => writeFileSync(path, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
const append = (path, line) => appendFileSync(path, JSON.stringify(line) + "\n");

const MD = [
  "The form loses its state because `useForm` is created **inside** the render of `Settings`, so every keystroke builds a new store.",
  "",
  "## What changes",
  "",
  "1. Lift the store into a module-level `createFormStore()`.",
  "2. Keep `reset()` for the Cancel button.",
  "3. Add a test that types three letters and expects all three.",
  "",
  "| File | Change |",
  "| --- | --- |",
  "| `src/form.ts` | store moves out of the component |",
  "| `src/form.test.ts` | new test |",
  "",
  "```ts",
  'export const formStore = createFormStore({ name: "", email: "" });',
  "",
  "export function useForm() {",
  "  return useStore(formStore);",
  "}",
  "```",
  "",
  "> The old hook stays exported for one release so nothing else breaks.",
].join("\n");
const EDIT = { file_path: "/work/app/src/form.ts", old_string: "export function useForm() {\n  const store = createFormStore();\n  return useStore(store);\n}", new_string: 'export const formStore = createFormStore({ name: "", email: "" });\n\nexport function useForm() {\n  return useStore(formStore);\n}' };
const TODOS = [
  { content: "Find why the form loses state", status: "completed", activeForm: "Finding why the form loses state" },
  { content: "Move the store out of the component", status: "completed", activeForm: "Moving the store" },
  { content: "Add a test for typed text", status: "in_progress", activeForm: "Adding a test for typed text" },
  { content: "Run the whole suite", status: "pending", activeForm: "Running the whole suite" },
];

function doneLines(b) {
  return [
    b.user("The settings form forgets what I typed after every letter. Can you find out why and fix it?"),
    b.asst([{ type: "text", text: "Let me look at the form code first." }, { type: "tool_use", id: "t1", name: "Read", input: { file_path: "/work/app/src/form.ts" } }, { type: "tool_use", id: "t2", name: "Grep", input: { pattern: "useForm\\(", path: "src" } }]),
    b.res("t1", "     1\texport function useForm() {\n     2\t  const store = createFormStore();\n     3\t  return useStore(store);\n     4\t}\n"),
    b.res("t2", "src/Settings.tsx:14:  const form = useForm();\nsrc/Profile.tsx:9:  const form = useForm();"),
    b.asst([{ type: "tool_use", id: "t3", name: "Bash", input: { command: "pnpm test src/form", description: "Run the form tests" } }]),
    b.res("t3", "✓ form keeps defaults (3 ms)\n✗ form keeps typed text (12 ms)\n\n1 failed, 1 passed"),
    b.asst([{ type: "text", text: MD }]),
    b.asst([{ type: "tool_use", id: "t4", name: "Edit", input: EDIT }]),
    b.res("t4", "The file /work/app/src/form.ts has been updated."),
    b.asst([{ type: "tool_use", id: "t5", name: "TodoWrite", input: { todos: TODOS } }]),
    b.res("t5", "Todos have been modified successfully."),
    b.asst([{ type: "text", text: "Fixed: the store now lives outside the component, so typing keeps every letter. The test comes next." }]),
  ];
}

// ---- the CLI's screen (plain text, <= 98 columns) ----
const RULE = "─".repeat(96);
const INPUT = [RULE, "❯ ", RULE];
const footer = (mode) => ({ default: "  ? for shortcuts", acceptEdits: "  ⏵⏵ accept edits on (shift+tab to cycle)", plan: "  ⏸ plan mode on (shift+tab to cycle)" })[mode];
const box = (lines) => {
  const w = 76;
  return ["╭" + "─".repeat(w) + "╮", ...lines.map((l) => "│ " + l.padEnd(w - 1) + "│"), "╰" + "─".repeat(w) + "╯"];
};
const spinner = (s) => `✻ Pondering… (${s}s · esc to interrupt)`;
const SCREENS = {
  idle: (mode = "default") => ["✻ Baked for 14s", "", ...INPUT, footer(mode)],
  working: (s, mode = "acceptEdits", tail = []) => ["", ...tail, "", spinner(s), "", ...INPUT, footer(mode)],
  bash: box(["Bash command", "", "  pnpm --filter checkout test -- payment.test.ts", "  Run the payment tests", "", "Do you want to proceed?", "❯ 1. Yes", "  2. Yes, and don't ask again for pnpm commands in /work/app", "  3. No, and tell Claude what to do differently (esc)"]),
  edit: [
    "╭" + "─".repeat(76) + "╮",
    "│ Edit file".padEnd(77) + "│",
    "│ src/form.test.ts".padEnd(77) + "│",
    "│ " + "╌".repeat(60).padEnd(75) + "│",
    "│ " + " 12 - const form = useForm();".padEnd(75) + "│",
    "│ " + " 12 + const form = useForm(formStore);".padEnd(75) + "│",
    "│ " + "╌".repeat(60).padEnd(75) + "│",
    "│ Do you want to make this edit to form.test.ts?".padEnd(77) + "│",
    "│ ❯ 1. Yes".padEnd(77) + "│",
    "│   2. Yes, allow all edits during this session (shift+tab)".padEnd(77) + "│",
    "│   3. No, and tell Claude what to do differently (esc)".padEnd(77) + "│",
    "╰" + "─".repeat(76) + "╯",
  ],
  question: [
    "←  ☐ Library   ☐ Scope   ✔ Submit  →",
    "",
    "Which date library should the form use?",
    "",
    "❯ 1. date-fns",
    "     Small, tree-shakable, no wrapper objects",
    "  2. Luxon",
    "     Good time zone support, bigger bundle",
    "  3. Type something.",
    "  4. Chat about this",
    "",
    "Enter to select · Tab/Arrow keys to navigate · Esc to cancel",
  ],
  plan: [
    "Ready to code?",
    "",
    " Here is Claude's plan:",
    " " + "╌".repeat(70),
    "  Move the form store out of the component",
    "   1. Create createFormStore() at module level",
    "   2. Switch Settings and Profile to useStore(formStore)",
    "   3. Add a test that types three letters",
    " " + "╌".repeat(70),
    "",
    " Would you like to proceed?",
    "",
    " ❯ 1. Yes, and auto-accept edits",
    "   2. Yes, and manually approve edits",
    "   3. No, keep planning",
  ],
};
const PLAN_MD = "# Move the form store out of the component\n\n## Steps\n\n1. Create `createFormStore()` at module level in `src/form.ts`.\n2. Switch `Settings` and `Profile` to `useStore(formStore)`.\n3. Add a test that types three letters and expects all three.\n\n## Risks\n\n- The old hook stays exported for one release.\n- Tests share one store: call `reset()` in `beforeEach`.\n\n| File | Change |\n| --- | --- |\n| `src/form.ts` | store at module level |\n| `src/form.test.ts` | new test |";

const STATUSLINE = {
  model: { id: "claude-opus-5-5", display_name: "Opus 5.5" },
  effort: { level: "high" },
  context_window: { context_window_size: 200000, used_percentage: 62.5, current_usage: { input_tokens: 40, cache_read_input_tokens: 118000, cache_creation_input_tokens: 6900 } },
  cost: { total_cost_usd: 3.27, total_duration_ms: 1_284_000, total_api_duration_ms: 412_000, total_lines_added: 142, total_lines_removed: 37 },
  thinking: { enabled: true },
  version: "2.1.320",
  session_name: "form-state-fix",
  pr: { number: 218, url: "https://example.com/pr/218", review_state: "approved" },
};

export default async function scene(ctx) {
  const { p, shot, sleep, phone, home, req, args } = ctx;
  const cfg = process.env.CLAUDE_CONFIG_DIR;
  if (!cfg) throw new Error("set CLAUDE_CONFIG_DIR (the daemon's too), e.g. /tmp/na-rd-fix-claude");
  const { W, S } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  const sid = S.docs;
  const want = args.filter((a) => STATES.includes(a));
  const hold = Number((args.find((a) => a.startsWith("hold=")) ?? "hold=0").slice(5)) || 0;
  const states = want.length ? want : STATES;
  const dir = join(cfg, "projects", "na-states");
  mkdirSync(dir, { recursive: true });
  mkdirSync(SCRATCH, { recursive: true });
  const log = (...a) => console.log("claude-states:", ...a);
  let seq = 0;

  // ---- UI-DEPENDENT: the interactions of `play` (selectors follow the chat's markup) ----
  const play = args.includes("play");
  const { tap } = ctx;
  const field = () => p.locator('textarea[aria-label="Message Claude"]').first();
  const button = (name) => p.getByRole("button", { name }).first();
  const frame = async (name, wait = 700) => {
    await sleep(wait);
    await shot(`play-${name}`);
  };
  const typeIn = async (text) => {
    await field().click();
    await p.keyboard.type(text, { delay: 20 });
  };
  const clearField = async () => {
    await field().fill("").catch(() => {});
    await sleep(200);
  };
  // What a played answer typed into the stand-in shell must not glue onto the next command.
  const cleanShell = async () => {
    await req("term_write", { sid, data: "\x03" });
    await sleep(400);
  };
  // Desktop: a second pane next to the chat. The new pane takes the focus, so the chat is the
  // unfocused one (no composer, one quiet line, or the ask when one is open); then the window
  // shrinks until the chat's pane is about 320 px wide, and a click gives it the keyboard back.
  // Extra panes close again: only empty ones, from the last (their button is "Close"; the chat's
  // own says "Stop and close" and is never pressed here). A pane shows its controls once focused.
  const closeExtra = async () => {
    for (let i = 0; i < 8; i++) {
      const panes = p.locator(".na-pane");
      const n = await panes.count();
      if (n <= 1) break;
      const last = panes.nth(n - 1);
      if (await last.locator(".cc-view").count()) break;
      const bb = await last.boundingBox();
      await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height - 30);
      await sleep(300);
      const x = last.locator(".na-pane__actions").getByRole("button", { name: "Close", exact: true });
      if (!(await x.count())) break;
      await x.click({ force: true }).catch((e) => log("close pane:", e.message.split("\n")[0]));
      await sleep(600);
    }
  };
  const chatPane = () => p.locator(".na-pane").filter({ has: p.locator(".cc-view") }).first();
  const focusChat = async () => {
    const bb = await p.locator(".cc-view").first().boundingBox();
    await p.mouse.click(bb.x + Math.min(40, bb.width / 2), bb.y + 60);
    await sleep(600);
  };
  // Splits the chat's pane: its head button, or "More" when the pane is too narrow for it.
  const splitRight = async () => {
    await focusChat();
    const head = chatPane().locator(".na-pane__actions");
    const direct = head.getByRole("button", { name: "Split right", exact: true });
    if (await direct.count()) return tap(direct);
    await tap(head.getByRole("button", { name: "More", exact: true }));
    await sleep(500);
    await tap(p.getByRole("menuitem", { name: /^Split right/ }).first());
  };
  const twoPanes = async (name) => {
    if (phone) return;
    const full = p.viewportSize();
    const width = () => p.locator(".cc-view").first().evaluate((el) => Math.round(el.getBoundingClientRect().width));
    const inChat = () => p.evaluate(() => !!document.activeElement?.closest(".cc-view, .fg-agent-composer"));
    await closeExtra();
    await splitRight();
    await sleep(900);
    log(`${name}: unfocused pane ${await width()} px, composer ${await field().count()}, quiet line ${await p.locator(".cc-quiet").count()}, keyboard in the chat ${await inChat()}`);
    await frame(`${name}-unfocused`);
    // Split the chat's own pane once more: about 290 px; then widen the window to 320.
    await splitRight();
    await sleep(900);
    await p.setViewportSize({ width: full.width + 4 * (320 - (await width())), height: full.height });
    await sleep(800);
    log(`${name}: narrow pane ${await width()} px, composer ${await field().count()}, quiet line ${await p.locator(".cc-quiet").count()}`);
    await frame(`${name}-unfocused-narrow`);
    await focusChat();
    log(`${name}: focused, composer ${await field().count()}, quiet line ${await p.locator(".cc-quiet").count()}`);
    await frame(`${name}-focused-narrow`);
    await tap(button(/^Permission mode/)).catch(() => {});
    await frame(`${name}-narrow-mode`);
    await p.keyboard.press("Escape");
    await p.setViewportSize(full);
    await sleep(500);
    await closeExtra();
    await sleep(400);
  };
  const closeLayer = async () => {
    await p.keyboard.press("Escape");
    await sleep(500);
    // A phone's sheet may not take Escape: its own Close does.
    const x = p.locator('[role=dialog] button[aria-label^="Close"]').last();
    if (phone && (await x.count())) {
      await tap(x).catch(() => {});
      await sleep(500);
    }
  };

  // ---- feeding the daemon through the stand-in session's shell ----
  const type = (cmd) => req("term_write", { sid, data: cmd + "\r" });
  const hook = async (event, payload = {}) => {
    const f = join(SCRATCH, `h${++seq}.json`);
    writeFileSync(f, JSON.stringify(payload));
    await type(`${daemonBin()} hook ${event} < ${f}`);
    await sleep(350);
  };
  // Draws the CLI's screen: clear + the text (last thing typed, so nothing but `$ ` follows).
  const screen = async (lines) => {
    const f = join(SCRATCH, `s${++seq}.txt`);
    writeFileSync(f, lines.join("\n") + "\n");
    await type(`clear; cat ${f}`);
    await sleep(500);
  };
  const point = (file) => hook("Notification", { transcript_path: file });
  // The daemon checks "working" against the screen (D97): a state that stays working keeps a
  // spinner line moving (a background job of the stand-in shell) and stops it where it ends.
  let spinning = false;
  const spin = async () => {
    if (spinning) return;
    spinning = true;
    await type(SPINNER);
    await sleep(300);
  };
  const unspin = async () => {
    if (!spinning) return;
    spinning = false;
    await type("kill %1");
    await sleep(300);
  };
  // `said`: the agent's last words before this turn (they stay its line when the turn fails).
  const begin = async (name, lines, prompt = "…", said) => {
    const file = join(dir, `${name}.jsonl`);
    write(file, lines);
    await unspin();
    await hook("Stop", said ? { last_assistant_message: said } : {}); // clears a leftover permission/prompt
    await screen(SCREENS.idle());
    await point(file);
    await hook("UserPromptSubmit", { prompt, transcript_path: file });
    if (WORKING.has(name)) await spin();
    await openedAt();
    return file;
  };
  const view = async (opts = {}) => {
    await sleep(opts.wait ?? 1800);
    if (opts.end !== false) await scrollEnd(p);
    await sleep(500);
  };
  const holdHere = async (name, tick) => {
    if (!hold || name !== states[states.length - 1]) return;
    log(`holding ${hold}s in "${name}": open ${p.url().replace(/token=[^&]*/, "token=<see daemon info>")} (workspace product-docs, Chat tab)`);
    for (let i = 0; i < hold; i++) {
      await tick?.(i);
      await sleep(1000);
    }
  };

  // ---- the states ----
  const run = {
    async done() {
      await begin("done", doneLines(builder()), "The settings form forgets what I typed");
      await hook("Stop", { last_assistant_message: "Fixed: the store now lives outside the component." });
      await screen(SCREENS.idle());
      await view();
      await shot("done");
      if (!play) return;
      if (!phone) await closeExtra();
      await typeIn("Hello there");
      await frame("typed");
      await p.keyboard.press("Enter");
      await frame("sent", 900);
      await cleanShell();
      await tap(button(/^Permission mode/));
      await frame("mode");
      await closeLayer();
      await tap(button(/^Model:/));
      await frame("model");
      await closeLayer();
      await tap(button(/^Context:/));
      await frame("context");
      await closeLayer();
      await typeIn("/mo");
      await frame("slash-search");
      await clearField();
      await typeIn("look at @re");
      await frame("mention", 1200);
      await clearField();
      await tap(button("Attach files"));
      await frame("tray");
      // The terminal stays one step away: it opens over the chat, "Done" goes back.
      await tap(button("Open the terminal"));
      await frame("terminal", 1500);
      log("terminal overlay:", await p.locator(".cc-layer--top").count());
      await tap(p.getByRole("button", { name: "Done", exact: true }).first());
      await sleep(1500);
      log("terminal overlay after Done:", await p.locator(".cc-layer--top").count());
      await twoPanes("panes");
    },
    async stream() {
      const b = builder();
      const lines = [b.user("Why do the payment tests fail on CI but pass here?"), b.asst([{ type: "text", text: "Let me look at how the tests are run on CI." }, { type: "tool_use", id: "s1", name: "Read", input: { file_path: "/work/app/.github/workflows/ci.yml" } }]), b.res("s1", "name: ci\non: [push]\njobs:\n  test:\n    runs-on: ubuntu-latest\n")];
      const file = await begin("stream", lines, "Why do the payment tests fail on CI but pass here?");
      const paras = [
        "CI runs the suite with `--shard=1/4`, so test files that share the fake clock land in different workers.",
        "On your machine everything runs in one process, which hides the order dependency.",
        "The failing file, `payment.test.ts`, calls `vi.useFakeTimers()` in `beforeAll` and never restores real timers.",
        "Any later file in the same worker then sees a clock that never advances, so its `await sleep(10)` waits forever.",
        "Two ways out: restore timers in `afterAll`, or run the payment tests in their own pool. I would do both, because the second also removes the cross-file coupling.",
        "I am going to check the vitest config to see which pool is used today.",
      ];
      const mid = "m_stream";
      let k = 0;
      const grow = () => k < paras.length && (append(file, { type: "assistant", uuid: `sa${k}`, timestamp: new Date().toISOString(), message: { id: mid, role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: paras[k++] }] } }), true);
      let secs = 3;
      await screen(SCREENS.working(secs));
      for (let i = 0; i < 2; i++) { grow(); await sleep(1000); await screen(SCREENS.working(++secs)); }
      await scrollEnd(p);
      await shot("stream-1");
      for (const n of [2, 3]) {
        grow(); grow();
        await sleep(600);
        await screen(SCREENS.working(++secs));
        await scrollEnd(p);
        await sleep(400);
        await shot(`stream-${n}`);
      }
      if (play) {
        // Enough text that the chat scrolls at all on a tall window.
        for (let i = 0; i < 14; i++) append(file, { type: "assistant", uuid: `sf${i}`, timestamp: new Date().toISOString(), message: { id: mid, role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: `Worker ${i + 1} of the shard starts with the clock that the file before it left behind, so its first timer never fires and the test waits until the runner gives up.` }] } });
        await sleep(1200);
        await scrollEnd(p);
        await sleep(500);
        // The chat's own scroller in a pane; the shell's on the phone (it holds the conversation).
        const top = (by = 0) =>
          p.evaluate((by) => {
            let el = document.querySelector(".cc-scroll");
            if (!el) for (el = document.querySelector(".cc-column"); el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)); el = el.parentElement);
            if (el && by) el.scrollBy(0, by);
            return el ? Math.round(el.scrollTop) : null;
          }, by);
        if (phone) {
          // A finger drags the page down (the reader goes up): a real touch scroll, which is what
          // tells the shell that the reader left the end.
          const vp = p.viewportSize();
          const cdp = await p.context().newCDPSession(p);
          await cdp.send("Input.synthesizeScrollGesture", { x: vp.width / 2, y: vp.height * 0.4, yDistance: 260, gestureSourceType: "touch", speed: 600 });
        } else {
          const box = await p.locator(".cc-scroll").first().boundingBox();
          await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await p.mouse.wheel(0, -260);
        }
        await sleep(600);
        const before = await top();
        grow(); grow();
        await sleep(1200);
        const after = await top();
        log(`scrolled up while streaming: scrollTop ${before} -> ${after} (the reader's place must not move)`);
        await frame("scrolled-up", 200);
        // A step opened while reading must not move the page either.
        const step = p.getByRole("button", { name: /^Read / }).first();
        if (await step.count()) {
          await tap(step).catch(() => {});
          await sleep(900);
          log(`opened a step: scrollTop ${after} -> ${await top()}`);
          await frame("scrolled-up-step-open", 200);
        }
        const jump = phone ? p.locator(".fg-mobile-shell__jump button, button.fg-mobile-shell__jump").first() : button(/scroll to the latest/i);
        await tap(jump).catch((e) => log("no jump button:", e.message.split("\n")[0]));
        await sleep(900);
        log(`back at the end: scrollTop ${await top()}`);
        await frame("back-at-end", 200);
      }
      // A Bash tool_use without a result: a running step.
      append(file, { type: "assistant", uuid: "sa-bash", timestamp: new Date().toISOString(), message: { id: mid, role: "assistant", model: "claude-opus-5-5", content: [{ type: "tool_use", id: "sb1", name: "Bash", input: { command: "pnpm exec vitest run --pool=forks payment.test.ts", description: "Run the payment tests in their own pool" } }] } });
      await screen(SCREENS.working(++secs, "acceptEdits", ["● Bash(pnpm exec vitest run --pool=forks payment.test.ts)", "  ⎿  Running…"]));
      await view({ wait: 1500 });
      await shot("stream-4-running-step");
      await holdHere("stream", async (i) => {
        if (i % 2 === 0 && !grow()) append(file, { type: "assistant", uuid: `sx${i}`, timestamp: new Date().toISOString(), message: { id: mid, role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: `Still checking (${i}s): the config uses the default threads pool.` }] } });
        await screen(SCREENS.working(++secs, "acceptEdits", ["● Bash(pnpm exec vitest run --pool=forks payment.test.ts)", "  ⎿  Running…"]));
      });
    },
    async permission() {
      const b = builder();
      const bashInput = { command: "pnpm --filter checkout test -- payment.test.ts", description: "Run the payment tests" };
      const lines = [b.user("Run the payment tests and then fix the test setup."), b.asst([{ type: "text", text: "I will run the payment tests first." }, { type: "tool_use", id: "tp1", name: "Bash", input: bashInput }])];
      const file = await begin("permission", lines, "Run the payment tests");
      await hook("PermissionRequest", { tool_name: "Bash", tool_input: bashInput, tool_use_id: "tp1", transcript_path: file });
      await screen(SCREENS.bash);
      await view();
      await shot("permission-bash");
      if (play) {
        await tap(button("Allow"));
        await frame("allowed");
        await cleanShell();
      }
      // The user allows it: the tool ran, then the Edit asks.
      await hook("PostToolUse", { tool_name: "Bash", tool_use_id: "tp1" });
      append(file, b.res("tp1", "✓ pays with a card (21 ms)\n✗ pays twice (130 ms)\n\n1 failed, 1 passed"));
      const editInput = { file_path: "/work/app/src/form.test.ts", old_string: "const form = useForm();", new_string: "const form = useForm(formStore);" };
      append(file, b.asst([{ type: "text", text: "One test fails because it builds its own store. I will pass the shared one." }, { type: "tool_use", id: "tp2", name: "Edit", input: editInput }]));
      await hook("PermissionRequest", { tool_name: "Edit", tool_input: editInput, tool_use_id: "tp2", transcript_path: file });
      await screen(SCREENS.edit);
      await view();
      await shot("permission-edit");
      if (play) await twoPanes("ask-panes");
      if (play) {
        await typeIn("Use the shared store from the fixture instead");
        await frame("deny-reason-typed");
        await p.keyboard.press("Enter");
        await frame("denied-with-reason", 1200);
        await cleanShell();
        // The same menu is on the screen again, as if the answer had not taken: the answered ask
        // must come back by itself and still answer.
        await screen(SCREENS.edit);
        await sleep(4500);
        log("ask back after an answer that did not take:", await button("Allow").count());
        await frame("ask-back", 200);
        await tap(button("Allow")).catch((e) => log("Allow:", e.message.split("\n")[0]));
        await sleep(700);
        log("ask after Allow:", await button("Allow").count());
        await cleanShell();
      }
    },
    async question() {
      const b = builder();
      const input = { questions: [
        { header: "Library", question: "Which date library should the form use?", multiSelect: false, options: [{ label: "date-fns", description: "Small, tree-shakable, no wrapper objects" }, { label: "Luxon", description: "Good time zone support, bigger bundle" }] },
        { header: "Scope", question: "Which screens should switch to it?", multiSelect: true, options: [{ label: "Settings", description: "The form that started this" }, { label: "Profile", description: "Birthday field" }, { label: "Checkout", description: "Delivery date picker" }] },
      ] };
      const lines = [b.user("Add date parsing to the form, pick whatever fits."), b.asst([{ type: "text", text: "Two choices to make before I start." }, { type: "tool_use", id: "tq1", name: "AskUserQuestion", input }])];
      const file = await begin("question", lines, "Add date parsing to the form");
      await hook("Notification", { transcript_path: file, notification_type: "permission_prompt", message: "Claude needs your input" });
      await screen(SCREENS.question);
      await view();
      await shot("question");
      if (play) {
        await tap(p.getByText("Luxon", { exact: true }).first());
        await frame("question-picked");
        await tap(button("Submit"));
        await frame("question-sent", 900);
        await cleanShell();
      }
    },
    async plan() {
      const b = builder();
      const lines = [b.user("Plan how to move the form store out of the component, do not edit yet."), b.asst([{ type: "text", text: "Here is my plan. I read the form code and both callers." }, { type: "tool_use", id: "tpl1", name: "ExitPlanMode", input: { plan: PLAN_MD } }])];
      const file = await begin("plan", lines, "Plan the form store move");
      await hook("PermissionRequest", { tool_name: "ExitPlanMode", tool_input: { plan: PLAN_MD }, tool_use_id: "tpl1", transcript_path: file });
      await screen(SCREENS.plan);
      await view();
      await shot("plan");
      if (play) {
        await typeIn("Keep the old hook for two releases");
        await p.keyboard.press("Enter");
        await frame("plan-feedback-sent", 1200);
        await cleanShell();
      }
    },
    async error() {
      const b = builder();
      const lines = [b.user("Run the whole suite and fix whatever fails."), b.asst([{ type: "text", text: "Starting with the full suite." }, { type: "tool_use", id: "te1", name: "Bash", input: { command: "pnpm test", description: "Run the whole suite" } }]), b.res("te1", "Test Files  3 failed | 41 passed\n     Tests  5 failed | 212 passed")];
      const err = { ...b.asst([{ type: "text", text: "You've hit your limit · resets 4:20pm (Europe/Berlin)" }]), isApiErrorMessage: true, error: "rate_limit", apiErrorStatus: 429 };
      lines.push(err);
      const file = await begin("error", lines, "Run the whole suite", "You've hit your limit · resets 4:20pm (Europe/Berlin)");
      await hook("StopFailure", { error: "rate_limit", message: "Rate limit reached. Try again in 4 minutes.", transcript_path: file });
      await screen(SCREENS.idle());
      await view();
      await shot("error");
    },
    async queue() {
      const b = builder();
      const lines = [
        ...doneLines(b).slice(0, 8),
        { type: "queue-operation", operation: "enqueue", timestamp: new Date().toISOString(), content: "also add a test for the reset button" },
        { type: "queue-operation", operation: "enqueue", timestamp: new Date().toISOString(), content: "and update the changelog afterwards" },
        b.asst([{ type: "tool_use", id: "tq0", name: "TodoWrite", input: { todos: TODOS } }]),
        b.res("tq0", "Todos have been modified successfully."),
        b.asst([{ type: "tool_use", id: "tq9", name: "Bash", input: { command: "pnpm test src/form", description: "Run the form tests" } }]),
      ];
      const file = await begin("queue", lines, "Fix the form");
      await hook("statusline", STATUSLINE);
      await screen(SCREENS.working(41, "acceptEdits", ["● Bash(pnpm test src/form)", "  ⎿  Running…", "", "  Queued: also add a test for the reset button", "  Queued: and update the changelog afterwards"]));
      await view({ wait: 2000 });
      await shot("queue");
      await holdHere("queue", async (i) => {
        await hook("statusline", { ...STATUSLINE, context_window: { ...STATUSLINE.context_window, used_percentage: 62.5 + i * 0.2 }, cost: { ...STATUSLINE.cost, total_cost_usd: 3.27 + i * 0.01, total_duration_ms: 1_284_000 + i * 1000 } });
      });
    },
    async subagents() {
      const { main } = writeFixture(join(dir, "sub"));
      const stop = subLive(main, { every: 1500 });
      try {
        await unspin();
        await hook("Stop", {});
        await screen(SCREENS.idle());
        await point(main);
        await hook("UserPromptSubmit", { prompt: "The checkout tests are flaky", transcript_path: main });
        await spin();
        await screen(SCREENS.working(95, "acceptEdits", ["● Agent(Check the CI config)", "  ⎿  Running 6 agents… · 1 shell"]));
        await view({ wait: 2500 });
        await shot("subagents");
        await holdHere("subagents", async (i) => screen(SCREENS.working(95 + i, "acceptEdits", ["● Agent(Check the CI config)", "  ⎿  Running 6 agents… · 1 shell"])));
      } finally {
        stop();
        await unspin();
      }
    },
  };
  // The stream state opens the view while the turn runs; the others open it once, before the first shot.
  let opened = false;
  const openedAt = async () => {
    if (!opened) await openChatView({ ...ctx, workspaceId: W["product-docs"] });
    opened = true;
    await sleep(500);
  };

  try {
    // The stand-in shell outlives a run: a spinner left by a run that broke off would be job 1.
    await type("[ -n \"$ZSH_VERSION\" ] && eval 'kill ${${(v)jobstates##*:*:}%=*}' 2>/dev/null; clear");
    await sleep(400);
    for (const name of states) {
      log("state", name);
      await run[name]();
    }
  } finally {
    await unspin().catch(() => {});
    await hook("Stop", {}).catch(() => {});
    await type("clear").catch(() => {});
    rmSync(dir, { recursive: true, force: true });
  }
}
