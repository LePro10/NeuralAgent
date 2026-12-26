import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { DaemonClient, MAX_TYPED, PING_EVERY, PING_TIMEOUT, RETYPE_PAUSE, SEND_STALL, WAKE_TIMEOUT, type Transport } from "./client.ts";

/** A transport the test plays the daemon on. */
class Fake implements Transport {
  sent: any[] = [];
  closed = false;
  stale = mock.fn();
  sending?: () => number;
  onmessage: ((text: string) => void) | null = null;
  onclose: ((reason: string) => void) | null = null;
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {
    this.closed = true;
  }
  in(m: object) {
    this.onmessage?.(JSON.stringify(m));
  }
  last(t: string) {
    return this.sent.filter((m) => m.t === t).at(-1);
  }
}

const host = { name: "Mac", os: "macos" } as any;
const state = { workspaces: [], layouts: {}, sessions: {}, profiles: [] } as any;
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

/** A client whose `connect` hands out fresh fakes; the daemon side answers hello and sub. */
async function setup(features: string[] = [], run = "a") {
  const ts: Fake[] = [];
  const c = new DaemonClient(async () => {
    const t = new Fake();
    ts.push(t);
    return t;
  }, { kind: "web", name: "test" } as any);
  await flush();
  const t = ts[0]!;
  t.in({ t: "hello_ok", v: 1, daemon_version: "1", host, features, run });
  t.in({ t: "snapshot", seq: 5, state });
  return { c, ts };
}

test("a dead connection is noticed by the heartbeat and replaced at once", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup();
    assert.equal(c.status, "open");
    // Quiet but alive: a ping, answered, keeps it open.
    mock.timers.tick(PING_EVERY + 2000);
    assert.ok(ts[0]!.last("ping"), "pings after silence");
    ts[0]!.in({ t: "pong", at: 1 });
    mock.timers.tick(PING_TIMEOUT + 2000);
    assert.equal(c.status, "open");
    // Silent after the next ping: dead, the carrier is told, a new transport opens right away.
    mock.timers.tick(PING_EVERY + PING_TIMEOUT + 4000);
    await flush();
    assert.equal(ts[0]!.closed, true);
    assert.equal(ts[0]!.stale.mock.callCount(), 1);
    assert.equal(ts.length, 2, "reconnected without waiting for a backoff");
    // Resume: `sub since`, and the daemon's pong (nothing missed) makes it live again.
    ts[1]!.in({ t: "hello_ok", v: 1, daemon_version: "1", host, run: "a" });
    assert.deepEqual(ts[1]!.last("sub"), { t: "sub", since: 5 });
    assert.equal(c.status, "connecting");
    ts[1]!.in({ t: "pong", at: 2 });
    assert.equal(c.status, "open");
    assert.ok(c.state, "the state stayed through the reconnect");
    c.close();
  } finally {
    mock.timers.reset();
  }
});

test("requests made while reconnecting wait for the connection", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup();
    ts[0]!.onclose?.("gone");
    assert.equal(c.status, "offline");
    const r = c.req<string>({ m: "fs_roots" } as any);
    mock.timers.tick(10);
    await flush();
    const t = ts[1]!;
    t.in({ t: "hello_ok", v: 1, daemon_version: "1", host, run: "a" });
    await flush();
    const sent = t.last("req");
    assert.equal(sent?.req.m, "fs_roots", "sent once the connection is back");
    t.in({ t: "res", id: sent.id, ok: true, r: "ok" });
    assert.equal(await r, "ok");
    c.close();
  } finally {
    mock.timers.reset();
  }
});

test("poke checks an open connection quickly and reconnects a dead one", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup();
    c.poke();
    assert.ok(ts[0]!.last("ping"), "poke pings an open connection");
    mock.timers.tick(WAKE_TIMEOUT + 100);
    await flush();
    assert.equal(ts.length, 2, "no answer within the wake timeout: new connection");
    c.close();
  } finally {
    mock.timers.reset();
  }
});

test("a big upload on a slow uplink is not mistaken for a dead connection", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup();
    let out = 0;
    ts[0]!.sending = () => out;
    // A 2 MB request: at a slow uplink the daemon's answers wait behind it.
    void c.req({ m: "upload", p: { sid: "s", name: "a.jpg", data: "x".repeat(2_000_000) } } as any).catch(() => {});
    out = 1_500_000;
    mock.timers.tick(PING_EVERY + PING_TIMEOUT + 4000);
    await flush();
    assert.equal(ts.length, 1, "still the same connection while the upload goes out");
    assert.equal(c.status, "open");
    // Stuck for good (nothing moves, nothing arrives): dead after all.
    mock.timers.tick(SEND_STALL + 2000);
    await flush();
    assert.equal(ts.length, 2, "a stalled send ends in a reconnect");
    c.close();
  } finally {
    mock.timers.reset();
  }
});

