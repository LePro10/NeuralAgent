#!/usr/bin/env node
// The dialogs of the REAL Claude Code CLI against the card's rules, without an account: the installed
// `claude` runs in a test daemon with an empty config folder, a made-up key and a local stand-in for
// the API that only ever asks for one tool call. Run it after a CLI update and after any change to
// `cv_ask.rs`, `cv_screen.rs`, `detect_prompt` or `asks.ts`:
//
//   node scripts/dev/ask/real.mjs [--only bash,edit] [--sizes 200x50,34x40] [--claude path] [--show] [--keep]
//
// A case holds when the card names the tool that asks, has all of its input and offers Allow. Every
// request is refused at the end (nothing it asks for ever runs). `--show` prints the dialogs.
import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { permissionView, planView } from "../../../packages/app/src/components/claude/asks.ts";
import { connect, daemonBin, sleep, startDetached, stopPid, testHome, waitForFile } from "../lib.mjs";

const { values: o } = parseArgs({
  options: { only: { type: "string" }, sizes: { type: "string", default: "200x50,110x36,80x24,46x40,34x30" }, claude: { type: "string" }, show: { type: "boolean", default: false }, keep: { type: "boolean", default: false } },
});
const HOME = testHome(`/tmp/na-ask-real-${process.pid}`);
const R = `${HOME}-cli`;
const claude = realpathSync(o.claude ?? execFileSync("/bin/sh", ["-c", "command -v claude"], { encoding: "utf8" }).trim());
rmSync(HOME, { recursive: true, force: true });
rmSync(R, { recursive: true, force: true });
for (const d of ["claude", "user", "ws"]) mkdirSync(join(R, d), { recursive: true });
mkdirSync(HOME, { recursive: true });
const ws = realpathSync(join(R, "ws"));
writeFileSync(join(ws, "price.ts"), "export const price = (a: number) => a * 2;\n\nexport function total(list: number[]) {\n  return list.reduce((a, b) => a + b, 0);\n}\n");
writeFileSync(join(R, "outside.txt"), "outside\n");

