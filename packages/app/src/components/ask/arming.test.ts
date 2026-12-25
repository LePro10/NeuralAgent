import assert from "node:assert/strict";
import { test } from "node:test";
import { arming, armedAt, CALM_MS, MOVE_MS, press, READ_MS } from "./arming.ts";

test("a press before the card can have been read does nothing, and makes it wait for quiet", () => {
  let a = arming(1000, true);
  assert.equal(armedAt(a), 1000 + READ_MS);
  let r = press(a, 1300);
  assert.equal(r.ok, false);
  assert.equal(armedAt(r.next), Math.max(1000 + READ_MS, 1300 + CALM_MS));
  r = press(r.next, 1000 + READ_MS);
  assert.equal(r.ok, false, "someone still hammers");
  a = r.next;
  assert.equal(press(a, 1000 + READ_MS + CALM_MS).ok, true, "one press after a moment of quiet counts");
});

test("the press that answered the last card is not one for the next", () => {
  // The next card stands 100 ms after the answer; the second half of a double click never counts.
  for (const second of [120, 250, 400, 600]) assert.equal(press(arming(100, true, 0), second).ok, false, `${second} ms`);
  assert.equal(press(arming(100, true, 0), 100 + READ_MS).ok, true);
});

test("a held key never counts, however long the card stands", () => {
  let a = arming(0, true);
  for (let t = 500; t < 5000; t += 33) {
    const r = press(a, t, true);
    assert.equal(r.ok, false);
    a = r.next;
  }
  assert.equal(press(a, 5000 + CALM_MS).ok, true, "released and pressed anew");
});

test("what cannot be seen or has just moved is not armed", () => {
  const hidden = arming(0, false);
  assert.equal(press(hidden, 1e6).ok, false);
  const a = { ...arming(0, true), moved: 2000 };
  assert.equal(press(a, 2000 + MOVE_MS - 1).ok, false);
  assert.equal(press(a, 2000 + MOVE_MS).ok, true);
});

test("a person who reads is never held up", () => {
  // Nobody reads and decides within this; the wait must stay below it.
  assert.ok(READ_MS <= 700 && CALM_MS <= READ_MS);
});
