// The network guard: no test talks to anything but this computer. Runs a command, lets it reach
// localhost and Unix sockets only, and is red at the end when anything tried to get out, even if the
// code hid the error.
//
//   node scripts/net/guard.mjs <command> [args…]
//
// `pnpm test`, `pnpm check:ui`, `cargo test` (.cargo/config.toml) and the scripts that import
// self.mjs run under it. `NA_NET=open` in front of a command switches it off, for a run that has to reach
// something real (a real model, a release server). It has three layers:
// - Node: node.cjs in every Node process, also children and workers.
// - Everything else on Linux: hook.c in every process (Rust tests, the daemon, git, …).
// - Everywhere: a proxy that writes down and refuses. Browsers get it as a switch, reqwest, ureq,
//   curl, git and most CLIs read it from the environment.
// Not covered: a statically linked program that ignores the proxy, a process started with an empty
// environment, and on macOS and Windows a Rust or C program that opens a connection itself.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, appendFileSync } from "node:fs";
import { createServer } from "node:net";
import { constants, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const at = (f) => fileURLToPath(new URL(f, import.meta.url));
const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error("usage: node scripts/net/guard.mjs <command> [args…]");
  process.exit(2);
}

const open = process.env.NA_NET === "open";
const outer = open || !!process.env.NA_NET_LOG; // inside a guarded run: that one writes down and decides
if (open && !process.env.NA_NET_LOG) console.error("network guard: off (NA_NET=open), this run may leave the computer");
const dir = outer ? "" : mkdtempSync(join(tmpdir(), "na-net-"));
const log = join(dir, "log.txt");
if (!outer) await setUp();

async function setUp() {
  writeFileSync(log, "");
  const server = createServer((c) => {
    c.on("error", () => {});
    c.once("data", (d) => {
      appendFileSync(log, `through the proxy: ${d[0] === 5 ? "SOCKS" : String(d).split("\r\n")[0]}\n`);
      c.end("HTTP/1.1 403 Network guard\r\nconnection: close\r\n\r\n");
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  server.unref();
  const proxy = `http://127.0.0.1:${server.address().port}`;
  const env = { NA_NET_LOG: log, NA_NET_PROXY: proxy, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${JSON.stringify(at("node.cjs"))}`.trim(), npm_config_update_notifier: "false" };
  for (const k of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"]) env[k] = env[k.toLowerCase()] = proxy;
  env.NO_PROXY = env.no_proxy = "localhost,127.0.0.1,::1";
  if (process.platform === "linux") {
    const hook = join(dir, "hook.so");
    try {
      execFileSync("cc", ["-shared", "-fPIC", "-O1", "-o", hook, at("hook.c"), "-ldl"], { stdio: ["ignore", "ignore", "pipe"] });
      env.LD_PRELOAD = [hook, process.env.LD_PRELOAD].filter(Boolean).join(":");
    } catch (e) {
      if (process.env.CI) throw e;
      console.error("network guard: no C compiler, so only Node and programs that use a proxy are watched");
    }
  }
  env.NA_NET_ENV = JSON.stringify([...Object.keys(env), "NA_NET_ENV"]);
  Object.assign(process.env, env);
}

const child = spawn(cmd, args, { stdio: "inherit", shell: process.platform === "win32" && !/\.exe$/i.test(cmd) });
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => child.kill(s));
const code = await new Promise((r) => {
  child.on("error", (e) => (console.error(`network guard: ${cmd}: ${e.message}`), r(127)));
  child.on("exit", (c, signal) => r(c ?? 128 + (constants.signals[signal] ?? 0)));
});
if (outer) process.exit(code);

const tries = [...new Set(readFileSync(log, "utf8").split("\n").filter(Boolean))];
rmSync(dir, { recursive: true, force: true });
if (tries.length) {
  console.error(`\nNETWORK GUARD: red, even if everything above is green. This tried to leave the computer:\n${tries.map((t) => `  ${t}`).join("\n")}\nUse a stand-in on 127.0.0.1 (scripts/net/guard.mjs).`);
}
process.exit(code || (tries.length ? 1 : 0));
