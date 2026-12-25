// The app at work: workspaces whose panes hold believable content (long chats, a Codex screen, a dev
// server, a test run), so glass, headers, the sidebar and the palette are judged over real work and
// not over empty panes. Made once per home and reused:
//   one    a lone chat            two   a chat beside Codex (the chat works)
//   wall   six panes in every state (needs you, failed, working, done)      tabs  three tabs
// Args: `one two wall tabs` (default all), `n=12` (a second wall of n panes), `make` (no shots),
// `top` (also scrolled so text lies under the header).
//   CLAUDE_CONFIG_DIR=/tmp/<dir> node scripts/dev/shot.mjs atwork one wall --home … --devices desk
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEV, connect, daemonBin } from "../lib.mjs";
import { openWorkspace } from "./workspace-wall.mjs";

const id = () => Math.random().toString(16).slice(2, 14).padEnd(12, "0");
const pane = (session) => ({ type: "pane", id: id(), content: { kind: "terminal", session } });
const split = (dir, children) => ({ type: "split", id: id(), dir, sizes: children.map(() => 1 / children.length), children });
const firstPane = (n) => (n.type === "pane" ? n.id : firstPane(n.children[0]));
const tabOf = (title, root) => ({ id: id(), title, root, focused: firstPane(root) });

// ---- conversations ----
const TALKS = [
  {
    title: "Fix the flaky checkout tests",
    ask: "The checkout tests fail about once in five runs on CI. Find out why and fix it properly, no retries.",
    turns: [
      ["Bash", { command: "pnpm vitest run checkout --reporter=dot", description: "Run the checkout tests" }, "............x...........\n\n1 failed, 23 passed (4.1 s)"],
      ["Read", { file_path: "/work/shop/src/checkout/clock.ts" }, "     1\timport { now } from './time';\n     2\t\n     3\texport function expiresIn(cart) {\n     4\t  return cart.reservedUntil - now();\n     5\t}\n"],
      "The reservation timer reads the real clock while the test moves a fake one. When a test starts in the last milliseconds of a second, `expiresIn` rounds down and the cart counts as expired.\n\n## What I will change\n\n1. `expiresIn` takes the clock as an argument.\n2. The fixture freezes time **before** it builds the cart.\n3. One test covers the edge: a cart that expires this very millisecond.\n\n| File | Change |\n| --- | --- |\n| `src/checkout/clock.ts` | clock passed in |\n| `test/fixtures/cart.ts` | freezes time first |\n| `test/checkout.test.ts` | new edge case |",
      ["Edit", { file_path: "/work/shop/src/checkout/clock.ts", old_string: "export function expiresIn(cart) {\n  return cart.reservedUntil - now();\n}", new_string: "export function expiresIn(cart, clock = now) {\n  return cart.reservedUntil - clock();\n}" }, "The file has been updated."],
      "```ts\nexport function expiresIn(cart: Cart, clock: Clock = now) {\n  return cart.reservedUntil - clock();\n}\n\nexport const isExpired = (cart: Cart, clock?: Clock) =>\n  expiresIn(cart, clock) <= 0;\n```\n\nThe default keeps every caller as it is. Only the tests hand in their own clock.",
      ["Bash", { command: "for i in $(seq 1 50); do pnpm vitest run checkout; done", description: "Run the suite fifty times" }, "50 runs, 0 failures"],
      "Fifty runs in a row are green. The cause was the clock, not the network: the fixture froze time after the cart was already built, so its reservation could be one tick in the past.\n\nI also removed the two `retry: 3` lines in `vitest.config.ts`. They hid this for months.",
    ],
  },
  {
    title: "Write the release notes",
    ask: "Write the notes for 2.4 from the merged pull requests. Plain words, what changes for a customer, nothing internal.",
    turns: [
      ["Bash", { command: "gh pr list --state merged --search 'milestone:2.4' --limit 60", description: "List the merged pull requests" }, "38 pull requests"],
      "Thirty-eight pull requests, eleven of them matter to a customer. This is the draft:\n\n### New\n- **Gift cards** can be sent on a date you choose.\n- The order list has a search that also finds notes.\n\n### Better\n- The cart opens at once, even with two hundred items.\n- Addresses are checked while you type, not after you press Pay.\n\n### Fixed\n- A discount no longer disappears when you change the currency.\n- Receipts show the right time zone.",
      "Two of them need a picture: the gift card date and the search. Shall I take them from the staging shop?",
    ],
  },
  {
    title: "Speed up the search page",
    ask: "Search feels slow on phones. Measure first, then make it fast.",
    turns: [
      ["Grep", { pattern: "useSearch", path: "/work/shop/src" }, "src/search/Page.tsx:18\nsrc/search/useSearch.ts:4\nsrc/header/Quick.tsx:31"],
      "Measured on a mid-range phone, typing the word *lamp*:\n\n| Step | Time |\n| --- | --- |\n| Request | 90 ms |\n| Parse | 14 ms |\n| Render 240 rows | **610 ms** |\n\nThe network is not the problem. Every letter renders all 240 rows, and every row builds its price formatter again.",
      ["Edit", { file_path: "/work/shop/src/search/Row.tsx", old_string: "const fmt = new Intl.NumberFormat(locale, money);", new_string: "const fmt = moneyFormat(locale);" }, "The file has been updated."],
      "One formatter for the page brings a render to 180 ms. Next I keep only the rows on screen.",
    ],
  },
  {
    title: "Move billing to the new API",
    ask: "Move the billing module to the v3 API. Keep the old webhooks alive until March.",
    turns: [
      ["Read", { file_path: "/work/shop/src/billing/client.ts" }, "     1\timport { v2 } from '@pay/sdk';\n"],
      "The module uses six calls, four of them kept their shape in v3. `charges.create` and `refunds.list` changed.\n\nPlan:\n\n1. Add the v3 client next to the old one.\n2. Move the four easy calls.\n3. Rewrite the two others with tests against recorded answers.\n4. Leave `/hooks/v2` in place, marked with the date it goes.",
    ],
  },
];

