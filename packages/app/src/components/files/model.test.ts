import assert from "node:assert/strict";
import { test } from "node:test";
import { moveBetween } from "./model.ts";

test("a folder change knows which way it goes", () => {
  assert.equal(moveBetween("/a", "/a/src"), "in");
  assert.equal(moveBetween("/a/src/routes", "/a"), "out");
  assert.equal(moveBetween("/a/src", "/a/docs"), undefined);
  assert.equal(moveBetween("/a/src", "/a/srcx"), undefined);
  assert.equal(moveBetween(undefined, "/a"), undefined);
});
