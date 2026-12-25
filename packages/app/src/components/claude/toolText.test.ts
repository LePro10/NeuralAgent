import assert from "node:assert/strict";
import { test } from "node:test";
import { readable, taskLine } from "./toolText.ts";

test("a message reads as it was written: files by name, no path, no image token under its picture", () => {
  assert.equal(readable("Check this /home/me/.na/uploads/0c33/1798206287981-invoice.pdf"), "Check this invoice.pdf");
  assert.equal(readable('Two: "/Users/a b/uploads/0c33/1798206287981-my list.pdf" and /x/uploads/1/1798206287982-b.pdf'), "Two: my list.pdf and b.pdf");
  assert.equal(readable("Which is newest? [Image #1] [Image #2]", true), "Which is newest?");
  assert.equal(readable("See [Image #1]"), "See [Image #1]");
  assert.equal(readable("The folder src/uploads stays"), "The folder src/uploads stays");
});

test("a background task's end is told by what it did", () => {
  assert.equal(taskLine('Agent "Review card form" completed'), "Review card form finished");
  assert.equal(taskLine('Background command "npm test" completed (exit code 0)'), "npm test finished (exit code 0)");
  assert.equal(taskLine('Agent "Survey" failed'), 'Agent "Survey" failed');
  assert.equal(taskLine(undefined), "");
});

test("a path the owner typed stays a path, and code keeps its indentation", () => {
  const t = "fix src/app/uploads/handler.ts and https://example.com/uploads/2026/logo.png";
  assert.equal(readable(t), t);
  assert.equal(readable("[Image #1]\n    return  b;", true), "    return  b;");
});