test("a layout stands at once, and is saved one after the other", async () => {
  const { c, ts } = await setup();
  const layout = (focused: string) => ({ tabs: [{ id: "t", title: "Main", focused, root: { type: "pane", id: "p", content: { kind: "empty" } } }], active_tab: "t" }) as any;
  const reqs = () => ts[0]!.sent.filter((m) => m.t === "req");
  const one = c.req({ m: "layout_set", p: { workspace_id: "w", layout: layout("a") } });
  assert.equal(c.state!.layouts.w!.tabs[0]!.focused, "a", "shown before the daemon answered");
  const two = c.req({ m: "layout_set", p: { workspace_id: "w", layout: layout("b") } });
  assert.equal(reqs().length, 1, "the second waits: the daemon could take them in the other order");
  ts[0]!.in({ t: "ev", seq: 6, ev: { e: "layout_set", workspace_id: "w", layout: layout("a") } });
  assert.equal(c.state!.layouts.w!.tabs[0]!.focused, "b", "the echo of the first undoes the second");
  ts[0]!.in({ t: "res", id: reqs()[0].id, ok: true });
  await one;
  await flush();
  assert.equal(reqs().length, 2);
  // Not taken: what the daemon has stands again.
  ts[0]!.in({ t: "res", id: reqs()[1].id, ok: false, err: { code: "not_found", message: "no such workspace" } });
  await assert.rejects(two);
  assert.equal(c.state!.layouts.w!.tabs[0]!.focused, "a");
  c.close();
});

test("two views that open one conversation at the same moment both get it", async () => {
  const { c, ts } = await setup();
  const t = ts[0]!;
  const seen: Record<string, unknown[]> = { row: [], pane: [], late: [] };
  const sink = (k: string) => ({ reset: (r: any) => void seen[k]!.push(r.prompt?.id ?? null), event: () => {} });
  const answer = async (n: number, id: string) => {
    t.in({ t: "res", id: t.sent.filter((m) => m.req?.m === "cv_attach")[n].id, ok: true, r: { messages: [], more: false, meta: {}, prompt: { id } } });
    await flush();
  };
  c.attachCv("s1", sink("row"));
  c.attachCv("s1", sink("pane"));
  await flush();
  await answer(0, "older");
  await answer(1, "newest");
  assert.deepEqual([seen.row, seen.pane], [["newest"], ["newest"]], "nobody is left without the question");
  // A third starts the stream anew: what the old one had left to say is in this page, for all of them.
  c.attachCv("s1", sink("late"));
  await flush();
  await answer(2, "third");
  assert.deepEqual([seen.row, seen.late], [["newest", "third"], ["third"]]);
  c.close();
});

/** A daemon with one terminal that takes `term_write` as the real one does; answers the first `answers`. */
function terminal(t: Fake, got: { text: string; last: number }, answers = Infinity) {
  const real = t.send.bind(t);
  t.send = (text) => {
    real(text);
    const m = JSON.parse(text);
    if (m.t !== "req" || m.req.m !== "term_write") return;
    const { data, n } = m.req.p;
    if (n === undefined || n > got.last) got.text += data;
    if (n !== undefined) got.last = Math.max(got.last, n);
    if (answers-- > 0) queueMicrotask(() => t.in({ t: "res", id: m.id, ok: true }));
  };
}
function back(t: Fake) {
  t.in({ t: "hello_ok", v: 1, daemon_version: "1", host, features: ["typed_once"], run: "a" });
  t.in({ t: "pong", at: 1 });
}
const KEYS = Array.from({ length: 200 }, (_, i) => "abcdefghijklmnopqrstuvwxyz"[i % 26]!).join("");

test("200 keys arrive in order and once, also when the connection drops on the way", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup(["typed_once"]);
    const got = { text: "", last: 0 };
    // The computer takes everything, but only the first 20 answers come through.
    terminal(ts[0]!, got, 20);
    let done = 0;
    const all = [...KEYS].map((k, i) => {
      if (i === 100) ts[0]!.onclose?.("gone");
      return c.type("s", k).then(() => done++);
    });
    await flush();
    for (let i = 0; ts.length < 2 && i < 50; i++) {
      mock.timers.tick(100);
      await flush();
    }
    // While the new connection says hello, typing goes on: it must not overtake what waits.
    const more = c.type("s", "!");
    terminal(ts[1]!, got);
    back(ts[1]!);
    await Promise.all([...all, more]);
    assert.equal(got.text, KEYS + "!");
    assert.equal(done, 200);
    c.close();
  } finally {
    mock.timers.reset();
  }
});

