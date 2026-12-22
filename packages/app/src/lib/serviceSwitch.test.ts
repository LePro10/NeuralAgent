import assert from "node:assert/strict";
import { test } from "node:test";
import type { Session } from "@neuralagent/protocol";
import { costLines, serviceSwitch, switchCost } from "./serviceSwitch.ts";

const s = (title: string, p: Partial<Session> = {}) =>
  ({ id: title, title, profile_id: "claude", status: "idle", alive: true, engine_session: "abc", ...p }) as Session;
const flush = () => new Promise((r) => setTimeout(r, 0));

function setup(list: Session[], upgrade: () => Promise<string> = async () => "2.0.0") {
  const subs = new Set<() => void>();
  const client = {
    state: { sessions: Object.fromEntries(list.map((x) => [x.id, x])) },
    honest: true,
    has() {
      return this.honest;
    },
    subscribe: (cb: () => void) => (subs.add(cb), () => void subs.delete(cb)),
  };
  let runs = 0;
  const sw = serviceSwitch({ client, app: Promise.resolve("2.0.0"), upgrade: () => (runs++, upgrade()) });
  sw.connected("1.0.0");
  const change = (id: string, p: Partial<Session>) => {
    client.state = { sessions: { ...client.state.sessions, [id]: { ...client.state.sessions[id]!, ...p } } };
    subs.forEach((f) => f());
  };
  return { sw, client, change, runs: () => runs };
}

test("only what would be cut off costs something", () => {
  const all = [s("resting"), s("busy", { status: "working" }), s("asks", { status: "waiting" }), s("new", { engine_session: undefined }), s("gone", { alive: false, status: "working" }), s("zsh", { profile_id: "shell" }), s("build", { profile_id: "shell", status: "working" }), s("setup", { profile_id: "install:codex" })];
  assert.deepEqual(switchCost(all, true), { working: ["busy", "asks"], commands: ["build", "setup"], fresh: ["new"] });
  // An older service cannot tell an idle terminal from a silent command.
  assert.deepEqual(switchCost(all, false).commands, ["zsh", "build", "setup"]);
  assert.deepEqual(costLines(switchCost([s("resting")], true)), []);
  assert.match(costLines(switchCost(all, true))[0]!, /^“busy” and “asks” are in the middle of something/);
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

test("asked to wait, it switches as soon as nothing works, with agents still open", async () => {
  const { sw, change, runs } = setup([s("a", { status: "working" }), s("b")]);
  await flush();
  sw.whenIdle(true);
  assert.equal(runs(), 0);
  assert.equal(sw.get().scheduled, true);
  change("a", { status: "done" });
  await flush();
  assert.equal(runs(), 1);
  assert.equal(sw.get().version, "2.0.0");
  assert.equal(sw.get().scheduled, false);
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
