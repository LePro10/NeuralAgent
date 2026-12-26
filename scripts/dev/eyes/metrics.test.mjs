import assert from "node:assert/strict";
import { test } from "node:test";
import { changes, compare, flashes, jumps, tiles } from "./metrics.mjs";

const film = (...values) => Uint8Array.from(values.flatMap((v) => Array(16).fill(v)));

test("a region that jumps and comes back is a flash, one that stays is not", () => {
  const t = (v) => tiles(film(...v), 4, 4, v.length, [1, 1]);
  assert.equal(flashes(t([10, 10, 200, 10, 10])).length, 1);
  assert.equal(flashes(t([10, 10, 200, 200, 200])).length, 0);
  assert.equal(flashes(t([10, 14, 10])).length, 0);
});

test("changed pixels", () => {
  assert.deepEqual(changes(film(1, 1, 100), 4, 4, 3), [0, 0, 1]);
});

test("boxes that jump", () => {
  const run = (xs) => jumps({ names: ["a"], frames: xs.map((x) => ({ t: 0, b: [[0, x, 0, 10, 10]] })) });
  assert.equal(run([0, 40, 0, 0])[0].kind, "there-and-back");
  assert.equal(run([0, 0, 40, 40])[0].kind, "one-step");
  // A movement in even steps is not a jump.
  assert.deepEqual(run([0, 10, 20, 30, 40]), []);
});

test("cold against warm", () => {
  const m = (o) => ({ longestFrameMs: 17, firstChangeMs: 20, settledMs: 300, flashes: [], jumps: [], ...o });
  assert.deepEqual(compare(m({}), m({})), []);
  assert.equal(compare(m({ longestFrameMs: 120, jumps: [{ what: "a", px: 9, kind: "one-step" }] }), m({})).length, 2);
});

test("actions and keys as written on the command line", async () => {
  const { parseAction, parseKey } = await import("../eyes.mjs");
  assert.deepEqual(parseAction("click:css=.a:b@150"), { kind: "click", arg: "css=.a:b", at: 150 });
  assert.equal(parseAction("key:cmd+k").at, null);
  assert.throws(() => parseAction("escape"));
  assert.deepEqual(parseKey("cmd+shift+p"), { key: "p", mods: ["cmd", "shift"] });
  assert.deepEqual(parseKey("+"), { key: "+", mods: [] });
});
