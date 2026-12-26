import assert from "node:assert/strict";
import { test } from "node:test";
import type { CvMessage } from "@neuralagent/protocol";
import { keyOf, NO_FILE_AFTER, SLOW_AFTER, newestPrompt, pendingMessage, stallOf, taken, takeOver, type Pending } from "./pending.ts";

const user = (id: string, text: string, kind?: string): CvMessage => ({ i: 1, id, role: "user", ts: 1, ...(kind ? { kind } : {}), blocks: [{ k: "text", text }] });
const said = (id: string): CvMessage => ({ i: 2, id, role: "assistant", ts: 2, blocks: [{ k: "text", text: "ok" }] });
const p = (over: Partial<Pending> = {}): Pending => ({ id: "local:1", text: "Fix the build", at: 1000, after: "u1", show: true, ...over });

test("the newest prompt skips output, notices and Claude's replies", () => {
  assert.equal(newestPrompt([user("u1", "hi"), said("a1"), user("o1", "Set model", "output")]), "u1");
  assert.equal(newestPrompt([user("u1", "hi"), user("c1", "/model haiku", "command")]), "c1");
  assert.equal(newestPrompt([said("a1")]), null);
});

test("taken once the transcript has a newer prompt, whatever its text", () => {
  // The CLI rewrites pasted text and image paths: the id decides, not the words.
  assert.equal(taken(p(), [user("u1", "old")], {}), false);
  assert.equal(taken(p(), [user("u1", "old"), user("u2", "Fix the build [Image #1]")], {}), true);
  // The first message of a fresh session (no prompt before it, the transcript arrives as a reset).
  assert.equal(taken(p({ after: null }), [], {}), false);
  assert.equal(taken(p({ after: null }), [user("u1", "Fix the build")], {}), true);
});

test("taken when the CLI queued it", () => {
  assert.equal(taken(p(), [user("u1", "old")], { queued: [{ text: " Fix the build ", ts: 1 }] }), true);
});

test("a stall: no conversation file, then slow", () => {
  assert.equal(stallOf(p(), 1000 + NO_FILE_AFTER - 1, {}), null);
  assert.equal(stallOf(p(), 1000 + NO_FILE_AFTER, {}), "no-transcript");
  assert.equal(stallOf(p(), 1000 + NO_FILE_AFTER, { transcript: "s.jsonl" }), null);
  assert.equal(stallOf(p(), 1000 + SLOW_AFTER, { transcript: "s.jsonl" }), "slow");
});

test("the waiting message is the owner's, never rewindable", () => {
  const m = pendingMessage(p());
  assert.equal(m.role, "user");
  assert.equal(m.kind, "pending");
  assert.deepEqual(m.blocks, [{ k: "text", text: "Fix the build" }]);
});

test("the transcript's own prompt keeps the key the waiting one was drawn with", () => {
  const p = { id: "local:9", text: "Fix it", at: 0, after: "u1", show: true };
  takeOver(p, [user("u1", "Before")]);
  assert.equal(keyOf("u1"), "u1");
  takeOver(p, [user("u1", "Before"), user("u2", "Fix it")]);
  assert.deepEqual([keyOf("u2"), keyOf("u1")], ["local:9", "u1"]);
  // A second look (the next render) and a later message change nothing.
  takeOver({ ...p, id: "local:10" }, [user("u2", "Fix it")]);
  assert.equal(keyOf("u2"), "local:9");
});
