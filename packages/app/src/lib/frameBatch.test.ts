import assert from "node:assert/strict";
import { test } from "node:test";
import { frameBatched, type FrameClock } from "./frameBatch.ts";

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
  const ls = new Set<() => void>();
  return { subscribe: (l: () => void) => (ls.add(l), () => void ls.delete(l)), emit: () => ls.forEach((l) => l()), size: () => ls.size };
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
