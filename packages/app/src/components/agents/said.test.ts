import assert from "node:assert/strict";
import { test } from "node:test";
import { liveWords, saidLine, workingLine } from "./said.ts";

const s = { title: "Fix the flaky auth tests" };

test("a row says what the agent said, not the protocol or its own title", () => {
  assert.equal(saidLine(s, "  Ran the suite: 2 failures left.  "), "Ran the suite: 2 failures left.");
  assert.equal(saidLine(s, "PermissionRequest"), "");
  assert.equal(saidLine(s, "[1] 44221"), "");
  assert.equal(saidLine(s, "Fix the flaky auth tests"), "");
  assert.equal(saidLine(s, "fix the flaky"), "");
  assert.equal(saidLine(s, ""), "");
});

test("the cut-off tail of a wrapped terminal line says nothing", () => {
  assert.equal(saidLine(s, "s)"), "");
  assert.equal(saidLine(s, "…"), "");
  assert.equal(saidLine(s, "OK"), "OK");
  assert.equal(saidLine(s, ".2k tokens)"), ".2k tokens)");
});

test("a working agent says what it does now", () => {
  const s = { title: "Audit accessibility", last_line: "Reading Button.tsx", prompt: "Check the forms" };
  assert.equal(workingLine(s), "Reading Button.tsx");
  assert.equal(workingLine({ ...s, last_line: undefined }), "Check the forms");
  assert.equal(workingLine({ title: "x" }), "");
  assert.equal(workingLine({ ...s, last_line: "* Working (12s - esc to interrupt)" }), "Check the forms");
  // The CLI's footer is not what the agent does.
  for (const last_line of ["? for shortcuts", "⏵⏵ accept edits on (shift+tab to cycle)", "⏸ plan mode on (shift+tab to cycle) · esc to interrupt", "esc to interrupt · ctrl+t to hide tasks"])
    assert.equal(workingLine({ ...s, last_line }), "Check the forms", last_line);
});

test("a working line keeps its words, not its counters", () => {
  assert.equal(liveWords("✻ Pondering… (29s · ↓ 1.2k tokens)"), "Pondering…");
  assert.equal(liveWords("* Working (12s - esc to interrupt)"), "Working");
  assert.equal(liveWords("✻ Pondering…… (4s · ↓ 1.2k tok"), "Pondering…");
  assert.equal(liveWords("Running tests (unit)"), "Running tests (unit)");
});
