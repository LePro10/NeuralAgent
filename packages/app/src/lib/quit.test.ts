import assert from "node:assert/strict";
import { test } from "node:test";
import type { Session } from "@neuralagent/protocol";
import { quitAtOnce, quitQuestion, stoppedByQuit, useQuitAsks } from "./quit.ts";

const profiles = [
  { id: "claude", engine: "claude" },
  { id: "shell", engine: "shell" },
];
const s = (id: string, status: string, more: Partial<Session> = {}) => ({ id, title: id, status, alive: true, profile_id: "claude", started_at: 0, ...more }) as Session;
const stops = (...sessions: Session[]) => stoppedByQuit({ profiles, sessions: Object.fromEntries(sessions.map((x) => [x.id, x])) }).map((x) => x.id);

test("only agents that work or wait are asked about, the waiting ones first", () => {
  assert.deepEqual(stops(s("b", "working", { started_at: 2 }), s("a", "working", { started_at: 1 }), s("w", "waiting", { started_at: 3 }), s("done", "done"), s("idle", "idle"), s("bad", "error")), ["w", "a", "b"]);
  assert.deepEqual(stops(s("sh", "working", { profile_id: "shell" }), s("in", "working", { profile_id: "install:codex" }), s("dead", "working", { alive: false }), s("odd", "working", { profile_id: "gone" })), []);
  assert.deepEqual(stoppedByQuit(null), []);
});

test("the question names them, and does not say 'and 1 more'", () => {
  const q = (n: number) => quitQuestion(Array.from({ length: n }, (_, i) => s(`a${i}`, i ? "working" : "waiting")));
  assert.equal(q(1).title, "Quit and stop 1 agent?");
  assert.deepEqual(q(1).agents, [{ id: "a0", name: "a0", waits: true }]);
  assert.equal(q(3).title, "Quit and stop 3 agents?");
  assert.deepEqual([q(5).agents.length, q(5).more], [5, 0]);
  assert.deepEqual([q(9).agents.length, q(9).more], [4, 5]);
});

test("it asks unless somebody turned that off", () => assert.equal(useQuitAsks.getState().on, true));

test("without a question: none is busy, it is turned off, or nobody knows yet (then nothing is stopped)", () => {
  assert.equal(quitAtOnce({}, 2, true), null);
  assert.equal(quitAtOnce({}, 0, true), "stop");
  assert.equal(quitAtOnce({}, 2, false), "stop");
  assert.equal(quitAtOnce(null, 0, true), "keep");
});
