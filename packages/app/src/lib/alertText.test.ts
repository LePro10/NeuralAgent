import assert from "node:assert/strict";
import { test } from "node:test";
import { alertNotice, BODY_MAX, clipText } from "./alertText.ts";

test("finished: the agent's name, its last message as plain text", () => {
  const n = alertNotice("done", { title: "api-server", last_message: "## Done\n\nI fixed **the flaky test** in `src/app.ts`.\n\n- ran `npm test`" }, "## Done");
  assert.deepEqual(n, { title: "api-server", body: "Done. I fixed the flaky test in src/app.ts. ran npm test." });
});

test("finished: a long message is cut at a word, about 140 characters", () => {
  const long = "word ".repeat(80);
  const { body } = alertNotice("done", { title: "a", last_message: long }, "");
  assert.ok(body.length <= BODY_MAX, `${body.length}`);
  assert.ok(body.endsWith("word…"), body);
  assert.equal(clipText("short"), "short");
});

test("finished without a message: the daemon's line, else the plain word", () => {
  assert.equal(alertNotice("done", { title: "a" }, "All tests pass.").body, "All tests pass.");
  assert.equal(alertNotice("done", undefined, "").body, "Finished");
  assert.equal(alertNotice("done", undefined, "").title, "Agent");
});

test("needs you: what it wants; a menu entry or plumbing says nothing", () => {
  assert.equal(alertNotice("waiting", { title: "web" }, "Wants to run: npm test").body, "Wants to run: npm test");
  assert.equal(alertNotice("waiting", { title: "web" }, "❯ 1. Yes").body, "Needs your input");
  assert.equal(alertNotice("waiting", { title: "web" }, "/Users/me/.local/bin/neuralagentd hook PermissionRequest").body, "Needs your input");
  // Its last words are about the previous turn, not what it asks now.
  assert.equal(alertNotice("waiting", { title: "web", last_message: "Done before" }, "").body, "Needs your input");
});

test("failed: the error, else the plain word", () => {
  assert.equal(alertNotice("error", { title: "x" }, "exited with code 2").body, "exited with code 2");
  assert.equal(alertNotice("error", { title: "x" }, "").body, "Stopped with an error");
});
