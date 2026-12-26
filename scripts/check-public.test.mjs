// The probes of check-public.mjs: what it must find, and harmless text it must leave alone.
// The probes are put together here, so that this file carries none of them itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check, ownRunners, privateThings, shelvedInCode, shelvedNames } from "./check-public.mjs";

const at = (who, host) => `${who}@${host}`;
const ip = (...n) => n.join(".");

test("private things are found, whatever they are written in", () => {
  const probes = [
    `HOST=${ip(192, 168, 77, 5)}`,
    `connect to ${ip(10, 20, 30, 40)}:8080`,
    `<string>${ip(172, 20, 1, 9)}</string>`,
    `server ${ip(100, 101, 102, 103)};`,
    `"http://${ip(100, 64, 7, 7)}/api"`,
    `fd${"12"}:3456:789a::1`,
    `ssh ${at("admin", "nas-7")}`,
    `ssh -p 2222 -i key ${at("jo", "build-box" + ".lan")}`,
    `scp file ${at("backup", ip(93, 184, 216, 34))}:/srv`,
    `login: ${at("root", "db7.internal-net.org")}`,
    `write to ${at("jo.doe", "school-site.at")}`,
    `mailto:x <${at("jo", "club-page.info")}>`,
    `"${at("jo.doe+x", "mail.some-firm.co.uk")}"`,
    `http://${["printer", "fritz", "box"].join(".")}/`,
    `${["nas", "home", "arpa"].join(".")}`,
    `https://${["wiki", "internal"].join(".")}/start`,
    `cd ${["", "Users", "jdoe77", "code"].join("/")}`,
    `path = "${["", "home", "jdoe77", ".ssh"].join("/")}"`,
    `"${["C:", "Users", "jdoe77", "x"].join("\\\\")}"`,
  ];
  for (const p of probes) assert.equal(privateThings(p).length > 0, true, p);
});

test("harmless text is left alone", () => {
  const fine = [
    "http://127.0.0.1:1420 and 0.0.0.0, 192.0.2.10, 198.51.100.7, 203.0.113.9, 8.8.8.8",
    "version 10.2.3, 1.10.20.30.40 and v172.16.1",
    "range 192.168.0.0/16, 10.0.0.0/8, 100.64.0.0/10",
    "actions/checkout@v4, pnpm@12.16.1, @neuralagent/app, import x from '@scope/pkg'",
    "@media (width < 600px) { } @keyframes in { }  @Override public void x()",
    "icon@2x.png logo@3x.webp neuralagent@1.2.3.tgz",
    "you@example.com, a.b@mail.example.org, x@relay.test, noreply@some.org, git@github.com:me/repo.git",
    "ssh user@host, scp x me@192.0.2.7:, ssh me@example.com, ssh git@github.com, root@server.com",
    ".env.local, settings.local.json, ~/.local/share, state.internal, err.internal, home.tsx, window.home",
    "http://localhost:3000, host.docker.internal, tauri.localhost",
    "/home/me/shop, /Users/you/code, C:\\Users\\me\\x, ${root}/home/daemon.json, /home, /Users/Shared/x",
    "deadbeef fdab12 color: #fdfcfa; 12:34:56 fc: 1",
    "a@b, foo@bar",
  ];
  for (const f of fine) assert.deepEqual(privateThings(f), [], f);
});

test("shelved features are found in texts, not in comments or names of other things", () => {
  assert.equal(shelvedNames("Say “Hey Neural” and talk to Neural").length, 2);
  assert.deepEqual(shelvedNames("NeuralAgent, NeuralCore, Neural sign-in"), []);
  for (const l of ['detail: "Dictation and “Hey Neural”.",', "  <string>For a call with Neural.</string>", '<Row label="Call Neural" />', "`Ask Neural ${x}`"]) assert.equal(shelvedInCode(l).length, 1, l);
  for (const l of ["// the call with Neural", "/* “Hey Neural” */", '<!-- "Neural" -->', 'title: "NeuralAgent",', "Continue with Neural sign-in", 'import { NeuralPage } from "./NeuralPage";', '"Ask NeuralCore…"'])
    assert.deepEqual(shelvedInCode(l), [], l);
});

const flow = (runs, on = "on: push") => `name: X\n${on}\njobs:\n  a:\n    name: A\n${runs}\n    steps:\n      - run: echo\n`;
const own = "self-" + "hosted";

test("a job that is not on a GitHub runner is found, however it is written", () => {
  const bad = [
    `    runs-on: ${own}`,
    `    runs-on: [${own}, linux]`,
    `    runs-on:\n      - ${own}\n      - big`,
    `    runs-on:\n      group: home`,
    `    runs-on: { group: home }`,
    `    runs-on: "${own}"`,
    `    runs-on: Self-${"Hosted"}`,
    `    runs-on: "\\u0073elf-${"hosted"}"`,
    `    runs-on: big-box`,
    `    runs-on: \${{ github.event_name == 'push' && 'big-box' || 'ubuntu-latest' }}`,
    `    runs-on: \${{ matrix.os }}`,
    `    strategy:\n      matrix:\n        os: [ubuntu-latest, big-box]\n    runs-on: \${{ matrix.os }}`,
    `    strategy:\n      matrix:\n        include:\n          - { os: big-box, x: 1 }\n    runs-on: \${{ matrix.os }}`,
    `    "runs-on": big-box`,
    `    uses: other/repo/.github/workflows/x.yml@main`,
  ];
  for (const b of bad) for (const on of ["on: push", "on: [push, pull_request]", "on:\n  pull_request:"]) assert.ok(ownRunners(flow(b, on)).length > 0, b);
  assert.ok(ownRunners(`jobs: { a: { runs-on: big-box } }`).length > 0);
  // The second job counts too.
  assert.ok(ownRunners(flow("    runs-on: ubuntu-latest") + `  b:\n    runs-on: big-box\n`).length > 0);
});

test("jobs on GitHub runners are fine", () => {
  for (const g of [
    "    runs-on: ubuntu-latest",
    "    runs-on: ubuntu-22.04 # the oldest",
    '    runs-on: "windows-latest"',
    "    strategy:\n      matrix:\n        os: [ubuntu-latest, macos-latest]\n    runs-on: ${{ matrix.os }}",
    "    strategy:\n      matrix:\n        include:\n          - { os: macos-latest, target: x }\n          - { os: ubuntu-22.04, target: y }\n    runs-on: ${{ matrix.os }}",
  ])
    assert.deepEqual(ownRunners(flow(g)), [], g);
});

test("this repo is clean", () => assert.deepEqual(check(), []));
