import assert from "node:assert/strict";
import { test } from "node:test";
import { agentFor, orderAgents, recentProjects } from "./start.ts";

const agents = [
  { id: "claude", engine: "claude" },
  { id: "sh", engine: "shell" },
  { id: "codex", engine: "codex" },
];

test("the last agent leads, the terminal comes last", () => {
  assert.deepEqual(orderAgents(agents, "codex").map((a) => a.id), ["codex", "claude", "sh"]);
  assert.deepEqual(orderAgents(agents, undefined).map((a) => a.id), ["claude", "codex", "sh"]);
});

test("a project remembers its own agent", () => {
  const last = { profile: "codex", by: { web: "sh" } };
  assert.equal(agentFor(agents, "web", last)?.id, "sh");
  assert.equal(agentFor(agents, "api", last)?.id, "codex");
  // An agent that was removed since: fall back.
  assert.equal(agentFor(agents, "web", { by: { web: "gone" } })?.id, "claude");
  assert.equal(agentFor([], "web", {}), undefined);
});

test("projects: the last used, then the recently active, then the list's order", () => {
  const ws = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
  const sessions = [
    { workspace_id: "c", status_since: 10 },
    { workspace_id: "b", status_since: 5 },
    { workspace_id: "c", status_since: 1 },
  ];
  assert.deepEqual(recentProjects(ws, sessions, { project: "d" }, 3).map((w) => w.id), ["d", "c", "b"]);
  assert.deepEqual(recentProjects(ws, [], {}, 2).map((w) => w.id), ["a", "b"]);
});
