import assert from "node:assert/strict";
import { test } from "node:test";
import { twinNumbers } from "./twins.ts";

test("the second and third pane with the same name get 2 and 3, in reading order", () => {
  const titles: Record<string, string | undefined> = { a: "Gemini", b: "Fix tests", c: "gemini", d: undefined, e: "Gemini" };
  assert.deepEqual([...twinNumbers(["a", "b", "c", "d", "e"], (id) => titles[id])], [["c", 2], ["e", 3]]);
});

test("different names, or panes without an agent, get nothing", () => {
  assert.equal(twinNumbers(["a", "b"], (id) => (id === "a" ? "Codex" : undefined)).size, 0);
});
