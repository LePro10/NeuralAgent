import type { CvPrompt } from "@neuralagent/protocol";
import assert from "node:assert/strict";
import { test } from "node:test";
import { identityOf } from "./identity.ts";

const opt = (n: string, label: string) => ({ n, label, selected: false });
const p = (o: Partial<CvPrompt>): CvPrompt => ({ id: "same", title: "```\nrm -rf last\n```\nDo you want to proceed?", options: [opt("1", "Yes"), opt("2", "No")], ...o });
const bash = (command: string, tool_use_id = "t") => ({ tool: { name: "Bash", input: { command }, tool_use_id } });

test("an older daemon's fingerprint is completed: the same end of two commands is two requests", () => {
  const a = identityOf(p(bash("npm test\nrm -rf last")), false);
  assert.notEqual(a.key, identityOf(p(bash("rm -rf /\nrm -rf last")), false).key);
  assert.notEqual(a.key, identityOf(p(bash("npm test\nrm -rf last", "t2")), false).key);
  assert.equal(a.key, identityOf(p(bash("npm test\nrm -rf last")), false).key);
});

test("a daemon that ties requests together is believed", () => {
  assert.equal(identityOf(p({ id: "abc", ...bash("x") }), true).key, "abc");
  assert.notEqual(identityOf(p({ id: undefined }), true).key, "");
});

test("a tick does not make another request, a tab of a question does not make another question", () => {
  const menu = (label: string) => p({ options: [opt("1", label)] });
  assert.equal(identityOf(menu("[ ] Tests"), false).key, identityOf(menu("[✔] Tests"), false).key);
  const q = (tab?: number) => identityOf(p({ question: { questions: [], tool_use_id: "q1", ...(tab === undefined ? {} : { tab }) } }), true);
  assert.equal(q().ask, q(1).ask);
  assert.notEqual(q().key, q(1).key);
});
