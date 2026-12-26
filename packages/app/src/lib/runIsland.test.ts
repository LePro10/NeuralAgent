import assert from "node:assert/strict";
import { test } from "node:test";
import { islandShown, runOf } from "./runIsland.ts";

const chat = { says: true, covered: false };
const terminal = { says: false, covered: false };

test("a failed agent says so on its phone screen, in a chat too, alive or gone", () => {
  for (const alive of [true, false]) {
    const s = { status: "error", alive } as const;
    assert.equal(runOf(s), "error");
    assert.equal(islandShown(s, chat), true);
    assert.equal(islandShown(s, terminal), true);
  }
});

test("a chat says itself that it works or waits; over a terminal the island does", () => {
  for (const status of ["working", "starting", "waiting"] as const) {
    assert.equal(islandShown({ status, alive: true }, chat), false);
    assert.equal(islandShown({ status, alive: true }, terminal), true);
  }
});

test("nothing to say, nothing there; a layer of the chat has the bar for itself", () => {
  assert.equal(islandShown(undefined, terminal), false);
  assert.equal(islandShown({ status: "idle", alive: true }, terminal), false);
  assert.equal(islandShown({ status: "working", alive: false }, terminal), false);
  assert.equal(islandShown({ status: "error", alive: true }, { says: true, covered: true }), false);
});