function transcript(talk) {
  let t = Date.now() - 14 * 60_000;
  let n = 0;
  const ts = (d = 4000) => new Date((t += d)).toISOString();
  const usage = { input_tokens: 12, cache_creation_input_tokens: 400, cache_read_input_tokens: 48000, output_tokens: 180 };
  const asst = (content) => ({ type: "assistant", uuid: `a${++n}`, timestamp: ts(), message: { id: `m${n}`, role: "assistant", model: "claude-opus-5-5", content, usage } });
  const out = [{ type: "user", uuid: `u${++n}`, timestamp: ts(), message: { role: "user", content: talk.ask } }];
  for (const x of talk.turns) {
    if (typeof x === "string") out.push(asst([{ type: "text", text: x }]));
    else {
      const [name, input, result] = x;
      const tid = `t${++n}`;
      out.push(asst([{ type: "tool_use", id: tid, name, input }]));
      out.push({ type: "user", uuid: `r${++n}`, timestamp: ts(), message: { role: "user", content: [{ type: "tool_result", tool_use_id: tid, content: result }] } });
    }
  }
  return out.map((l) => JSON.stringify(l)).join("\n") + "\n";
}

// ---- terminal screens (ANSI) ----
const c = (code, s) => `\x1b[${code}m${s}\x1b[0m`;
const CODEX = [
  c(2, "╭──────────────────────────────────────────────╮"),
  `${c(2, "│")} ${c(1, ">_ Codex")} ${c(2, "(v0.98.0)")}                         ${c(2, "│")}`,
  c(2, "╰──────────────────────────────────────────────╯"),
  "",
  `${c(1, "›")} Port the import script to the new parser`,
  "",
  `${c(2, "•")} I will read the old script first, then compare both`,
  "  parsers on the sample files.",
  "",
  `${c(32, "•")} ${c(1, "Explored")}`,
  `  ${c(2, "└")} ${c(36, "Read")} import.py, parser_v2.py`,
  `    ${c(36, "Search")} ${c(2, "parse_row in src")}`,
  "",
  `${c(32, "•")} ${c(1, "Edited")} src/import.py ${c(32, "+18")} ${c(31, "-41")}`,
  `    12 ${c(31, "-for line in open(path):")}`,
  `    12 ${c(32, "+with Parser(path) as rows:")}`,
  `    13 ${c(32, "+    for row in rows:")}`,
  `    14      store(row)`,
  "",
  `${c(32, "•")} ${c(1, "Ran")} pytest tests/import -q`,
  `  ${c(2, "└")} 31 passed in 2.4s`,
  "",
  `${c(2, "•")} All samples give the same rows as before. The new`,
  "  parser also accepts files with a byte order mark.",
  "",
];
const SERVER = Array.from({ length: 26 }, (_, i) => {
  const paths = ["/", "/api/cart", "/search?q=lamp", "/api/prices", "/checkout", "/img/lamp.avif"];
  const ms = [12, 38, 91, 7, 64, 3][i % 6];
  return `${c(2, `10:4${i % 10}:${String((i * 7) % 60).padStart(2, "0")}`)} ${c(i % 9 === 4 ? 33 : 32, i % 9 === 4 ? "304" : "200")} ${c(36, "GET")} ${paths[i % 6].padEnd(18)} ${c(2, `${ms} ms`)}`;
});
const TESTS = [
  ` ${c("30;42", " PASS ")} src/cart/total.test.ts ${c(2, "(14 tests) 41 ms")}`,
  ` ${c("30;42", " PASS ")} src/cart/coupon.test.ts ${c(2, "(9 tests) 22 ms")}`,
  ` ${c("37;41", " FAIL ")} src/export/csv.test.ts ${c(2, "(6 tests | 1 failed)")}`,
  `   ${c(31, "× quotes a field that holds a line break")}`,
  "",
  `   ${c(31, 'expected "a\\nb" to be quoted')}`,
  `   ${c(2, "at src/export/csv.test.ts:48:11")}`,
  "",
  ` ${c(1, "Tests")}  ${c(31, "1 failed")} | ${c(32, "28 passed")}`,
];

