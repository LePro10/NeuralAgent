// The Claude view with a bit of everything (stage 2 of the fluid design, D94): the owner's
// messages, Markdown with headings, lists, a table and a code block, a steps line (Read, Grep,
// Bash), an edit card, the task list, and a permission menu read off the (fake) CLI's screen.
// The daemon reads transcripts only from its Claude config dir (`CLAUDE_CONFIG_DIR`, else
// ~/.claude); the scene writes one file to <dir>/projects/na-fluid-cv/ and removes it at the end.
//   node scripts/dev/shot.mjs fluid-claude --home /tmp/na-fluid --hash "&design=fluid"
// Args: `menu` also prints a permission menu in the session's terminal (shot 03).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { daemonBin } from "../lib.mjs";

function transcript(path) {
  let t = Date.parse("2026-11-12T09:00:00Z");
  const ts = () => new Date((t += 5000)).toISOString();
  const as = (id, content) => ({ type: "assistant", uuid: `a${id}`, timestamp: ts(), message: { id: `m${id}`, role: "assistant", model: "claude-opus-5-5", content } });
  const res = (id, tool, content, extra = {}) => ({ type: "user", uuid: `r${id}`, timestamp: ts(), message: { role: "user", content: [{ type: "tool_result", tool_use_id: tool, content }] }, ...extra });
  const md = [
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
    "export const formStore = createFormStore({ name: \"\", email: \"\" });",
    "",
    "export function useForm() {",
    "  return useStore(formStore);",
    "}",
    "```",
    "",
    "> The old hook stays exported for one release so nothing else breaks.",
  ].join("\n");
  const lines = [
    { type: "user", uuid: "u1", timestamp: ts(), message: { role: "user", content: "The settings form forgets what I typed after every letter. Can you find out why and fix it?" } },
    as(1, [{ type: "text", text: "Let me look at the form code first." }, { type: "tool_use", id: "t1", name: "Read", input: { file_path: "/work/app/src/form.ts" } }, { type: "tool_use", id: "t2", name: "Grep", input: { pattern: "useForm\\(", path: "src" } }]),
    res(1, "t1", "     1\texport function useForm() {\n     2\t  const store = createFormStore();\n     3\t  return useStore(store);\n     4\t}\n"),
    res(2, "t2", "src/Settings.tsx:14:  const form = useForm();\nsrc/Profile.tsx:9:  const form = useForm();"),
    as(2, [{ type: "tool_use", id: "t3", name: "Bash", input: { command: "pnpm test src/form", description: "Run the form tests" } }]),
    res(3, "t3", "✓ form keeps defaults (3 ms)\n✗ form keeps typed text (12 ms)\n\n1 failed, 1 passed"),
    as(3, [{ type: "text", text: md }]),
    as(4, [{ type: "tool_use", id: "t4", name: "Edit", input: { file_path: "/work/app/src/form.ts", old_string: "export function useForm() {\n  const store = createFormStore();\n  return useStore(store);\n}", new_string: "export const formStore = createFormStore({ name: \"\", email: \"\" });\n\nexport function useForm() {\n  return useStore(formStore);\n}" } }]),
    res(4, "t4", "The file /work/app/src/form.ts has been updated."),
    as(5, [{ type: "tool_use", id: "t5", name: "TodoWrite", input: { todos: [
      { content: "Find why the form loses state", status: "completed", activeForm: "Finding why the form loses state" },
      { content: "Move the store out of the component", status: "completed", activeForm: "Moving the store" },
      { content: "Add a test for typed text", status: "in_progress", activeForm: "Adding a test for typed text" },
      { content: "Run the whole suite", status: "pending", activeForm: "Running the whole suite" },
    ] } }]),
    res(5, "t5", "Todos have been modified successfully."),
    as(6, [{ type: "text", text: "Fixed: the store now lives outside the component, so typing keeps every letter. Next I add the test." }]),
    { type: "user", uuid: "u2", timestamp: ts(), message: { role: "user", content: "Great, go ahead and also run the whole suite afterwards." } },
  ];
  writeFileSync(path, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
}

const MENU = [
  "╭──────────────────────────────────────────────────────────╮",
  "│ Edit file                                                │",
  "│ src/form.test.ts                                         │",
  "│                                                          │",
  "│ Do you want to make this edit to form.test.ts?           │",
  "│ ❯ 1. Yes                                                 │",
  "│   2. Yes, allow all edits during this session (shift+tab)│",
  "│   3. No, and tell Claude what to do differently (esc)    │",
  "╰──────────────────────────────────────────────────────────╯",
];

export default async ({ p, shot, sleep, tap, phone, home, req, args }) => {
  const cfg = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  const { W, S } = JSON.parse(readFileSync(join(home, "seed.json"), "utf8"));
  const dir = join(cfg, "projects", "na-fluid-cv");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "fluid-cv.jsonl");
  transcript(file);
  try {
    await req("term_write", { sid: S.docs, data: `clear; echo '${JSON.stringify({ transcript_path: file })}' | ${daemonBin()} hook Notification\r` });
    await sleep(800);
    await p.evaluate(
      ([id]) => {
        const key = "neuralagent.ui";
        const cur = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
        cur.state = { ...cur.state, workspace: id, claudeView: true };
        localStorage.setItem(key, JSON.stringify(cur));
        localStorage.setItem("na-usage-notice", "1");
      },
      [W["product-docs"]],
    );
    await p.reload();
    await sleep(3000);
    if (phone) {
      await tap(p.locator(".fg-session-list__row").filter({ hasText: "Rewrite the README intro" }).first()).catch(() => {});
      await sleep(2000);
    }
    const chat = p.getByRole("tab", { name: "Chat" }).first();
    if (await chat.count()) await chat.click().catch(() => {});
    await sleep(2500);
    // The chat's own scroller in a pane; on the phone the shell's scroller holds the conversation.
    const scrollTo = (end) =>
      p.evaluate((end) => {
        let el = document.querySelector(".cc-scroll");
        if (!el) for (el = document.querySelector(".cc-column"); el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)); el = el.parentElement);
        el?.scrollTo(0, end ? el.scrollHeight : 0);
      }, end);
    await scrollTo(false);
    await sleep(1000);
    await shot("01-top");
    await scrollTo(true);
    await sleep(1000);
    await shot("02-end");
    const steps = p.getByRole("button", { name: /^(Read|Ran|Searched)/ }).first();
    if (await steps.count()) {
      await steps.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await tap(steps);
      await sleep(900);
      await shot("04-steps-open");
    }
    if (args.includes("menu")) {
      const print = MENU.map((l) => `'${l}'`).join(" ");
      await req("term_write", { sid: S.docs, data: `clear; printf '%s\\n' ${print}\r` });
      await sleep(2500);
      await shot("03-permission");
      await req("term_write", { sid: S.docs, data: "clear\r" });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
