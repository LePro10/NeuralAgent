import assert from "node:assert/strict";
import { test } from "node:test";
import { Steady } from "./steady.ts";

const HERE = { x: 40, y: 200 };
const THERE = { x: 40, y: 320 };

test("a yes counts once the button stood still for a second", () => {
  const s = new Steady();
  assert.equal(s.ready(0), false);
  s.look(HERE, "Run the tests?", 0);
  s.look(HERE, "Run the tests?", 900);
  assert.equal(s.ready(999), false);
  assert.equal(s.ready(1000), true);
});

test("the list moving it, or another question in its place, starts the second again", () => {
  const s = new Steady();
  s.look(HERE, "Run the tests?", 0);
  s.look(THERE, "Run the tests?", 2000);
  assert.equal(s.ready(2900), false);
  assert.equal(s.ready(3000), true);
  s.look(THERE, "Delete the folder?", 5000);
  assert.equal(s.ready(5900), false);
  assert.equal(s.ready(6000), true);
});

test("after scrolling a moment is enough, but never less than a new button needs", () => {
  const s = new Steady();
  s.look(HERE, "q", 0);
  s.look(THERE, "q", 100, true);
  assert.equal(s.ready(500), false);
  assert.equal(s.ready(1000), true);
  s.look(HERE, "q", 4000, true);
  assert.equal(s.ready(4299), false);
  assert.equal(s.ready(4300), true);
});

test("out of sight it takes nothing, and creeping counts as moving", () => {
  const s = new Steady();
  s.look(HERE, "q", 0);
  s.look(null, "q", 2000);
  assert.equal(s.ready(9000), false);
  s.look(HERE, "q", 9000);
  assert.equal(s.ready(9500), false);
  for (let t = 0; t <= 10; t++) s.look({ x: 40, y: 200 + t }, "q", 11000 + t * 60);
  assert.equal(s.ready(11700), false);
});
