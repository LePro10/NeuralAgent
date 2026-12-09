import assert from "node:assert/strict";
import { test } from "node:test";
import { lastUsedProfile, orderAgents } from "./agents.ts";

const s = (profile_id: string, workspace_id: string, started_at: number) => ({ profile_id, workspace_id, started_at });

test("the agent started last in this workspace, else anywhere", () => {
  const sessions = { a: s("claude", "w1", 10), b: s("codex", "w2", 30), c: s("gemini", "w1", 20) };
  assert.equal(lastUsedProfile(sessions, "w1"), "gemini");
  assert.equal(lastUsedProfile(sessions, "w3"), "codex");
  assert.equal(lastUsedProfile({}, "w1"), undefined);
  assert.equal(lastUsedProfile(undefined, "w1"), undefined);
});

test("the last used agent comes first, the others keep their order", () => {
  const list = [{ id: "claude" }, { id: "codex" }, { id: "shell" }];
  assert.deepEqual(orderAgents(list, "shell").map((p) => p.id), ["shell", "claude", "codex"]);
  assert.deepEqual(orderAgents(list, "claude").map((p) => p.id), ["claude", "codex", "shell"]);
  assert.deepEqual(orderAgents(list, "gone").map((p) => p.id), ["claude", "codex", "shell"]);
  assert.deepEqual(orderAgents(list, undefined).map((p) => p.id), ["claude", "codex", "shell"]);
});
