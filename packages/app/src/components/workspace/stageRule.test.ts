import assert from "node:assert/strict";
import { test } from "node:test";
import { PATIENCE, START_PATIENCE, changesNow, type Place } from "./stageRule.ts";

const a: Place = { page: "ws-a", tab: "a1" };
const b: Place = { page: "ws-b", tab: "b1" };
const o = { there: () => true, whole: () => false, waited: 0 };

test("a wall that is not whole yet leaves the old place on the stage", () => {
  assert.equal(changesNow(b, a, o), false);
  assert.equal(changesNow({ ...a, tab: "a2" }, a, o), false, "another tab of the same workspace too");
});

test("it takes the stage once it is whole, and after a while in any case", () => {
  assert.equal(changesNow(b, a, { ...o, whole: (t) => t === "b1" }), true);
  assert.equal(changesNow(b, a, { ...o, waited: PATIENCE }), true);
});

test("a page, and a workspace without a tab, never wait", () => {
  assert.equal(changesNow({ page: "agents" }, a, o), true);
  assert.equal(changesNow({ page: "ws-new" }, a, o), true);
});

test("the first place of all waits longer: the launch screen is still up", () => {
  assert.equal(changesNow(b, null, { ...o, waited: PATIENCE }), false);
  assert.equal(changesNow(b, null, { ...o, waited: START_PATIENCE }), true);
});

test("nothing is waited for in front of a place that is gone", () => {
  assert.equal(changesNow(b, a, { ...o, there: (p) => p !== a }), true);
});
