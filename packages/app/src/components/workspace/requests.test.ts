import assert from "node:assert/strict";
import { test } from "node:test";
import type { Profile } from "@neuralagent/protocol";
import { requestAgent, takeRequest } from "./requests.ts";

test("a request waits for its own workspace and runs once", () => {
  const codex = { id: "codex" } as Profile;
  requestAgent("w1", codex);
  assert.equal(takeRequest("w2"), null);
  assert.equal(takeRequest("w1")?.start, codex);
  assert.equal(takeRequest("w1"), null);
});
