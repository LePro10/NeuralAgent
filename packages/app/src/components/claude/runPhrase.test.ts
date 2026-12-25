import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, callPhrase, runState, runStep, type RunInput } from "./runPhrase.ts";
import type { Use } from "./toolText.ts";

const use = (name: string, input: Record<string, unknown> = {}): Use => ({ k: "tool_use", id: `t-${name}`, name, input }) as Use;
const idle: RunInput = { working: false, asking: null, pending: null, writing: false, word: "", failed: false };

test("the run bar says the state once", () => {
  assert.equal(runState({ ...idle, working: true }), "running");
  assert.equal(runState({ ...idle, working: true, asking: "permission" }), "paused");
  assert.equal(runState(idle), "done");
  assert.equal(runState({ ...idle, failed: true }), "error");
  // A new run after a failure is a run again.
  assert.equal(runState({ ...idle, failed: true, working: true }), "running");
});

test("the phrase is what Claude does right now", () => {
  assert.equal(runStep({ ...idle, working: true }), "Thinking");
  assert.equal(runStep({ ...idle, working: true, word: "Pondering" }), "Pondering");
  assert.equal(runStep({ ...idle, working: true, writing: true, word: "Pondering" }), "Writing the answer");
  assert.equal(runStep({ ...idle, working: true, pending: use("Read", { file_path: "/w/src/Composer.tsx" }) }), "Reading Composer.tsx");
  assert.equal(runStep({ ...idle, working: true, pending: use("Bash", { command: "npm test -- search" }) }), "Running npm test");
  // Done: the bar says "Done · 30 s" itself.
  assert.equal(runStep(idle), undefined);
});

test("while Claude asks, the phrase is the kind of ask", () => {
  assert.equal(runStep({ ...idle, working: true, asking: "question" }), "Question");
  assert.equal(runStep({ ...idle, asking: "plan" }), "Plan");
  assert.equal(runStep({ ...idle, asking: "permission", pending: use("Bash", { command: "rm -rf dist" }) }), "Command");
  assert.equal(runStep({ ...idle, asking: "permission", pending: use("Edit", { file_path: "a.ts" }) }), "Edit");
  assert.equal(runStep({ ...idle, asking: "menu" }), undefined);
});

test("calls read as short phrases", () => {
  assert.equal(callPhrase(use("Grep", { pattern: "x" })), "Searching");
  assert.equal(callPhrase(use("Write", { file_path: "docs/a.md" })), "Editing a.md");
  assert.equal(callPhrase(use("Task", { description: "Find where search is wired" })), "Find where search is wired");
  assert.equal(callPhrase(use("mcp__linear__get_issue", { id: "1" })), "Asking linear");
  assert.equal(callPhrase(use("Mystery")), "Working");
});

test("the clock reads the same for a minute and for a two-hour turn", () => {
  assert.equal(clock(-5), "0:00");
  assert.equal(clock(42_900), "0:42");
  assert.equal(clock(725_000), "12:05");
  assert.equal(clock(7_100_000), "1:58:20");
});
