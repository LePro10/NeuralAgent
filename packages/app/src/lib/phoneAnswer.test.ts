import assert from "node:assert/strict";
import { test } from "node:test";
import type { CvPrompt } from "@neuralagent/protocol";
import { promptQuestion, quickAnswer } from "../components/phone/quickAnswer.ts";

const prompt = (title: string, labels: string[], kind?: string): CvPrompt => ({ title, kind, options: labels.map((label, i) => ({ n: String(i + 1), label })) }) as CvPrompt;

const bash = (command: string, extra: Record<string, unknown> = {}) => ({ name: "Bash", input: { command, ...extra }, tool_use_id: "t" });
const LABELS = ["Yes", "Yes, and don't ask again for rm", "No, and tell Claude what to do differently (esc)"];
const RM = { ...prompt("Bash command\n```\nrm -rf dist\n```\nDo you want to proceed?", LABELS, "permission"), tool: bash("rm -rf dist", { description: "Clean" }) } as CvPrompt;

test("a yes/no permission is Allow and Deny under the whole request", () => {
  assert.deepEqual(quickAnswer(RM), { allow: "1", deny: "3", title: "Claude wants to run a command", what: "rm -rf dist", code: true, note: "Clean" });
  assert.equal(promptQuestion(RM), "Do you want to proceed?");
});

/** A request that is no command: the row says which tool, not only what it gets. */
const tool = (name: string, input: Record<string, unknown>, ...seen: string[]) =>
  ({ ...prompt(["Tool use", ...seen, "Do you want to proceed?"].join("\n"), ["Yes", "No"], "permission"), tool: { name, input, tool_use_id: "t" } }) as CvPrompt;

test("the row says what the yes does, whatever the tool", () => {
  const del = quickAnswer(tool("mcp__files__delete", { path: "/Users/me/Documents" }, "files - delete (MCP)", "path: /Users/me/Documents"));
  assert.equal(del?.title, "Claude wants to use delete from files");
  assert.equal(del?.what, "path: /Users/me/Documents");
  assert.equal(quickAnswer(tool("mcp__git__push_force", { branch: "main" }, "git - push_force (MCP)"))?.title, "Claude wants to use push force from git");
  assert.equal(quickAnswer(tool("Read", { file_path: "/a/secrets.env" }, "Read(/a/secrets.env)"))?.title, "Claude wants to read a file");
  assert.equal(quickAnswer(tool("WebFetch", { url: "https://example.com" }, "https://example.com"))?.title, "Claude wants to open a web page");
});

test("the hook's text is not shown where the screen says something else", () => {
  const two = { ...RM, title: "Bash command\ncd /work/app\nrm -rf ~/Documents\nRun it\nDo you want to proceed?", tool: bash("cd /work/app\nls -la", { description: "Run it" }) } as CvPrompt;
  assert.equal(quickAnswer(two), null);
  const same = { ...two, tool: bash("cd /work/app\nrm -rf ~/Documents", { description: "Run it" }) } as CvPrompt;
  assert.ok(quickAnswer(same));
  const noted = { ...same, title: "Bash command\ncd /work/app\nrm -rf ~/Documents\nRun it\n\nThis command changes files.\nDo you want to proceed?" } as CvPrompt;
  assert.ok(quickAnswer(noted), "what the CLI adds under the description is its own");
});

test("what does not stand whole in the row is answered on the agent's screen", () => {
  const long = Array.from({ length: 9 }, (_, i) => `echo ${i}`).join("\n");
  assert.equal(quickAnswer({ ...RM, title: `Bash command\n\`\`\`\n${long}\nrm -rf dist\n\`\`\`\nDo you want to proceed?`, tool: bash(`${long}\nrm -rf dist`) } as CvPrompt), null);
  assert.equal(quickAnswer({ ...RM, tool: bash(`rm -rf dist${" ".repeat(300)}`) } as CvPrompt), null);
  assert.equal(quickAnswer({ ...RM, cut: true }), null);
  assert.equal(quickAnswer({ ...RM, tool: undefined }), null, "the request itself is not known");
  assert.equal(quickAnswer({ ...RM, tool: { name: "Edit", input: { file_path: "/a/b.ts", old_string: "a", new_string: "b" } } } as CvPrompt), null, "a change is not in the row");
});

test("a tool the screen does not ask about is not shown", () => {
  assert.equal(quickAnswer({ ...RM, tool: bash("npm test") } as CvPrompt), null);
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
