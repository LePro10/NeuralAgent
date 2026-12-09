import assert from "node:assert/strict";
import { test } from "node:test";
import type { CvPrompt } from "@neuralagent/protocol";
import { promptQuestion, quickAnswer } from "../components/phone/quickAnswer.ts";

const prompt = (title: string, labels: string[], kind?: string): CvPrompt => ({ title, kind, options: labels.map((label, i) => ({ n: String(i + 1), label })) }) as CvPrompt;

test("a yes/no permission is Allow and Deny", () => {
  const p = prompt("Bash command\n```\nrm -rf dist\n```\nDo you want to proceed?", ["Yes", "Yes, and don't ask again for rm", "No, and tell Claude what to do differently (esc)"], "permission");
  assert.deepEqual(quickAnswer(p), { allow: "1", deny: "3" });
  assert.equal(promptQuestion(p), "Do you want to proceed?");
});

test("a confirm dialog without a No still allows", () => {
  assert.deepEqual(quickAnswer(prompt("Trust this folder?", ["Yes."], "confirm")), { allow: "1", deny: undefined });
});

test("questions, plans and other menus are not answered from the list", () => {
  assert.equal(quickAnswer(prompt("Which database?", ["Postgres", "SQLite"], "question")), null);
  assert.equal(quickAnswer(prompt("Ready to code?", ["Yes", "No"], "plan")), null);
  assert.equal(quickAnswer(prompt("Select model", ["Opus", "Sonnet"])), null);
  assert.equal(quickAnswer(null), null);
});

test("an older daemon without a kind is read by its options", () => {
  assert.deepEqual(quickAnswer(prompt("Do you want to make this edit?", ["Yes", "No"])), { allow: "1", deny: "2" });
});

test("the question skips boxed text and tips, and falls back to the first line", () => {
  assert.equal(promptQuestion(prompt("Edit file\n```\n- a?\n+ b\n```\nTip: press tab\nsrc/app.ts", ["Yes"])), "Edit file");
  assert.equal(promptQuestion(prompt("", ["Yes"])), "");
  assert.equal(promptQuestion(undefined), "");
});
