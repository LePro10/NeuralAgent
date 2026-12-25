import assert from "node:assert/strict";
import { test } from "node:test";
import { forgetOld, type Held, joinDraft, readDraft, SEEN_WITHIN, settleHeld, TURN_UP, writeDraft } from "./draftStore.ts";

const held = (o: Partial<Held>): Held => ({ id: "h", text: "do it", words: "do it", at: 1000, accepted: false, ...o });
const at = (h: Held[], o: Partial<{ alive: boolean; queued: string[]; now: number }> = {}) => {
  const r = settleHeld(h, { alive: true, queued: [], now: 2000, ...o });
  return [r.back.length, r.keep.length];
};

test("a message stays held until Claude has it, and comes back when the session ends", () => {
  assert.deepEqual(at([held({})], { now: 1e9 }), [0, 1], "on its way: the answer of the computer decides");
  assert.deepEqual(at([held({ accepted: true })]), [0, 1], "taken, not in the conversation yet");
  assert.deepEqual(at([held({ accepted: true })], { alive: false }), [1, 0]);
  assert.deepEqual(at([held({})], { alive: false }), [1, 0]);
  assert.deepEqual(at([held({ accepted: true })], { now: 1000 + SEEN_WITHIN }), [0, 0], "it was no message");
  assert.deepEqual(at([held({ accepted: true, text: "Do  it" })], { now: 1000 + SEEN_WITHIN, queued: ["do it"] }), [0, 1], "it waits in the CLI's queue");
});

test("after a reload a message may still turn up; then the words are back", () => {
  assert.deepEqual(at([held({ unsure: 5000 })], { now: 5000 + TURN_UP - 1 }), [0, 1]);
  assert.deepEqual(at([held({ unsure: 5000 })], { now: 5000 + TURN_UP }), [1, 0]);
});

test("what comes back stands in front of what was typed since", () => {
  assert.equal(joinDraft(["first\n", "second"], "and more"), "first\nsecond\nand more");
  assert.equal(joinDraft(["first"], ""), "first");
});

test("drafts live on the device, empty ones and old ones do not", () => {
  const m = new Map<string, string>();
  const fake = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } };
  Object.defineProperty(globalThis, "localStorage", { value: fake, configurable: true });
  writeDraft("a", { text: "hello", chips: [{ name: "x.png", size: 3, path: "/up/x.png" }] }, 10);
  assert.deepEqual(readDraft("a"), { text: "hello", chips: [{ name: "x.png", size: 3, path: "/up/x.png" }], at: 10 });
  writeDraft("b", { text: "", held: [held({})] }, 10);
  assert.equal(readDraft("b")!.held!.length, 1);
  writeDraft("a", { text: "" });
  assert.equal(readDraft("a"), null);
  m.set("na-draft:c", "not json");
  assert.equal(readDraft("c"), null);
  m.delete("na-draft:c");
  forgetOld(10 + 31 * 24 * 3600_000);
  assert.equal(m.size, 0);
});
