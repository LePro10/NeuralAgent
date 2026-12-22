import assert from "node:assert/strict";
import { test } from "node:test";
import { choiceDetails, dedupeAgents, lastUsedProfile, orderAgents } from "./agents.ts";

const s = (profile_id: string, workspace_id: string, started_at: number) => ({ profile_id, workspace_id, started_at });

test("the agent started last in this workspace, else anywhere", () => {
  const sessions = { a: s("claude", "w1", 10), b: s("codex", "w2", 30), c: s("gemini", "w1", 20) };
  assert.equal(lastUsedProfile(sessions, "w1"), "gemini");
  assert.equal(lastUsedProfile(sessions, "w3"), "codex");
  // A terminal somewhere else says nothing about what a new project wants; one here does.
  const shell = { ...sessions, d: s("shell", "w2", 40) };
  assert.equal(lastUsedProfile(shell, "w3"), "codex");
  assert.equal(lastUsedProfile(shell, "w2"), "shell");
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

test("a new project offers the default agent first and the terminal last", () => {
  const list = [{ id: "shell" }, { id: "claude" }, { id: "codex" }];
  assert.deepEqual(orderAgents(list, undefined, "codex").map((p) => p.id), ["codex", "claude", "shell"]);
  assert.deepEqual(orderAgents(list, undefined, undefined).map((p) => p.id), ["claude", "codex", "shell"]);
  assert.deepEqual(orderAgents(list, "claude", "codex").map((p) => p.id), ["claude", "codex", "shell"]);
});

const p = (id: string, name: string, command: string, args: string[] = [], engine = "claude") => ({ id, name, engine, command, args, env: {} });

test("agents that would run the same way show once", () => {
  const list = [p("claude", "Claude Code", "claude"), p("claude2", "Claude Code", "claude"), p("fast", "Claude Code", "claude", ["--model", "haiku"]), p("codex", "Codex", "codex", [], "codex")];
  assert.deepEqual(dedupeAgents(list).map((x) => x.id), ["claude", "fast", "codex"]);
});

test("agents with the same name say what differs; the others say nothing", () => {
  const byCommand = choiceDetails([p("claude", "Claude Code", "claude"), p("fclaude", "Claude Code", "/repo/scripts/dev/fake-cli.sh"), p("codex", "Codex", "codex")]);
  assert.deepEqual(byCommand, { claude: "claude", fclaude: "fake-cli.sh" });
  const byArgs = choiceDetails([p("a", "Claude Code", "claude"), p("b", "Claude Code", "claude", ["--model", "haiku"])]);
  assert.deepEqual(byArgs, { a: "no arguments", b: "--model haiku" });
  const byId = choiceDetails([p("a", "Shell", "zsh", [], "shell"), p("b", "Shell", "zsh", [], "shell")]);
  assert.deepEqual(byId, { a: "a", b: "b" });
});
