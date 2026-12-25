import assert from "node:assert/strict";
import { test } from "node:test";
import { foldParts } from "../components/claude/opened.ts";

const parts = (n: number, open: number[], min = 5) => foldParts(Array.from({ length: n }, (_, i) => i), (i) => open.includes(i), min).map((p) => `${p.fold ? "fold" : "free"} ${p.of.join(",")}`);

test("a run of closed steps folds, a short one does not", () => {
  assert.deepEqual(parts(4, []), ["free 0,1,2,3"]);
  assert.deepEqual(parts(5, []), ["fold 0,1,2,3,4"]);
  assert.deepEqual(parts(0, []), []);
});

test("an open step stands free, with the folds before and after it", () => {
  assert.deepEqual(parts(3, [1]), ["free 0", "free 1", "free 2"]);
  assert.deepEqual(parts(12, [6]), ["fold 0,1,2,3,4,5", "free 6", "fold 7,8,9,10,11"]);
  // As the run grows, what stands around the open one keeps its place.
  assert.deepEqual(parts(40, [6]).slice(0, 2), parts(12, [6]).slice(0, 2));
});