test("an older computer gets one piece of input after the other", async () => {
  const { c, ts } = await setup();
  const got = { text: "", last: 0 };
  terminal(ts[0]!, got);
  const all = [...KEYS, "\r"].map((k) => c.type("s", k));
  const writes = () => ts[0]!.sent.filter((m) => m.req?.m === "term_write");
  assert.equal(writes().length, 1, "the second waits for the first");
  await Promise.all(all);
  assert.equal(got.text, KEYS + "\r");
  assert.equal(writes().at(-1).req.p.data, "\r", "Enter stays on its own");
  assert.ok(!("n" in writes()[0].req.p));
  c.close();
});

test("input typed while the computer was away for long is dropped and said so", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup(["typed_once"]);
    const got = { text: "", last: 0 };
    const lost = mock.fn();
    c.onLostInput(lost);
    terminal(ts[0]!, got);
    ts[0]!.onclose?.("gone");
    const typed = c.type("s", "y\r");
    const failed = assert.rejects(typed, /Type it again/);
    mock.timers.setTime(Date.now() + 60_000);
    mock.timers.tick(5000);
    await flush();
    terminal(ts.at(-1)!, got);
    back(ts.at(-1)!);
    await failed;
    assert.equal(lost.mock.callCount(), 1);
    await c.type("s", "ls");
    assert.equal(got.text, "ls");
    c.close();
  } finally {
    mock.timers.reset();
  }
});

/** The daemon died and started again: another `run`, and a snapshot instead of a replay. */
function reborn(t: Fake, run: string) {
  t.in({ t: "hello_ok", v: 1, daemon_version: "1", host, features: ["typed_once"], run });
  t.in({ t: "snapshot", seq: 1, state });
}

test("a line that began before the computer's service died is never finished in the new one", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup(["typed_once"], "one");
    const told: string[] = [];
    c.onLostInput((why) => told.push(why));
    const old = { text: "", last: 0 };
    const got = { text: "", last: 0 };
    terminal(ts[0]!, old);
    await c.type("half", "echo safe; ");
    await c.type("whole", "ls\r");
    ts[0]!.onclose?.("gone");
    // Typing goes on, over the restart and after it.
    const failed = [assert.rejects(c.type("half", "rm "), /started anew/)];
    mock.timers.tick(10);
    await flush();
    terminal(ts[1]!, got);
    reborn(ts[1]!, "two");
    for (const k of ["x", "\r"]) {
      mock.timers.tick(300);
      failed.push(assert.rejects(c.type("half", k), /started anew/), assert.rejects(c.type("whole", k), /started anew/));
    }
    await Promise.all(failed);
    assert.equal(got.text, "");
    assert.deepEqual(told, ["restarted", "restarted"], "once at the start, once for the terminal that had nothing open");
    mock.timers.tick(RETYPE_PAUSE);
    await c.type("half", "pwd\r");
    assert.equal(got.text, "pwd\r");
    c.close();
  } finally {
    mock.timers.reset();
  }
});

test("a short break without a restart loses nothing, and old lines are nobody's worry", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup(["typed_once"], "one");
    const told: string[] = [];
    c.onLostInput((why) => told.push(why));
    const got = { text: "", last: 0 };
    terminal(ts[0]!, got);
    await c.type("s", "make\r");
    await c.type("s", "\x1b[12;5R"); // the terminal answers a question by itself
    ts[0]!.onclose?.("gone");
    const more = c.type("s", "ls");
    mock.timers.tick(10);
    await flush();
    terminal(ts[1]!, got);
    reborn(ts[1]!, "one");
    await more;
    await c.type("s", "\r");
    assert.equal(got.text, "make\r\x1b[12;5Rls\r");
    mock.timers.tick(60_000);
    await flush();
    const t = ts.at(-1)!;
    t.onclose?.("gone");
    mock.timers.tick(10);
    await flush();
    terminal(ts.at(-1)!, got);
    reborn(ts.at(-1)!, "two");
    await c.type("s", "pwd\r");
    assert.ok(got.text.endsWith("pwd\r"));
    assert.deepEqual(told, []);
    c.close();
  } finally {
    mock.timers.reset();
  }
});

