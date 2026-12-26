// How many files and connections does the service keep open, and do they go away again?
//
//   node scripts/dev/open-files.mjs [--terminals 24] [--rounds 4] [--bin neuralagentd] [--limit 256]
//
// Starts its own test daemon (with the limit macOS gives a program, 256) and, round after round, opens
// terminals, chats, folders, uploads and changes, connects and drops clients (also without a goodbye),
// closes everything again and counts by kind with `lsof`. The number after closing must be the same in
// every round; a number that climbs is a leak. Exit code 1 then.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { cleanEnv, connect, daemonBin, sleep, waitForFile } from "./lib.mjs";

const { values: o } = parseArgs({
  options: {
    terminals: { type: "string", default: "24" },
    rounds: { type: "string", default: "4" },
    limit: { type: "string", default: "256" },
    bin: { type: "string", default: daemonBin() },
  },
});
const N = Number(o.terminals);
const home = mkdtempSync("/tmp/na-files-");
const claude = join(home, "claude");
const repo = join(home, "repo");
mkdirSync(join(claude, "projects"), { recursive: true });
mkdirSync(repo);
const git = (...a) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.invalid", ...a], { stdio: "ignore" });
git("init", "-q", "-b", "main");
writeFileSync(join(repo, "a.txt"), "one\n");
git("add", ".");
git("commit", "-qm", "init");
// A stand-in agent: tells the service where its conversation is, as the hooks of Claude do.
const cli = join(home, "agent.sh");
writeFileSync(cli, "#!/bin/sh\necho ready\nexec cat\n", { mode: 0o755 });

const daemon = spawn("/bin/sh", ["-c", `ulimit -S -n ${Number(o.limit)}; exec "$0"`, o.bin], {
  env: cleanEnv({ NEURALAGENT_HOME: home, CLAUDE_CONFIG_DIR: claude, NEURALAGENT_TELEMETRY: "0" }),
  stdio: "ignore",
});

/** Open now, by kind. */
function open() {
  const kinds = {};
  let all = 0;
  for (const line of execFileSync("lsof", ["-n", "-P", "-a", "-p", String(daemon.pid), "-d", "0-99999", "-F", "tn"], { encoding: "utf8" }).split("\nf").slice(1)) {
    const type = /\nt(.*)/.exec(line)?.[1] ?? "?";
    const name = /\nn(.*)/.exec(line)?.[1] ?? "";
    const kind = name.includes("ptmx") || name.includes("/pts") ? "terminal" : /^IPv|^sock|TCP/.test(type) ? "network" : type === "REG" ? "file" : type;
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    all++;
  }
  return { all, kinds };
}
const say = (what, n) => console.log(`${what.padEnd(34)} ${String(n.all).padStart(4)}   ${Object.entries(n.kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}`);

let failed = false;
try {
  await waitForFile(join(home, "daemon.json"), 30_000);
  let c = await connect(home, { subscribe: true });
  await sleep(3000);
  const ws = await c.req("workspace_add", { path: repo });
  await c.req("profile_save", { profile: { id: "stand-in", name: "Agent", engine: "claude", command: cli, args: [], env: {}, icon: "claude", builtin: false } });
  const start = open();
  say("nothing open", start);
  const after = [];
  for (let round = 1; round <= Number(o.rounds); round++) {
    const ids = [];
    let refused = "";
    for (let i = 0; i < N && !refused; i++) {
      const p = { workspace_id: ws.id, profile_id: i % 3 === 2 ? "stand-in" : "shell", cols: 100, rows: 30, ...(i % 8 === 7 ? { worktree: true } : {}) };
      await c.req("session_start", p).then((s) => ids.push(s.id), (e) => (refused = e.message));
    }
    if (refused) {
      // (It takes no connection any more either: nothing below would get an answer.)
      say(`full at ${ids.length} terminals`, open());
      console.log(`  the next one: ${refused}`);
      failed = true;
      break;
    }
    for (const id of ids) await c.req("term_attach", { sid: id }).catch(() => {});
    // Chats (their conversation is looked at all the time), and leaving them.
    for (const id of ids.filter((_, i) => i % 3 === 2)) await c.req("cv_attach", { sid: id, features: ["tasks"] }).catch(() => {});
    for (let i = 0; i < 20; i++) {
      await Promise.all([c.req("file_list", { path: repo }).catch(() => {}), c.req("git_changes", { workspace_id: ws.id }).catch(() => {}), c.req("file_upload", { dir: repo, name: `u${i}.txt`, id: `u${round}-${i}`, offset: 0, data: "aGk=", last: i % 2 === 0 }).catch(() => {})]);
    }
    // Phones and windows that come and go, some without a word.
    for (let i = 0; i < 15; i++) {
      const k = await connect(home, { subscribe: true });
      for (const id of ids.slice(0, 4)) void k.req("term_attach", { sid: id }).catch(() => {});
      k.close();
    }
    const lost = spawn(process.execPath, ["-e", `import(${JSON.stringify(new URL("./lib.mjs", import.meta.url).href)}).then(async (l) => { for (let i = 0; i < 5; i++) await l.connect(${JSON.stringify(home)}, { subscribe: true }); console.log("up"); setInterval(() => {}, 1e6) })`], { stdio: ["ignore", "pipe", "ignore"] });
    await new Promise((r) => lost.stdout.once("data", r));
    lost.kill("SIGKILL");
    await sleep(1500);
    say(`round ${round}: ${ids.length} terminals`, open());
    // Some leave a program behind that outlives its terminal; half of them end by themselves, the others are closed.
    for (const id of ids.filter((_, i) => i % 6 < 2)) void c.req("term_write", { sid: id, data: "nohup sleep 45 &\r" }).catch(() => {});
    await sleep(700);
    for (const id of ids.filter((_, i) => i % 2)) void c.req("term_write", { sid: id, data: "\u0004" }).catch(() => {});
    await sleep(500);
    for (const id of ids) await c.req("session_close", { id }).catch(() => {});
    c.close();
    c = await connect(home, { subscribe: true });
    await sleep(4000);
    after.push(open());
    say(`round ${round}: all closed`, after.at(-1));
  }
  if (!failed) {
    const grown = after.at(-1).all - after[0].all;
    failed = grown > 2;
    console.log(failed ? `LEAK: ${grown} more than after the first round` : "nothing left behind");
  }
} finally {
  // (It ends its terminals one after the other.)
  const gone = new Promise((r) => daemon.once("exit", r));
  daemon.kill("SIGTERM");
  await Promise.race([gone, sleep(30_000).then(() => daemon.kill("SIGKILL"))]);
  rmSync(home, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
