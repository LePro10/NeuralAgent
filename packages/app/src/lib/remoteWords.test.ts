import assert from "node:assert/strict";
import { test } from "node:test";
import { reachText, relayLost } from "./remoteWords.ts";

test("only a computer that is online says it can be reached", () => {
  const can = /can reach/;
  assert.match(reachText({ status: "online", paused: false }), can);
  for (const status of ["offline", "connecting", "off"] as const) assert.doesNotMatch(reachText({ status, paused: false }), can, status);
  assert.doesNotMatch(reachText({ status: "online", paused: true }), can);
});

test("a next try after a failed one still counts as out of reach", () => {
  assert.equal(relayLost({ status: "connecting", paused: false, error: "x" }), true);
  assert.equal(relayLost({ status: "connecting", paused: false }), false);
  assert.equal(relayLost({ status: "offline", paused: true }), false);
});
