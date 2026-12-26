import assert from "node:assert/strict";
import { test } from "node:test";
import { sendPatch } from "./coming.ts";

test("a setting changed before the last one was answered does not undo it", async () => {
  const to = {};
  const now = { awake: "off", resume: true, sound: true };
  const sent: (typeof now)[] = [];
  const answers: (() => void)[] = [];
  const send = (all: typeof now) => (sent.push(all), new Promise<void>((ok) => answers.push(ok)));
  const a = sendPatch(to, now, { awake: "working" }, send);
  const b = sendPatch(to, now, { resume: false }, send);
  assert.deepEqual(sent[1], { awake: "working", resume: false, sound: true });
  answers.forEach((ok) => ok());
  await Promise.all([a, b]);
  // Answered: what the computer says counts again.
  void sendPatch(to, now, { sound: false }, send);
  assert.deepEqual(sent[2], { awake: "off", resume: true, sound: false });
});

test("a change that failed does not go along with later ones", async () => {
  const to = {};
  await assert.rejects(sendPatch(to, { a: 1, b: 1 }, { a: 2 }, () => Promise.reject(new Error("gone"))));
  await sendPatch(to, { a: 1, b: 1 }, { b: 2 }, async (all) => assert.deepEqual(all, { a: 1, b: 2 }));
});
