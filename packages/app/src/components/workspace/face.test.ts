import assert from "node:assert/strict";
import { test } from "node:test";
import { faceOf } from "./face.ts";

test("a chat gives way to its terminal only when that is drawn, and is kept behind it", () => {
  const chat = faceOf(null, "a", true);
  assert.deepEqual(chat, { sid: "a", chat: true, kept: true });
  const waits = faceOf(chat, "a", false);
  assert.equal(waits, chat);
  const term = faceOf(waits, "a", false, true);
  assert.deepEqual(term, { sid: "a", chat: false, kept: true });
  assert.equal(faceOf(term, "a", false, true), term);
  assert.deepEqual(faceOf(term, "a", true), { sid: "a", chat: true, kept: true });
});

test("a pane that begins with the terminal builds no chat, and another agent starts anew", () => {
  const term = faceOf(null, "a", false);
  assert.deepEqual(term, { sid: "a", chat: false, kept: false });
  assert.deepEqual(faceOf(faceOf(null, "a", true), "b", false), { sid: "b", chat: false, kept: false });
  assert.deepEqual(faceOf(null, null, true), { sid: null, chat: false, kept: false });
});

test("asked for the chat again before the terminal was drawn: nothing happened", () => {
  const chat = faceOf(null, "a", true);
  assert.equal(faceOf(faceOf(chat, "a", false), "a", true, true), chat);
});
