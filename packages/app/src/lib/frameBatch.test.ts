import assert from "node:assert/strict";
import { test } from "node:test";
import { frameBatched, sharedFrame, type FrameClock } from "./frameBatch.ts";

function fakeClock() {
  const frames = new Map<number, () => void>();
  const timers = new Map<number, () => void>();
  let id = 0;
  const clock: FrameClock = {
    frame: (f) => (frames.set(++id, f), id),
    cancelFrame: (i) => void frames.delete(i),
    later: (f) => (timers.set(++id, f), id),
    cancelLater: (i) => void timers.delete(i as number),
  };
  const run = (m: Map<number, () => void>) => {
    const fs = [...m.values()];
    m.clear();
    for (const f of fs) f();
  };
  return { clock, frame: () => run(frames), timeout: () => run(timers), frames, timers };
}

function source() {
  const ls = new Set<(now?: boolean) => void>();
  return { subscribe: (l: (now?: boolean) => void) => (ls.add(l), () => void ls.delete(l)), emit: (now?: boolean) => ls.forEach((l) => l(now)), size: () => ls.size };
}

test("frameBatched: turns a burst into one notification on the next frame", () => {
  const c = fakeClock();
  const s = source();
  const sub = frameBatched(s.subscribe, c.clock);
  let a = 0;
  let b = 0;
  sub(() => a++);
  sub(() => b++);
  assert.equal(s.size(), 1);
  for (let i = 0; i < 12; i++) s.emit();
  assert.equal(a, 0);
  c.frame();
  assert.deepEqual([a, b], [1, 1]);
  // The backup timer of that burst was cancelled.
  assert.equal(c.timers.size, 0);
  s.emit();
  c.frame();
  assert.equal(a, 2);
});

test("frameBatched: what one's own hand did does not wait for the frame", () => {
  const c = fakeClock();
  const s = source();
  const sub = frameBatched(s.subscribe, c.clock);
  let n = 0;
  sub(() => n++);
  s.emit(true);
  assert.equal(n, 1);
  // It takes along what was waiting.
  s.emit();
  s.emit(true);
  c.frame();
  c.timeout();
  assert.equal(n, 2);
});

test("frameBatched: still notifies without frames (hidden window)", () => {
  const c = fakeClock();
  const s = source();
  const sub = frameBatched(s.subscribe, c.clock);
  let n = 0;
  sub(() => n++);
  s.emit();
  s.emit();
  c.timeout();
  assert.equal(n, 1);
  assert.equal(c.frames.size, 0);
});

test("frameBatched: unsubscribes upstream with the last listener and drops a pending flush", () => {
  const c = fakeClock();
  const s = source();
  const sub = frameBatched(s.subscribe, c.clock);
  let n = 0;
  const off = sub(() => n++);
  s.emit();
  off();
  assert.equal(s.size(), 0);
  c.frame();
  c.timeout();
  assert.equal(n, 0);
});

// ── the shared frame ──

function host() {
  let t = 0;
  let work = 0;
  const frames: (() => void)[] = [];
  const timers = new Map<number, { at: number; f: () => void }>();
  let id = 0;
  const h = { now: () => t, frame: (f: () => void) => void frames.push(f), later: (f: () => void, ms: number) => (timers.set(++id, { at: t + ms, f }), id), cancelLater: (x: unknown) => void timers.delete(x as number), hide: false, hidden: () => h.hide };
  return {
    h,
    cost: (ms: number) => (work = ms),
    /** Time passes in steps of 10 ms; a picture is made in each (none while hidden). */
    pass: (ms: number) => {
      for (const end = t + ms; t < end; ) {
        t += 10;
        if (!h.hide) for (const f of frames.splice(0)) (f(), (t += work));
        for (const [k, x] of [...timers]) if (x.at <= t) (timers.delete(k), x.f());
      }
    },
  };
}

test("sharedFrame: everything that changed runs in one frame", () => {
  const { h, pass } = host();
  const clock = sharedFrame(h);
  const ran: string[] = [];
  clock.frame(() => ran.push("a"));
  clock.cancelFrame(clock.frame(() => ran.push("gone")));
  clock.frame(() => ran.push("b"));
  assert.deepEqual(ran, []);
  pass(10);
  assert.deepEqual(ran, ["a", "b"]);
});

test("sharedFrame: a slow round leaves the page time before the next one", () => {
  const { h, pass, cost } = host();
  const clock = sharedFrame(h);
  let rounds = 0;
  const again = () => (rounds++, clock.frame(again));
  clock.frame(again);
  pass(1000);
  assert.ok(rounds > 90, `${rounds} cheap rounds`);
  cost(50);
  rounds = 0;
  pass(1500);
  // 50 ms of work, then about 100 ms for everything else.
  assert.ok(rounds >= 7 && rounds <= 12, `${rounds} slow rounds`);
});

test("sharedFrame: a hidden window still follows", () => {
  const { h, pass } = host();
  h.hide = true;
  const clock = sharedFrame(h);
  let ran = 0;
  clock.frame(() => ran++);
  pass(110);
  assert.equal(ran, 1);
  // Hidden after the frame was asked for.
  h.hide = false;
  clock.frame(() => ran++);
  h.hide = true;
  pass(500);
  assert.equal(ran, 2);
});
