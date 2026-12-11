import assert from "node:assert/strict";
import { test } from "node:test";
import { DRIFT_BUDGET, isCrowd } from "./lightBudget.ts";

test("a few working panes all drift; a wall holds the resting ones still", () => {
  assert.equal(DRIFT_BUDGET, 4);
  assert.equal(isCrowd(0), false);
  assert.equal(isCrowd(4), false); // a 2 × 2 wall: every light moves
  assert.equal(isCrowd(5), true);
  assert.equal(isCrowd(16), true);
});