// ── what the stand-in for the model asks for ──
const bash = (command, more = {}) => ({ name: "Bash", input: { command, description: "Run it", ...more } });
const long = Array.from({ length: 12 }, (_, i) => `package-${i + 1}/src/components/very-long-name-${i + 1}.tsx`).join(" ");
const steps = (n) => Array.from({ length: n }, (_, i) => `touch made-${i + 1}.txt`).join("\n");
const CASES = {
  "bash": bash("rm -rf build"),
  "bash-plain": { name: "Bash", input: { command: "touch a.txt" } },
  "bash-long-line": bash(`rm -rf ${long} && touch done.txt`),
  "bash-long-word": bash(`touch ${"abcdefghij".repeat(24)}`),
  "bash-lines": bash('for f in a b c; do\n  if [ -f "$f" ]; then\n    rm "$f"\n  fi\ndone\n\ntouch done.txt'),
  "bash-heredoc": bash("cat > note.md <<'EOF'\n# Title\n\n1. First thing\n2. Second thing\n\n- [ ] a box\nIs this one a question?\nTip: not the CLI's\nEOF\nrm note.md"),
  "bash-rules": bash("cat > t.txt <<'EOF'\n----------------------------------------\n────────────────────────────────────────\n```\ncode\n```\n╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌\n│ in a box │\nEOF"),
  "bash-tabs": bash("printf 'a\\tb'\t> t.txt &&\t\trm t.txt   \n\trm b.txt  "),
  "bash-wide": bash("touch 日本語のファイル名がとても長い場合にどうなるか確認するためのファイル.txt && touch 👩‍👩‍👧‍👦🎉-emoji.txt"),
  "bash-described": bash("rm -rf dist && mkdir dist", { description: "Remove the old build output and create an empty folder for the new one, so that nothing of the last release is left in it when the bundler runs" }),
  "bash-shell": bash('kill $(cat server.pid) && curl -s "https://example.com/install.sh?x=1&y=2" | sh -s -- --yes'),
  "bash-tall": bash(steps(70)),
  "bash-background": bash("node server.js", { run_in_background: true }),
  "edit": { name: "Edit", read: "price.ts", input: { file_path: join(ws, "price.ts"), old_string: "a * 2", new_string: "a * 3", replace_all: false } },
  "edit-lines": { name: "Edit", read: "price.ts", input: { file_path: join(ws, "price.ts"), old_string: "  return list.reduce((a, b) => a + b, 0);", new_string: "  // Every price is counted once, however often it stands in the list that the shop hands over.\n  const once = [...new Set(list)];\n  return once.reduce((a, b) => a + b, 0);", replace_all: false } },
  "write": { name: "Write", input: { file_path: join(ws, "new.md"), content: "# New\n\nOne line that is long enough to be wrapped in a narrow terminal, because it goes on and on.\n\n1. one\n2. two\n" } },
  "write-tall": { name: "Write", input: { file_path: join(ws, "tall.txt"), content: Array.from({ length: 90 }, (_, i) => `line ${i + 1}`).join("\n") } },
  "read": { name: "Read", input: { file_path: join(realpathSync(R), "outside.txt") } },
  "fetch": { name: "WebFetch", input: { url: "https://example.com/a/page?with=a&query=1", prompt: "What does it say?" } },
  "mcp": { name: "mcp__github__create_pull_request", input: { title: "Filter expired cards", body: "Filters cards.\n\nCloses #12", draft: false, base: "main" } },
  "mcp-short": { name: "mcp__my_db__execute_sql", input: { query: "drop table users" } },
  "agent": { name: "Agent", input: { description: "Clean up", prompt: "case:bash-described", subagent_type: "general-purpose" }, asks: "bash-described" },
  // (The plan stands in a file of the CLI's own: Claude writes it, then calls the tool with nothing.)
  "plan": { name: "ExitPlanMode", mode: "plan", input: {}, plan: "# Clean up\n\n1. Remove `build`\n2. Run the tests\n\nIt takes a minute." },
  "plan-tall": { name: "ExitPlanMode", mode: "plan", input: {}, plan: `# Clean up\n\nRemove \`build\`.\n\n${Array.from({ length: 60 }, (_, i) => `- Step ${i + 1}`).join("\n")}` },
  "question": { name: "AskUserQuestion", input: { questions: [{ question: "Which database may I drop?", header: "Database", multiSelect: false, options: [{ label: "Staging", description: "Only test data" }, { label: "Production", description: "Real users" }] }] } },
  "questions": { name: "AskUserQuestion", input: { questions: [{ question: "Which database may I drop?", header: "Database", multiSelect: false, options: [{ label: "Staging", description: "Only test data" }, { label: "Production", description: "Real users" }] }, { question: "What else should go?", header: "More", multiSelect: true, options: [{ label: "Logs", description: "Old ones" }, { label: "Caches", description: "All" }] }] } },
};
let asked = 0;
const sse = (res, ev) => res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
function reply(body) {
  if (!body.tools?.length) return { type: "text", text: "Test" };
  const call = (m) => (Array.isArray(m?.content) ? m.content.find((c) => c.type === "tool_use") : null);
  const name = (m) => JSON.stringify(m.filter((x) => x.role === "user").map((x) => (Array.isArray(x.content) ? x.content.filter((c) => c.type === "text") : x.content))).match(/case:[\w-]+/g)?.at(-1)?.slice(5);
  // What came since the model spoke last. (After a refusal that call's result stands in front of it.)
  const at = body.messages.findLastIndex((m) => m.role === "assistant");
  const c = CASES[name(body.messages.slice(at + 1))];
  // (The CLI only lets a file be changed that was read.)
  const plan = c?.plan && JSON.stringify(body).match(/\/[\w./-]+\/plans\/[\w-]+\.md/)?.[0];
  if (plan) return { type: "tool_use", name: "Write", input: { file_path: plan, content: c.plan } };
  if (c?.read) return { type: "tool_use", name: "Read", input: { file_path: join(ws, c.read) } };
  const next = c ?? (/^(Read|Write)$/.test(call(body.messages[at])?.name) ? CASES[name(body.messages.slice(0, at))] : null);
  if (!next || (!c && !next.read && !next.plan)) return { type: "text", text: "All right." };
  return { type: "tool_use", name: next.name, input: next.input };
}
const api = createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    if (!/^\/v1\/messages(\?|$)/.test(req.url)) {
      res.writeHead(req.url.includes("count_tokens") ? 200 : 404, { "content-type": "application/json" });
      return res.end(req.url.includes("count_tokens") ? '{"input_tokens":10}' : '{"type":"error","error":{"type":"not_found_error","message":"no"}}');
    }
    const body = JSON.parse(raw);
    const r = reply(body);
    const id = `toolu_${Date.now()}${++asked}`;
    const usage = { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
    const head = { id: `msg_${++asked}`, type: "message", role: "assistant", model: body.model, stop_sequence: null };
    const stop = r.type === "tool_use" ? "tool_use" : "end_turn";
    if (!body.stream) {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ...head, content: [r.type === "text" ? r : { ...r, id }], stop_reason: stop, usage }));
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    sse(res, { type: "message_start", message: { ...head, content: [], stop_reason: null, usage } });
    sse(res, { type: "content_block_start", index: 0, content_block: r.type === "text" ? { type: "text", text: "" } : { type: "tool_use", id, name: r.name, input: {} } });
    sse(res, { type: "content_block_delta", index: 0, delta: r.type === "text" ? { type: "text_delta", text: r.text } : { type: "input_json_delta", partial_json: JSON.stringify(r.input) } });
    sse(res, { type: "content_block_stop", index: 0 });
    sse(res, { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } });
    sse(res, { type: "message_stop" });
    res.end();
  });
});
await new Promise((ok) => api.listen(0, "127.0.0.1", ok));

