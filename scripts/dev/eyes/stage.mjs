// Fills a test home with stand-in agents (no model, no account): workspaces with one agent and a
// wall of four, long chats, an agent that asks, one working, one failed, a terminal, changed files.
// Run by eyes.mjs in its own process: kit.mjs takes its home from the environment.
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEV, connect, daemonBin, sleep } from "../lib.mjs";

const home = process.env.NEURALAGENT_HOME;
const { bash, ctl, waitLog } = await import("../ask/kit.mjs");
const R = `${home}-cli`;
const c = await connect(home, { name: "eyes-stage", subscribe: true });
await c.req("settings_set", { settings: { ...c.state().settings, discord_presence: "off" } });
const env = { CLAUDE_CONFIG_DIR: `${R}/claude`, NA_ASK: R, NA_ASK_BIN: daemonBin() };
await c.req("profile_save", { profile: { id: "ask", name: "Claude Code", engine: "claude", command: join(DEV, "ask/cli.mjs"), args: [], env, icon: "claude", builtin: false } });

const git = (cwd, ...a) => execFileSync("git", ["-c", "user.name=eyes", "-c", "user.email=eyes@localhost", "-c", "commit.gpgsign=false", ...a], { cwd, stdio: "ignore" });
function project(path) {
  mkdirSync(join(path, "src"), { recursive: true });
  writeFileSync(join(path, "README.md"), "# Demo\n\nA small project for the stage.\n");
  writeFileSync(join(path, "src/auth.ts"), "export function login(user: string) {\n  return user.length > 0;\n}\n");
  writeFileSync(join(path, "src/cart.ts"), "export const total = (p: number[]) => p.reduce((a, b) => a + b, 0);\n");
  git(path, "init", "-q");
  git(path, "add", ".");
  git(path, "commit", "-q", "-m", "start");
  writeFileSync(join(path, "src/auth.ts"), "export function login(user: string, token?: string) {\n  if (!token) return false;\n  return user.length > 0;\n}\n");
  writeFileSync(join(path, "src/session.ts"), "export const ttl = 60 * 60;\n");
}
const out = { W: {}, S: {} };
async function workspace(name) {
  const path = `${R}/ws/${name}`;
  project(path);
  return (out.W[name] = (await c.req("workspace_add", { path, name })).id);
}
async function agent(ws, key, title) {
  const s = await c.req("session_start", { workspace_id: out.W[ws], profile_id: "ask", cols: 100, rows: 32 });
  await waitLog(s.id, 0, (l) => l.up, 10000);
  await c.req("session_rename", { id: s.id, title });
  return (out.S[key] = s.id);
}

let n = 0;
const line = (sid, o) => appendFileSync(`${R}/claude/projects/ask/${sid}.jsonl`, `${JSON.stringify({ timestamp: new Date().toISOString(), sessionId: sid, uuid: `eyes-${++n}`, ...o })}\n`);
const said = (sid, content) => line(sid, { type: "assistant", message: { id: `e${n}`, role: "assistant", model: "claude-opus-5-5", content, usage: { input_tokens: 1200, output_tokens: 300 } } });
const user = (sid, content) => line(sid, { type: "user", message: { role: "user", content } });
/** A conversation with prose, lists, code, commands and edits. */
function talk(sid, turns) {
  for (let i = 1; i <= turns; i++) {
    user(sid, i % 3 ? `Fix the login test (step ${i}) and tell me what was wrong.` : `Step ${i}: explain how the session is kept, with a short example.`);
    const id = `toolu_eyes_${sid}_${i}`;
    said(sid, [{ type: "text", text: "I will look at the failing test first." }]);
    said(sid, [{ type: "tool_use", id, name: "Bash", input: { command: "pnpm test auth -- --reporter=dot", description: "Run the auth tests" } }]);
    user(sid, [{ type: "tool_result", tool_use_id: id, content: "✓ 13 passed\n✗ 1 failed: expected false, got true\n  at auth.test.ts:24" }]);
    said(sid, [{ type: "tool_use", id: `${id}e`, name: "Edit", input: { file_path: `${R}/ws/one/src/auth.ts`, old_string: "return user.length > 0;", new_string: "if (!token) return false;\n  return user.length > 0;" } }]);
    user(sid, [{ type: "tool_result", tool_use_id: `${id}e`, content: "ok" }]);
    said(sid, [{ type: "text", text: `## What was wrong\n\nThe check accepted a **missing token**. It now returns early.\n\n1. \`login\` takes the token as a second argument.\n2. Without one it says no.\n\n\`\`\`ts\nif (!token) return false;\n\`\`\`\n\nAll 14 tests pass. A longer line so the column shows how it wraps when the pane is narrow and there is really a lot to say about this.` }]);
  }
}

await workspace("landing-site");
talk(await agent("landing-site", "long", "Fix the login test"), 30);
await workspace("wall");
for (const [i, title] of ["Rewrite the intro", "Audit the forms", "Speed up the build", "Write the release notes"].entries()) talk(await agent("wall", `wall${i}`, title), 2 + i);
await workspace("api-server");
const asking = await agent("api-server", "ask", "Clean the build folder");
talk(asking, 1);
ctl(asking, { op: "cards", cards: [bash("rm -rf dist && pnpm build")] });
const working = await agent("api-server", "working", "Migrate the checkout form");
talk(working, 1);
ctl(working, { op: "busy" });
const failed = await agent("api-server", "failed", "Audit accessibility");
talk(failed, 1);
ctl(failed, { op: "busy" });
await sleep(900);
ctl(failed, { op: "hook", event: "StopFailure", payload: { error: "Rate limit reached. Try again in 4 minutes." } });
// A chat beside a terminal, like the owner's screen.
await workspace("Applications");
talk(await agent("Applications", "pair", "Claude Code"), 4);
const sh = await c.req("session_start", { workspace_id: out.W.Applications, profile_id: "shell", cols: 100, rows: 32 });
out.S.shell = sh.id;
await sleep(800);
await c.req("term_write", { sid: sh.id, data: "clear; ls -la; git -C ../landing-site status --short\r" });
await sleep(800);
writeFileSync(join(home, "stage.json"), JSON.stringify(out, null, 2));
c.close();
process.exit(0);
