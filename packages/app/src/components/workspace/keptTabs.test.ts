import assert from "node:assert/strict";
import { test } from "node:test";
import { keptTabs, visit } from "./keptTabs.ts";

const counts: Record<string, number> = { a: 4, b: 2, c: 9, d: 1, e: 0 };
const n = (id: string) => counts[id] ?? 0;

test("keeps the front tab and the newest others, in strip order", () => {
  assert.deepEqual(keptTabs(["a", "b", "d"], "b", ["b", "d", "a"], n, 12, 4), ["a", "b", "d"]);
});

test("leaves out a tab that would pass the terminal limit, but keeps smaller older ones", () => {
  assert.deepEqual(keptTabs(["a", "b", "c", "d"], "c", ["c", "a", "b", "d"], n, 12, 4), ["b", "c", "d"]);
});

test("keeps the front tab alone when it holds more than the limit", () => {
  assert.deepEqual(keptTabs(["a", "c"], "c", ["a"], () => 20, 12, 4), ["c"]);
});

test("stops at `keep` tabs", () => {
  assert.deepEqual(keptTabs(["a", "b", "d", "e"], "e", ["e", "d", "b", "a"], n, 12, 2), ["d", "e"]);
});

test("forgets tabs that are gone", () => {
  assert.deepEqual(keptTabs(["a", "b"], "a", ["x", "b"], n, 12, 4), ["a", "b"]);
  assert.deepEqual(keptTabs(["a"], "x", ["a"], n, 12, 4), []);
});

test("a visit moves the tab to the front and drops closed ones", () => {
  assert.deepEqual(visit(["a", "b", "c"], "c", ["a", "c"]), ["c", "a"]);
});
