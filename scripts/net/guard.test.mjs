// The guard itself: an attempt to leave makes a run red although the code hides the error and ends
// with 0. The addresses belong to documentation (RFC 5737), nobody answers there.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const guard = fileURLToPath(new URL("guard.mjs", import.meta.url));
/** Runs `code` in a Node process of its own, under a guard of its own (this test already has one). */
function run(code, { own = true } = {}) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^NA_NET|^NODE_|^LD_PRELOAD$|_proxy$/i.test(k)));
  if (!own) env.NA_NET = "open";
  // `blank`: apart from the guard of this process, whose log would make the whole run red.
  const r = spawnSync("node", [guard, process.execPath, "-e", code], { env: { ...env, ...blank }, encoding: "utf8" });
  return { status: r.status, said: r.stderr };
}
const blank = { NA_NET_LOG: "", NA_NET_PROXY: "", NODE_OPTIONS: "", LD_PRELOAD: "" };
const linux = process.platform === "linux";

const swallowed = {
  "a request": ["fetch('http://192.0.2.1/').catch(() => {})", /connection to 192\.0\.2\.1:80/],
  "a socket": ["require('net').connect(443, 'relay.example').on('error', () => {})", /connection to relay\.example:443/],
  "a name": ["require('dns').promises.resolve4('relay.example').catch(() => {})", /name relay\.example/],
  "a packet": ["require('dgram').createSocket('udp4').on('error', () => {}).send('x', 53, '192.0.2.1', () => process.exit(0))", /packet to 192\.0\.2\.1/],
  "a child with its own environment": ["require('child_process').spawnSync(process.execPath, ['-e', \"fetch('http://192.0.2.1/').catch(() => {})\"], { env: { PATH: process.env.PATH } })", /connection to 192\.0\.2\.1:80/],
  "a worker": ["new (require('worker_threads').Worker)(\"fetch('http://192.0.2.1/').catch(() => {})\", { eval: true })", /connection to 192\.0\.2\.1:80/],
  "git": ["require('child_process').spawnSync('git', ['ls-remote', 'http://192.0.2.1/x.git'])", /through the proxy: GET http:\/\/192\.0\.2\.1/],
  ...(linux && { "a program that knows no proxy": ["require('child_process').spawnSync('bash', ['-c', 'exec 3<>/dev/tcp/192.0.2.1/80'])", /connection to 192\.0\.2\.1:80 \(bash/] }),
};
for (const [what, [code, seen]] of Object.entries(swallowed)) {
  test(`${what} that leaves the computer makes the run red`, () => {
    const r = run(code);
    assert.match(r.said, seen);
    assert.equal(r.status, 1);
  });
}

/** Linux: one libc call with a v6 address, also where the computer has no IPv6. Ends with 7 if the call was let through. */
const v6 = (call, type, ip, port) => {
  const py = `import ctypes, socket as s, struct, sys
to = struct.pack("=HHI16sI", s.AF_INET6, s.htons(${port}), 0, s.inet_pton(s.AF_INET6, "${ip}"), 0)
fd, libc = s.socket(s.AF_INET, s.${type}), ctypes.CDLL(None)
sys.exit(7 if (${call === "connect" ? "libc.connect(fd.fileno(), to, 28)" : 'libc.sendto(fd.fileno(), b"x", 1, 0, to, 28)'}) >= 0 else 0)`;
  return run(`process.exit(require('child_process').spawnSync('python3', ['-c', ${JSON.stringify(py)}]).status)`);
};
test("Chrome's question for an IPv6 route is refused but is no try to leave; anything near it is", { skip: !linux }, () => {
  const [chrome, port] = ["2001:4860:4860::8888", 443];
  assert.deepEqual(v6("connect", "SOCK_DGRAM", chrome, port), { status: 0, said: "" });
  for (const [what, seen, ...call] of [
    ["a packet there", /packet to 2001:4860:4860::8888:443/, "sendto", "SOCK_DGRAM", chrome, port],
    ["a connection there", /connection to 2001:4860:4860::8888:443/, "connect", "SOCK_STREAM", chrome, port],
    ["another port", /connection to 2001:4860:4860::8888:53/, "connect", "SOCK_DGRAM", chrome, 53],
    ["another address", /connection to 2001:db8::1:443/, "connect", "SOCK_DGRAM", "2001:db8::1", port],
  ]) {
    const r = v6(...call);
    assert.match(r.said, seen, what);
    assert.equal(r.status, 1, what);
  }
});

test("this computer can be reached, and the command's own result counts", () => {
  const local = "const s = require('http').createServer((q, a) => a.end()).listen(0, '127.0.0.1', async () => { for (const h of ['127.0.0.1', 'localhost']) await fetch(`http://${h}:${s.address().port}`); s.close(); s.closeAllConnections(); })";
  assert.deepEqual(run(local), { status: 0, said: "" });
  assert.equal(run("process.exit(7)").status, 7);
});

test("only NA_NET=open switches it off, and says so", () => {
  const r = run("process.exit(process.env.NA_NET_LOG ? 1 : 0)", { own: false });
  assert.equal(r.status, 0);
  assert.match(r.said, /off \(NA_NET=open\)/);
});

test("cargo's test programs run guarded, wherever cargo puts them; cargo run does not", { skip: process.platform === "win32" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "na-net-cargo-"));
  try {
    for (const [path, guarded] of [["target/debug/deps/x-5333b9efb82e17b9", true], ["target/debug/build/na-crypto/5333b9efb82e17b9/out/x-5333b9efb82e17b9", true], ["target/debug/x", false]]) {
      const program = join(dir, path);
      mkdirSync(dirname(program), { recursive: true });
      // (Not a copy of /bin/sh: macOS kills copies of its own programs.)
      writeFileSync(program, '#!/bin/sh\ntest -n "$NA_NET_LOG"\n', { mode: 0o755 });
      const r = spawnSync(fileURLToPath(new URL("cargo-run.sh", import.meta.url)), [program], { env: { ...process.env, ...blank }, encoding: "utf8" });
      assert.equal(r.status, guarded ? 0 : 1, `${path}: ${r.stderr}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
