import assert from "node:assert/strict";
import { test } from "node:test";
import type { Session } from "@neuralagent/protocol";
import { costLines, serviceSwitch, switchCost, waitsFor } from "./serviceSwitch.ts";

const s = (title: string, p: Partial<Session> = {}) =>
  ({ id: title, title, profile_id: "claude", status: "idle", alive: true, engine_session: "abc", ...p }) as Session;
const flush = () => new Promise((r) => setTimeout(r, 0));
const calm = () => new Promise((r) => setTimeout(r, 60));

function setup(list: Session[], upgrade: () => Promise<string> = async () => "2.0.0") {
  const subs = new Set<() => void>();
  const client = {
    state: { sessions: Object.fromEntries(list.map((x) => [x.id, x])) },
    subscribe: (cb: () => void) => (subs.add(cb), () => void subs.delete(cb)),
  };
  let runs = 0;
  const sw = serviceSwitch({ client, app: Promise.resolve("2.0.0"), upgrade: () => (runs++, upgrade()), calmMs: 20 });
  sw.connected("1.0.0");
  const change = (id: string, p: Partial<Session>) => {
    client.state = { sessions: { ...client.state.sessions, [id]: { ...client.state.sessions[id]!, ...p } } };
    subs.forEach((f) => f());
  };
  return { sw, client, change, runs: () => runs };
}

const shell = (id: string, running?: string[], p: Partial<Session> = {}) => s(id, { title: "Terminal", profile_id: "shell", cwd: "/home/me/shop", running, ...p });

test("only what would be cut off costs something", () => {
  const all = [s("resting"), s("busy", { status: "working" }), s("asks", { status: "waiting" }), s("new", { engine_session: undefined }), s("gone", { alive: false, status: "working" }), s("setup", { profile_id: "install:codex" })];
  assert.deepEqual(switchCost(all), { working: ["busy", "asks"], commands: ["setup"], fresh: ["new"] });
  assert.deepEqual(costLines(switchCost([s("resting"), shell("idle", [])])), []);
  assert.match(costLines(switchCost(all))[0]!, /^“busy” and “asks” are in the middle of something/);
});

test("everything that runs in a terminal is named, also what does not work right now", () => {
  const all = [shell("1", ["vim"]), shell("2", ["node"], { cwd: "/home/me/api/" }), shell("3", ["sleep", "python3"]), shell("4", ["node"], { cwd: "C:\\code\\api" }), shell("5", [])];
  const cost = switchCost(all);
  assert.deepEqual(cost.commands, ["vim in shop", "node in api", "sleep in shop", "python3 in shop", "node in api"]);
  assert.deepEqual(costLines(cost), ["Running in terminals: vim in shop, 2 × node in api, sleep in shop and python3 in shop. They stop, and anything not saved in them is lost."]);
  assert.equal(waitsFor(cost), "vim in shop and 4 more");
  // An older service, a terminal over SSH: nobody knows, so it is asked about.
  assert.deepEqual(switchCost([shell("old")]).commands, ["a terminal in shop"]);
});

test("nothing is switched unasked while something runs; it happens by itself when nothing does", async () => {
  const { sw, change, runs } = setup([s("a"), s("b")]);
  await flush();
  assert.equal(sw.get().waiting, true);
  assert.equal(runs(), 0);
  change("a", { alive: false });
  assert.equal(runs(), 0);
  change("b", { alive: false });
  await flush();
  assert.equal(runs(), 1);
  assert.deepEqual([sw.get().version, sw.get().waiting, sw.get().switching], ["2.0.0", false, false]);
});

test("asked to wait, it switches once nothing is busy, with agents still open", async () => {
  const { sw, change, runs } = setup([s("a", { status: "working" }), s("b")]);
  await flush();
  sw.whenIdle(true);
  await calm();
  assert.equal(runs(), 0);
  assert.equal(sw.get().scheduled, true);
  change("a", { status: "done" });
  assert.equal(runs(), 0, "not the moment it is done");
  await calm();
  assert.equal(runs(), 1);
  assert.equal(sw.get().version, "2.0.0");
  assert.equal(sw.get().scheduled, false);
});

test("asked to wait, it never ends an open editor, server or background job", async () => {
  const { sw, change, runs } = setup([shell("build", ["make"], { status: "working" }), shell("edit", ["vim"]), shell("bg", ["sleep"])]);
  await flush();
  sw.whenIdle(true);
  change("build", { running: [], status: "idle" });
  await calm();
  assert.equal(runs(), 0, "vim and sleep are open");
  change("edit", { running: [] });
  change("bg", { running: [] });
  // The next command starts before it has been calm for long enough.
  change("build", { running: ["make"], status: "working" });
  await calm();
  assert.equal(runs(), 0);
  change("build", { running: [], status: "idle" });
  await calm();
  assert.equal(runs(), 1);
});

test("now means now, once; a failed switch waits for Retry", async () => {
  let fail = true;
  const { sw, change, runs } = setup([s("a", { status: "working" })], async () => {
    if (fail) throw new Error("timed out");
    return "2.0.0";
  });
  await flush();
  sw.now();
  sw.now();
  assert.equal(runs(), 1);
  await flush();
  assert.equal(sw.get().error, "timed out");
  change("a", { alive: false });
  await flush();
  assert.equal(runs(), 1, "not again by itself");
  fail = false;
  sw.retry();
  await flush();
  assert.equal(sw.get().version, "2.0.0");
  sw.now();
  assert.equal(runs(), 2, "nothing to do on the new version");
});
