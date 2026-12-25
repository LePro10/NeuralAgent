import assert from "node:assert/strict";
import { test } from "node:test";
import { readable } from "./toolText.ts";

test("a message reads as it was written: files by name, no path, no image token under its picture", () => {
  assert.equal(readable("Check this /home/me/.na/uploads/0c33/1798206287981-invoice.pdf"), "Check this invoice.pdf");
  assert.equal(readable('Two: "/Users/a b/uploads/0c33/1798206287981-my list.pdf" and /x/uploads/1/1798206287982-b.pdf'), "Two: my list.pdf and b.pdf");
  assert.equal(readable("Which is newest? [Image #1] [Image #2]", true), "Which is newest?");
  assert.equal(readable("See [Image #1]"), "See [Image #1]");
  assert.equal(readable("The folder src/uploads stays"), "The folder src/uploads stays");
});
