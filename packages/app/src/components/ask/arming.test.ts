import assert from "node:assert/strict";
import { test } from "node:test";
import { arming, armedAt, BEAT_MS, CALM_MS, MOVE_MS, press, PUSH_MS, READ_MS } from "./arming.ts";

test("a press before the card can have been read does nothing, and does not make the wait longer", () => {
  let r = press(arming(1000, true), 1100);
  assert.equal(r.ok, false);
  assert.equal(armedAt(r.next), 1000 + READ_MS);
  assert.equal(press(r.next, 1000 + READ_MS).ok, true);
  // Nobody is locked out, whatever the rhythm of the hand.
  for (const gap of [260, 300, 400, 430, 480, 600]) {
    r = press(arming(0, true), 60);
    let n = 1;
    for (let t = 60 + gap; !r.ok; t += gap, n++) r = press(r.next, t);
    assert.ok(n <= 3, `every ${gap} ms: ${n} presses`);
  }
});

test("hammering is not an answer", () => {
  let a = arming(0, true);
  for (let t = 40; t < 4000; t += 170) {
    const r = press(a, t);
    assert.equal(r.ok, false);
    a = r.next;
  }
  assert.equal(press(a, 4000 + BEAT_MS).ok, true, "a moment later it is");
});

test("the press that answered the last card is not one for the next", () => {
  // The next card stands 100 ms after the answer; the second half of a double click never counts.
  for (const second of [120, 250, 400, 490]) assert.equal(press(arming(100, true, 0), second).ok, false, `${second} ms`);
  assert.equal(press(arming(100, true, 0), 100 + READ_MS).ok, true);
});

test("a held key never counts, however long the card stands", () => {
  let a = arming(0, true);
  for (let t = 0; t < 5000; t += 33) {
    const r = press(a, t, true);
    assert.equal(r.ok, false);
    a = r.next;
  }
  assert.equal(press(a, 5000 + BEAT_MS).ok, true, "released and pressed anew");
});

test("what cannot be seen or has just moved is not armed", () => {
  assert.equal(press(arming(0, false), 1e6).ok, false);
  const a = { ...arming(0, true), moved: 2000 };
  assert.equal(press(a, 2000 + MOVE_MS - 1).ok, false);
  assert.equal(press(a, 2000 + MOVE_MS).ok, true);
});

test("in a list: what the list moved waits a second, what the reader scrolled only a moment", () => {
  const stood = arming(0, true);
  const pushed = { ...stood, pushed: 5000 };
  assert.equal(press(pushed, 5900).ok, false);
  assert.equal(press(pushed, 5000 + PUSH_MS).ok, true);
  assert.equal(press({ ...stood, moved: 5000 }, 5000 + MOVE_MS).ok, true);
  // Scrolling never shortens the wait of a row that was just pushed or has just appeared.
  assert.equal(press({ ...pushed, moved: 5100 }, 5500).ok, false);
  assert.equal(armedAt({ ...arming(0, true), moved: 50 }), READ_MS);
  assert.ok(PUSH_MS > READ_MS + CALM_MS);
});

test("the wait lies between what a hand cannot stop and what a reader needs", () => {
  assert.ok(READ_MS >= 350 && READ_MS <= 450 && CALM_MS - 100 <= READ_MS);
});
