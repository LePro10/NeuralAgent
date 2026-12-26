import assert from "node:assert/strict";
import { test } from "node:test";
import { place, REVEAL, type Before } from "../components/claude/holdPlace.ts";

/** A view of 500 px at the end of 2000 px of words. */
const at = (o: Partial<Before>): Before => ({ top: 1500, shift: 0, client: 500, end: 1500, room: 0, grew: false, shrank: false, sameView: true, pinned: true, ...o });
const clear = 400;

test("at the end new output pushes the words up by its height, as a glide", () => {
  assert.deepEqual(place(at({ end: 1530, grew: true })), { top: 1530, room: 0, pinned: true, by: 30, glide: true });
});

test("rows that come in on top move nothing", () => {
  assert.deepEqual(place(at({ end: 1900, shift: 400, grew: true })), { top: 1900, room: 0, pinned: true, by: 0, glide: false });
});

test("what gets shorter at the end leaves its room, and the next output grows into it", () => {
  const a = place(at({ end: 1470, shrank: true }));
  assert.deepEqual([a.top, a.room, a.by], [1500, 30, 0]);
  const b = place(at({ end: 1490, room: 30, grew: true }));
  assert.deepEqual([b.top, b.room, b.by], [1500, 10, 0]);
  const c = place(at({ end: 1540, room: 10, grew: true }));
  assert.deepEqual([c.top, c.room, c.by, c.glide], [1540, 0, 40, true]);
});

test("a resized view keeps the end, without a glide", () => {
  assert.deepEqual(place(at({ end: 1540, sameView: false })), { top: 1540, room: 0, pinned: true, by: 40, glide: false });
  assert.equal(place(at({ end: 1460, sameView: false })).top, 1460);
});

test("a card that opens in the prompt bar takes the words with it in the same frame, one that leaves brings them back", () => {
  assert.deepEqual(place(at({ end: 1540, bar: 40 })), { top: 1540, room: 0, pinned: true, by: 0, glide: false });
  assert.deepEqual(place(at({ top: 1540, end: 1500, bar: -40 })), { top: 1500, room: 0, pinned: true, by: 0, glide: false });
});

test("only the new output glides when the prompt bar grows in the same moment", () => {
  assert.deepEqual(place(at({ end: 1570, bar: 40, grew: true })), { top: 1570, room: 0, pinned: true, by: 30, glide: true });
  const a = place(at({ top: 1540, end: 1530, bar: -40, grew: true }));
  assert.deepEqual([a.top, a.by, a.glide], [1530, 30, true]);
  // A line that goes while the card closes: its room stays, the rest comes down with the card.
  const b = place(at({ top: 1540, end: 1480, bar: -40, shrank: true }));
  assert.deepEqual([b.top, b.room, b.by], [1500, 20, 0]);
});

test("the prompt bar grows into room that is held before it moves a word", () => {
  const a = place(at({ end: 1490, room: 30, bar: 20 }));
  assert.deepEqual([a.top, a.room, a.by], [1500, 10, 0]);
  const b = place(at({ end: 1510, room: 30, bar: 40 }));
  assert.deepEqual([b.top, b.room, b.by], [1510, 0, 0]);
});

test("the first words of a conversation stand at the end at once", () => {
  assert.deepEqual(place(at({ top: 0, shift: null })), { top: 1500, room: 0, pinned: true, by: 0, glide: false });
});

test("what the reader opens grows under the line they pressed, and the view stays there", () => {
  const a = place(at({ end: 1800, grew: true, pressed: { clear, opened: { top: 1700, height: 300 } } }));
  assert.deepEqual([a.top, a.room, a.pinned], [1500, 0, false]);
});

test("a line at the very end gives way only as far as something of it shows", () => {
  const opened = { top: 1880, height: 20 };
  assert.equal(place(at({ end: 1520, grew: true, pressed: { clear, opened } })).top, 1500);
  opened.height = 300;
  const a = place(at({ end: 1800, grew: true, pressed: { clear, opened } }));
  assert.equal(a.top, 1880 + REVEAL - clear);
  assert.equal(a.pinned, false);
});

test("all of it in sight: the view is at the end again and follows", () => {
  const a = place(at({ end: 1560, grew: true, pressed: { clear, opened: { top: 1900, height: 60 } } }));
  assert.deepEqual([a.top, a.pinned], [1560, true]);
});

test("folding it shut again moves nothing and is the end again", () => {
  const a = place(at({ pinned: false, end: 1400, shrank: true, pressed: { clear } }));
  assert.deepEqual([a.top, a.room, a.pinned], [1500, 100, true]);
});

test("further up the first line stays, whatever happens above it", () => {
  assert.equal(place(at({ pinned: false, top: 700, shift: 250, end: 1750, grew: true })).top, 950);
  assert.equal(place(at({ pinned: false, top: 700, shift: 0, end: 2500, grew: true })).top, 700);
});
