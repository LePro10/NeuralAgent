import assert from "node:assert/strict";
import { test } from "node:test";
import { inTwo } from "./troubleWords.ts";

test("what went wrong comes first, what was done about it under it", () => {
  assert.deepEqual(inTwo("Your state could not be read. NeuralAgent went back to the copy from Dec 26, 14:03. The old file is kept as state.unreadable-1.json."), [
    "Your state could not be read.",
    "NeuralAgent went back to the copy from Dec 26, 14:03. The old file is kept as state.unreadable-1.json.",
  ]);
  assert.deepEqual(inTwo("Only one sentence."), ["Only one sentence.", undefined]);
});