test("a big paste goes in pieces, a huge one not at all", async () => {
  const { c, ts } = await setup(["typed_once"]);
  const got = { text: "", last: 0 };
  terminal(ts[0]!, got);
  const told: string[] = [];
  c.onLostInput((why) => told.push(why));
  await assert.rejects(c.type("s", "z".repeat(MAX_TYPED + 1)), /too much text/);
  const big = "a" + "👩‍💻漢".repeat(200_000);
  await Promise.all([c.type("s", big), c.type("s", "\r")]);
  assert.equal(got.text, big + "\r");
  const sizes = ts[0]!.sent.filter((m) => m.req?.m === "term_write").map((m) => m.req.p.data.length);
  assert.ok(sizes.length > 5 && Math.max(...sizes) < 300_000, `pieces of ${Math.max(...sizes)}`);
  assert.deepEqual(told, ["too_much"]);
  // Any other request that would end the connection is refused before it is sent.
  await assert.rejects(c.req({ m: "session_prompt", p: { id: "s", text: "漢".repeat(6_000_000) } }), /too big/);
  assert.equal(c.status, "open");
  c.close();
});

test("requests made while connecting go out in the order they were made", async () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  try {
    const { c, ts } = await setup();
    ts[0]!.onclose?.("gone");
    void c.req({ m: "one" } as any).catch(() => {});
    void c.req({ m: "two" } as any).catch(() => {});
    mock.timers.tick(10);
    await flush();
    // The transport is there, the computer has not said hello yet.
    void c.req({ m: "three" } as any).catch(() => {});
    ts[1]!.in({ t: "hello_ok", v: 1, daemon_version: "1", host, run: "a" });
    void c.req({ m: "four" } as any).catch(() => {});
    await flush();
    assert.deepEqual(ts[1]!.sent.filter((m) => m.t === "req").map((m) => m.req.m), ["one", "two", "three", "four"]);
    c.close();
  } finally {
    mock.timers.reset();
  }
});

for (const features of [[], ["typed_once"]])
  test(`letters typed while the connection comes back arrive in their order (${features.length ? "numbered" : "an older computer"})`, async () => {
    mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
    try {
      const { c, ts } = await setup(features);
      const got = { text: "", last: 0 };
      ts[0]!.onclose?.("gone");
      c.write("s", "l");
      mock.timers.tick(10);
      await flush();
      // The new connection stands, its hello is still on the way.
      terminal(ts[1]!, got);
      c.write("s", "s");
      ts[1]!.in({ t: "hello_ok", v: 1, daemon_version: "1", host, features, run: "a" });
      c.write("s", "\r");
      for (let i = 0; i < 5; i++) await flush();
      assert.equal(got.text, "ls\r");
      c.close();
    } finally {
      mock.timers.reset();
    }
  });

test("a computer that keeps the order of layouts itself gets them at once", async () => {
  const { c, ts } = await setup(["typed_once"]);
  const layout = (focused: string) => ({ tabs: [{ id: "t", title: "Main", focused, root: { type: "pane", id: "p", content: { kind: "empty" } } }], active_tab: "t" }) as any;
  const reqs = () => ts[0]!.sent.filter((m) => m.t === "req");
  const one = c.req({ m: "layout_set", p: { workspace_id: "w", layout: layout("a") } });
  const two = c.req({ m: "layout_set", p: { workspace_id: "w", layout: layout("b") } });
  assert.equal(reqs().length, 2);
  // The older one is refused: the newer one of ours still stands.
  ts[0]!.in({ t: "res", id: reqs()[0].id, ok: false, err: { code: "internal", message: "disk full" } });
  await assert.rejects(one);
  assert.equal(c.state!.layouts.w!.tabs[0]!.focused, "b");
  ts[0]!.in({ t: "res", id: reqs()[1].id, ok: true });
  await two;
  c.close();
});

test("a daemon that started anew sends its whole state, and so does one that does not say", async () => {
  for (const run of ["b", undefined]) {
    const { c, ts } = await setup();
    ts[0]!.onclose?.("gone");
    await new Promise((r) => setTimeout(r, 5));
    const t = ts[1]!;
    t.in({ t: "hello_ok", v: 1, daemon_version: "1", host, run });
    assert.deepEqual(t.last("sub"), { t: "sub" }, `run ${run}`);
    t.in({ t: "snapshot", seq: 2, state: { ...state, settings: "new" } });
    assert.equal(c.state?.settings, "new");
    t.in({ t: "ev", seq: 3, ev: { e: "workspace_upsert", workspace: { id: "w" } } });
    assert.equal(c.state?.workspaces.length, 1, "events go on from there");
    c.close();
  }
});