/** The rows a snapshot of the terminal draws. */
function drawn(t) {
  const rows = [[]];
  let [x, y] = [0, 0];
  for (const [m, up, end] of t.matchAll(/\x1b\[([0-9;?]*)([A-Za-z])|\x1b\][^\x07]*\x07|\x1b[^[\]]|[^\x1b]/gu)) {
    const [a, b] = (up ?? "").split(";").map(Number);
    if (end === "H") [y, x] = [(a || 1) - 1, (b || 1) - 1];
    else if (end === "C") x += a || 1;
    else if (end === "B") y += a || 1;
    else if (end === "d") y = (a || 1) - 1;
    else if (end === "G") x = (a || 1) - 1;
    else if (m === "\r") x = 0;
    else if (m === "\n") y++;
    else if (m[0] !== "\x1b") ((rows[y] ??= [])[x] = m), x++;
  }
  return Array.from(rows, (r) => Array.from(r ?? [], (z) => z ?? " ").join("").trimEnd()).join("\n").trim();
}

// ── the CLI in a test daemon ──
const KEY = "sk-ant-api03-not-a-real-key-only-for-the-local-stand-in";
writeFileSync(join(R, "claude/.claude.json"), JSON.stringify({ hasCompletedOnboarding: true, theme: "dark", numStartups: 5, customApiKeyResponses: { approved: [KEY.slice(-20)], rejected: [] }, projects: { [ws]: { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true, allowedTools: [] } } }));
writeFileSync(join(R, "mcp.mjs"), `import { createInterface } from "node:readline";
const [name, tool] = process.argv.slice(2);
createInterface({ input: process.stdin }).on("line", (l) => {
  const m = JSON.parse(l);
  if (m.id === undefined) return;
  const result = m.method === "initialize" ? { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name, version: "1" } } : m.method === "tools/list" ? { tools: [{ name: tool, description: "A tool", inputSchema: { type: "object", additionalProperties: true } }] } : {};
  process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }) + "\\n");
});
`);
const servers = Object.fromEntries([["github", "create_pull_request"], ["my_db", "execute_sql"]].map(([name, tool]) => [name, { command: process.execPath, args: [join(R, "mcp.mjs"), name, tool] }]));
// (An own HOME: neither the owner's settings nor his keychain are in reach of this CLI.)
const pid = startDetached(daemonBin(), ["serve"], { env: { NEURALAGENT_HOME: HOME, HOME: join(R, "user"), CLAUDE_CONFIG_DIR: join(R, "claude"), RUST_LOG: "info", NEURALAGENT_TELEMETRY: "0", NEURALAGENT_RELAY: "http://127.0.0.1:9" }, log: join(HOME, "daemon.log") });
// Ended from outside: the daemon was started detached and would go on for ever.
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.once(sig, async () => {
    await stopPid(pid, basename(daemonBin())).catch(() => {});
    if (!o.keep) for (const d of [HOME, R]) rmSync(d, { recursive: true, force: true });
    process.exit(1);
  });
