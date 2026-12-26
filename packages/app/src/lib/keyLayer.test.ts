import assert from "node:assert/strict";
import { test } from "node:test";
import { keysOf } from "./keyLayer.ts";

test("what is on top has the keyboard; a menu is no layer", () => {
  assert.equal(keysOf([], false), null);
  assert.equal(keysOf(["menu", "popover"], false), null);
  assert.equal(keysOf(["dialog"], false), "layer");
  assert.equal(keysOf(["drawer", "menu"], false), "layer");
  assert.equal(keysOf(["palette"], false), "palette");
  assert.equal(keysOf([], false, true), "layer");
});

test("Settings is itself, also with a detail or a menu open in it, but not under a question", () => {
  assert.equal(keysOf(["dialog"], true), "settings");
  assert.equal(keysOf(["dialog", "pane", "popover"], true), "settings");
  assert.equal(keysOf(["dialog", "dialog"], true), "layer");
  assert.equal(keysOf(["dialog", "palette"], true), "palette");
});
