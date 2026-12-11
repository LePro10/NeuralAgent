import assert from "node:assert/strict";
import { test } from "node:test";
import { isKeyboardUse } from "./focusRings.ts";

const k = (key: string, mods: { meta?: boolean; ctrl?: boolean } = {}) => ({ key, metaKey: !!mods.meta, ctrlKey: !!mods.ctrl });

test("Tab and keys outside a text field are keyboard use", () => {
  assert.equal(isKeyboardUse(k("Tab"), false), true);
  assert.equal(isKeyboardUse(k("Tab"), true), true);
  assert.equal(isKeyboardUse(k("ArrowDown"), false), true);
  assert.equal(isKeyboardUse(k("Escape"), false), true);
  assert.equal(isKeyboardUse(k("Enter"), false), true);
});

test("typing into a field is not; a shortcut is", () => {
  assert.equal(isKeyboardUse(k("a"), true), false);
  assert.equal(isKeyboardUse(k("Enter"), true), false);
  assert.equal(isKeyboardUse(k("Escape"), true), false);
  assert.equal(isKeyboardUse(k("d", { meta: true }), true), true);
  assert.equal(isKeyboardUse(k("k", { ctrl: true }), true), true);
});

test("a modifier alone is not", () => {
  for (const key of ["Shift", "Meta", "Control", "Alt"]) assert.equal(isKeyboardUse(k(key, { meta: key === "Meta" }), false), false);
});
