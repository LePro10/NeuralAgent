import assert from "node:assert/strict";
import { test } from "node:test";
import { freeWhenOver } from "./freeAnimations.ts";

const make = (fill = "none") => Object.assign(new EventTarget(), { effect: { getTiming: () => ({ fill }) } as { getTiming: () => { fill: string } } | null, playState: "running" });
const tick = () => new Promise((r) => setTimeout(r, 5));

test("an animation that is over lets go of its keyframes, after its own listeners", async () => {
  const a = freeWhenOver(make());
  let had = false;
  a.addEventListener("finish", () => (had = a.effect !== null));
  a.playState = "finished";
  a.dispatchEvent(new Event("finish"));
  await tick();
  assert.deepEqual([had, a.effect], [true, null]);
});

test("one that holds its last pose, or was started again, keeps them", async () => {
  const held = freeWhenOver(make("forwards"));
  held.playState = "finished";
  held.dispatchEvent(new Event("finish"));
  await tick();
  assert.ok(held.effect);
  held.playState = "idle";
  held.dispatchEvent(new Event("cancel"));
  await tick();
  assert.equal(held.effect, null);
  const again = freeWhenOver(make());
  again.dispatchEvent(new Event("finish"));
  await tick();
  assert.ok(again.effect);
});
