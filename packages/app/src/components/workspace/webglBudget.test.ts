import assert from "node:assert/strict";
import { test } from "node:test";
import { overWebgl } from "./webglBudget.ts";

test("within the budget every pane draws with WebGL", () => {
  assert.deepEqual(overWebgl(["a", "b"], () => false, 2), []);
});

test("over it the last ones do not, chats before terminals", () => {
  assert.deepEqual(overWebgl(["a", "b", "c"], () => false, 2), ["c"]);
  assert.deepEqual(overWebgl(["a", "b", "c", "d"], (p) => p === "a" || p === "c", 2), ["a", "c"]);
});