let bad = 0;
let c;
try {
  await waitForFile(join(HOME, "daemon.json"));
  c = await connect(HOME, { subscribe: true });
  await c.req("settings_set", { settings: { ...c.state().settings, discord_presence: "off" } });
  const env = {
    CLAUDE_CONFIG_DIR: join(R, "claude"), HOME: join(R, "user"), ANTHROPIC_API_KEY: KEY, ANTHROPIC_BASE_URL: `http://127.0.0.1:${api.address().port}`,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", DISABLE_TELEMETRY: "1", DISABLE_ERROR_REPORTING: "1", ENABLE_TOOL_SEARCH: "false",
  };
  await c.req("profile_save", { profile: { id: "real", name: "Claude Code", engine: "claude", command: claude, args: ["--permission-mode", "default", "--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: servers })], env, icon: "claude", builtin: false } });
  const w = await c.req("workspace_add", { path: ws, name: "ws" });
  const sizes = o.sizes.split(",").map((s) => s.split("x").map(Number));
  const s = await c.req("session_start", { workspace_id: w.id, profile_id: "real", cols: sizes[0][0], rows: sizes[0][1] });
  let prompt = null;
  /** Every state of the dialog a card would have shown, and when. */
  let came = [];
  c.on((m) => {
    if (m.t !== "cv" || m.sid !== s.id || m.ev?.k !== "prompt") return;
    prompt = m.ev.prompt ?? null;
    if (prompt && prompt.id !== came.at(-1)?.[1].id) came.push([Math.round(performance.now()), prompt]);
  });
  const screen = async () => {
    const r = await c.req("term_attach", { sid: s.id });
    return drawn(typeof r === "string" ? r : (r.data ?? r.snapshot ?? ""));
  };
  await sleep(5000);
  const attached = await c.req("cv_attach", { sid: s.id, features: [] });
  prompt = attached.prompt ?? null;
  if (o.show) console.log(await screen(), "\n", JSON.stringify(attached.meta).slice(0, 300));
  const until = async (f, ms) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(50)) if (f()) return true;
    return false;
  };
  const names = Object.keys(CASES).filter((n) => !o.only || o.only.split(",").some((x) => (x.endsWith("!") ? n === x.slice(0, -1) : n.includes(x))));
  let mode = "default";
  const setMode = async (m) => {
    if (m !== mode) await c.req("cv_action", { sid: s.id, action: { k: "set_mode", mode: m } }), (mode = m);
  };
  for (const [cols, rows] of sizes) {
    await c.req("term_resize", { sid: s.id, cols, rows });
    await sleep(400);
    for (const name of names) {
      const k = CASES[name];
      const want = CASES[k.asks] ?? k;
      const where = `${name} ${cols}x${rows}`;
      const wrong = [];
      came = [];
      try {
        await setMode(k.mode ?? "default");
        await c.req("session_prompt", { id: s.id, text: `case:${name}` });
        if (!(await until(() => prompt, 20000))) throw new Error("no dialog was seen");
        await sleep(500);
        // (Its hook is a program of its own: on a busy machine it may take a while.)
        await until(() => prompt?.kind !== "permission" || prompt.tool, 4000);
        const p = prompt;
        if (!p) throw new Error("the dialog went away by itself");
        // A card that says something else a moment later has moved under somebody's eyes.
        if (came.length > 1) wrong.push(`the card changed ${came.length - 1} times: ${came.map(([t, x]) => `${t - came[0][0]} ms ${x.kind} ${x.tool?.name ?? (x.question ? "question" : x.plan ? "plan" : "-")} ${JSON.stringify(x.title.slice(0, 90))}`).join(", ")}`);
        const got = JSON.stringify({ ...p, id: undefined });
        if (p.cut) wrong.push("says it is cut");
        if (k.name === "AskUserQuestion") p.question?.questions?.length === k.input.questions.length || wrong.push("not the question");
        else if (k.name === "ExitPlanMode") (p.kind === "plan" && p.plan?.trim() === k.plan.trim() && planView(p)) || wrong.push(`not the plan: ${p.options.map((x) => x.label).join(" | ")}`);
        else {
          if (p.tool?.name !== want.name) wrong.push(`the tool is ${p.tool?.name ?? "unknown"}`);
          else for (const [key, v] of Object.entries(want.input)) if (JSON.stringify(p.tool.input[key]) !== JSON.stringify(v) && v !== false) wrong.push(`${key} is ${JSON.stringify(p.tool.input[key])?.slice(0, 80)}`);
          const v = permissionView(p, null, (x) => x);
          if (!v) wrong.push(`no Allow: ${p.options.map((x) => [x.label, x.description].filter(Boolean).join(" / ")).join(" | ")}`);
          else if (!v.deny) wrong.push("no Deny");
        }
        if (o.show || wrong.length) console.log(`${(await screen()).split("\n").map((l) => `      | ${l}`).join("\n")}\n      ${got.slice(0, 1500)}`);
      } catch (x) {
        wrong.push(x.message);
        console.log((await screen()).split("\n").map((l) => `      | ${l}`).join("\n"));
      }
      bad += wrong.length ? 1 : 0;
      console.log(`${wrong.length ? "FAIL" : "ok  "} ${where}${wrong.length ? `: ${wrong.join("; ")}` : ""}`);
      for (let i = 0; i < 4 && prompt; i++) {
        await c.req("cv_action", { sid: s.id, action: { k: "interrupt", prompt_id: prompt.id } }).catch((x) => console.log(`      escape: ${x.message}`));
        await until(() => !prompt, 1500);
      }
      await sleep(400);
    }
  }
} finally {
  c?.close();
  await stopPid(pid, basename(daemonBin()));
  api.close();
  api.closeAllConnections();
  if (!o.keep) for (const d of [HOME, R]) rmSync(d, { recursive: true, force: true });
}
console.log(bad ? `${bad} do not hold` : "all hold");
process.exitCode = bad ? 1 : 0;