const PROFILES = [["fclaude", "Claude Code", "claude"], ["fcodex", "Codex", "codex"], ["fgemini", "Gemini", "gemini"]];

/** The workspaces, made once per home. Returns { one, two, wall, tabs, <n>: id }. */
export async function makeWork(home, n = 0) {
  const cfg = process.env.CLAUDE_CONFIG_DIR;
  if (!cfg) throw new Error("set CLAUDE_CONFIG_DIR (the daemon's too), e.g. /tmp/na-x-claude");
  const conn = await connect(home, { name: "atwork", subscribe: true });
  const { req } = conn;
  const D = daemonBin();
  const dir = join(cfg, "projects", "na-atwork");
  const scratch = `${home}-work`;
  mkdirSync(dir, { recursive: true });
  mkdirSync(scratch, { recursive: true });
  for (const [pid, name, engine] of PROFILES) await req("profile_save", { profile: { id: pid, name, engine, command: join(DEV, "fake-cli.sh"), args: [], env: {}, icon: engine, builtin: false } });
  const found = (name) => conn.state()?.workspaces?.find((w) => w.name === name)?.id;
  const type = (sid, line) => req("term_write", { sid, data: `${line}\r` });

  /** One agent: its kind, its state, what its terminal shows. */
  const agent = async (ws, spec) => {
    const s = await req("session_start", { workspace_id: ws, profile_id: spec.profile, cols: 96, rows: 40 });
    await req("session_rename", { id: s.id, title: spec.title });
    await new Promise((r) => setTimeout(r, 350));
    const cmds = [];
    const hook = (ev, payload) => {
      const f = join(scratch, `${s.id}-${cmds.length}.json`);
      writeFileSync(f, JSON.stringify(payload));
      cmds.push(`${D} hook ${ev} < ${f} > /dev/null 2>&1`);
    };
    let file;
    if (spec.talk) {
      file = join(dir, `${s.id}.jsonl`);
      writeFileSync(file, transcript(spec.talk));
    }
    if (spec.profile !== "shell") {
      hook("UserPromptSubmit", { prompt: spec.talk?.ask ?? spec.title, ...(file && { transcript_path: file }) });
      if (spec.state === "needs") hook("PermissionRequest", { tool_name: "Bash", tool_input: { command: "pnpm publish --tag next", description: "Publish the preview package" }, tool_use_id: "tp1", ...(file && { transcript_path: file }) });
      if (spec.state === "failed") hook("StopFailure", { error: "rate_limit", message: "Rate limit reached. Try again in 4 minutes.", ...(file && { transcript_path: file }) });
      if (spec.state === "done") hook("Stop", { last_assistant_message: "Done.", ...(file && { transcript_path: file }) });
    }
    const scr = join(scratch, `${s.id}.txt`);
    writeFileSync(scr, (spec.screen ?? []).join("\n") + "\n");
    const spin = spec.state === "working" ? `; (s=0; while :; do printf '\\r\\033[2K* Working (%ss - esc to interrupt)' $s; s=$((s+1)); sleep 1; done)` : "";
    writeFileSync(join(scratch, `${s.id}.sh`), `${cmds.join("\n")}\nclear\ncat ${scr}\n${spin.slice(2)}\n`);
    await type(s.id, ` . ${join(scratch, `${s.id}.sh`)}`);
    return s.id;
  };
  const workspace = async (name) => {
    const path = `${home}-ws/${name}`;
    mkdirSync(path, { recursive: true });
    return (await req("workspace_add", { path, name })).id;
  };
  const save = (ws, tabs, active = 0) => req("layout_set", { workspace_id: ws, layout: { tabs, active_tab: tabs[active].id } });
  const chat = (i, state) => ({ profile: "fclaude", title: TALKS[i].title, talk: TALKS[i], state });
  const codex = (state, title = "Port the import script") => ({ profile: "fcodex", title, state, screen: CODEX });
  const server = { profile: "shell", title: "Dev server", screen: SERVER };
  const gemini = (state) => ({ profile: "fgemini", title: "Check the CSV export", state, screen: TESTS });

  const out = {};
  const make = async (name, fn) => (out[name] = found(name) ?? (await fn()));
  await make("shop", async () => {
    const ws = await workspace("shop");
    await save(ws, [tabOf("Main", pane(await agent(ws, chat(0, "done"))))]);
    return ws;
  });
  await make("importer", async () => {
    const ws = await workspace("importer");
    const a = await agent(ws, chat(2, "working"));
    const b = await agent(ws, codex("working"));
    await save(ws, [tabOf("Main", split("row", [pane(a), pane(b)]))]);
    return ws;
  });
  await make("storefront", async () => {
    const ws = await workspace("storefront");
    const s = [];
    for (const x of [chat(0, "working"), codex("done"), chat(1, "needs"), server, chat(3, "done"), gemini("failed")]) s.push(await agent(ws, x));
    await save(ws, [tabOf("Main", split("column", [split("row", s.slice(0, 3).map(pane)), split("row", s.slice(3).map(pane))]))]);
    return ws;
  });
  await make("mobile-app", async () => {
    const ws = await workspace("mobile-app");
    const a = await agent(ws, chat(2, "done"));
    const b = await agent(ws, server);
    const d = await agent(ws, codex("needs", "Upgrade the build tools"));
    await save(ws, [tabOf("Search", pane(a)), tabOf("Server", pane(b)), tabOf("Build", pane(d))]);
    return ws;
  });
  if (n)
    await make(`crowd-${n}`, async () => {
      const ws = await workspace(`crowd-${n}`);
      const kinds = [chat(0, "working"), codex("working"), chat(1, "working"), gemini("working"), chat(2, "done"), server, chat(3, "working"), codex("done", "Clean up feature flags")];
      const s = [];
      for (let i = 0; i < n; i++) s.push(await agent(ws, i === 6 ? chat(1, "needs") : kinds[i % kinds.length]));
      const cols = Math.ceil(Math.sqrt(n));
      const rows = [];
      for (let i = 0; i < n; i += cols) rows.push(split("row", s.slice(i, i + cols).map(pane)));
      await save(ws, [tabOf("Main", split("column", rows))]);
      return ws;
    });
  await new Promise((r) => setTimeout(r, 1200));
  conn.close();
  return { one: out.shop, two: out.importer, wall: out.storefront, tabs: out["mobile-app"], crowd: out[`crowd-${n}`] };
}

export default async ({ p, shot, sleep, phone, home, args }) => {
  const n = Number(args.find((a) => a.startsWith("n="))?.slice(2) ?? 0);
  const W = await makeWork(home, n);
  if (args.includes("make") || phone) return;
  const want = ["one", "two", "wall", "tabs"].filter((x) => args.includes(x));
  await p.evaluate(() => {
    localStorage.setItem("na-usage-notice", "1");
    const cur = JSON.parse(localStorage.getItem("neuralagent.ui") ?? '{"state":{},"version":0}');
    cur.state = { ...cur.state, claudeView: true };
    localStorage.setItem("neuralagent.ui", JSON.stringify(cur));
  });
  for (const w of [...(want.length ? want : ["one", "two", "wall", "tabs"]), ...(n ? ["crowd"] : [])]) {
    await openWorkspace(p, W[w], sleep);
    await p.mouse.move(700, 893);
    await sleep(900);
    await shot(w);
    if (args.includes("top")) {
      await p.evaluate(() => document.querySelectorAll(".cc-scroll").forEach((e) => e.scrollTo(0, e.scrollHeight * 0.35)));
      await sleep(700);
      await shot(`${w}-under`);
    }
  }
};
