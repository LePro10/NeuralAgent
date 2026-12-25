import assert from "node:assert/strict";
import { test } from "node:test";
import type { CvPrompt } from "@neuralagent/protocol";
import { promptQuestion, quickAnswer } from "../components/phone/quickAnswer.ts";

const prompt = (title: string, labels: string[], kind?: string): CvPrompt => ({ title, kind, options: labels.map((label, i) => ({ n: String(i + 1), label })) }) as CvPrompt;

const bash = (command: string, extra: Record<string, unknown> = {}) => ({ name: "Bash", input: { command, ...extra }, tool_use_id: "t" });
const LABELS = ["Yes", "Yes, and don't ask again for rm", "No, and tell Claude what to do differently (esc)"];
const RM = { ...prompt("Bash command\n```\nrm -rf dist\n```\nDo you want to proceed?", LABELS, "permission"), tool: bash("rm -rf dist", { description: "Clean" }) } as CvPrompt;

test("a yes/no permission is Allow and Deny under the whole request", () => {
  assert.deepEqual(quickAnswer(RM), { allow: "1", deny: "3", what: "rm -rf dist", note: "Clean" });
  assert.equal(promptQuestion(RM), "Do you want to proceed?");
});

test("what does not stand whole in the row is answered on the agent's screen", () => {
  const long = Array.from({ length: 9 }, (_, i) => `echo ${i}`).join("\n");
  assert.equal(quickAnswer({ ...RM, tool: bash(`${long}\nrm -rf dist`) } as CvPrompt, true), null);
  assert.equal(quickAnswer({ ...RM, tool: bash(`rm -rf dist${" ".repeat(300)}`) } as CvPrompt, true), null);
  assert.equal(quickAnswer({ ...RM, cut: true }), null);
  assert.equal(quickAnswer({ ...RM, tool: undefined }), null, "the request itself is not known");
  assert.equal(quickAnswer({ ...RM, tool: { name: "Edit", input: { file_path: "/a/b.ts", old_string: "a", new_string: "b" } } } as CvPrompt, true), null, "a change is not in the row");
});

test("an older daemon's tool counts only when the screen asks about it", () => {
  const other = { ...RM, tool: bash("npm test") } as CvPrompt;
  assert.equal(quickAnswer(other), null);
  assert.equal(quickAnswer(other, true)?.what, "npm test", "a daemon with ask_guard ties them together itself");
});

test("a short dialog is its own words", () => {
  assert.deepEqual(quickAnswer(prompt("Trust this folder?", ["Yes."], "confirm")), { allow: "1", deny: undefined, what: "Trust this folder?" });
  assert.equal(quickAnswer(prompt("Do you want to make this edit?", ["Yes", "No"])), null);
});

test("questions, plans and other menus are not answered from the list", () => {
  assert.equal(quickAnswer(prompt("Which database?", ["Postgres", "SQLite"], "question")), null);
  assert.equal(quickAnswer(prompt("Ready to code?", ["Yes", "No"], "plan")), null);
  assert.equal(quickAnswer(prompt("Select model", ["Opus", "Sonnet"])), null);
  assert.equal(quickAnswer(null), null);
});

test("the question skips boxed text and tips, and falls back to the first line", () => {
  assert.equal(promptQuestion(prompt("Edit file\n```\n- a?\n+ b\n```\nTip: press tab\nsrc/app.ts", ["Yes"])), "Edit file");
  assert.equal(promptQuestion(prompt("", ["Yes"])), "");
  assert.equal(promptQuestion(undefined), "");
});
