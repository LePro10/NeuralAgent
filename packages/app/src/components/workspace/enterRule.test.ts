import assert from "node:assert/strict";
import { test } from "node:test";
import { entersWithMotion } from "./enterRule.ts";

test("the window's first wall stands; later panes enter", () => {
  assert.equal(entersWithMotion("a", 100, 0, new Map()), false);
  assert.equal(entersWithMotion("a", 5000, 0, new Map()), true);
});

test("a pane mounted again right after it left only moved in the tree", () => {
  const left = new Map([["a", 4900]]);
  assert.equal(entersWithMotion("a", 5000, 0, left), false);
  assert.equal(entersWithMotion("a", 9000, 0, left), true);
  assert.equal(entersWithMotion("b", 5000, 0, left), true);
});
