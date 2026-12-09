import assert from "node:assert/strict";
import { test } from "node:test";
import { SEEN_AFTER, due, idOfKey, lookedAt, seenKey, track } from "./seen.ts";

const s = (id: string, status: string, since = 100) => ({ id, status, status_since: since });

test("only finished agents in view, in the window you use, not sent before", () => {
  const list = [s("a", "done"), s("b", "working"), s("c", "done"), s("d", "done")];
  const inView = new Set(["a", "b", "d"]);
  assert.deepEqual(lookedAt(list, inView, true, new Set()).map((x) => x.id), ["a", "d"]);
  assert.deepEqual(lookedAt(list, inView, false, new Set()), []);
  assert.deepEqual(lookedAt(list, inView, true, new Set([seenKey(list[0]!)])).map((x) => x.id), ["d"]);
});

test("a new 'done' moment is a new key", () => {
  assert.notEqual(seenKey(s("a", "done", 1)), seenKey(s("a", "done", 2)));
  assert.equal(idOfKey(seenKey(s("ab:c", "done", 5))), "ab:c");
});

test("track keeps the start of an unbroken look and restarts after a break", () => {
  let since = track(new Map(), ["a:1"], 1000);
  since = track(since, ["a:1", "b:1"], 1400);
  assert.deepEqual([...since], [["a:1", 1000], ["b:1", 1400]]);
  // The window lost the focus: nothing is looked at.
  since = track(since, [], 1600);
  assert.equal(since.size, 0);
  since = track(since, ["a:1"], 2000);
  assert.equal(since.get("a:1"), 2000);
});

test("due after SEEN_AFTER, with the wait until the next one", () => {
  const since = new Map([
    ["a:1", 1000],
    ["b:1", 2000],
  ]);
  assert.deepEqual(due(since, 1000), { due: [], wait: SEEN_AFTER });
  assert.deepEqual(due(since, 1000 + SEEN_AFTER), { due: ["a:1"], wait: 1000 });
  assert.deepEqual(due(since, 2000 + SEEN_AFTER), { due: ["a:1", "b:1"], wait: null });
  assert.deepEqual(due(new Map(), 0), { due: [], wait: null });
});
