import assert from "node:assert/strict";
import { test } from "node:test";
import type { Profile } from "@neuralagent/protocol";
import { REQUEST_MS, requestInWorkspace, takeRequest } from "./requests.ts";

test("a request waits for its own workspace and runs once", () => {
  const codex = { id: "codex" } as Profile;
  requestInWorkspace("w1", { start: codex });
  assert.equal(takeRequest("w2"), null);
  assert.deepEqual(takeRequest("w1"), { start: codex });
  assert.equal(takeRequest("w1"), null);
});

test("a request that waited too long is dropped", () => {
  requestInWorkspace("w1", { act: "files" }, 1000);
  assert.equal(takeRequest("w1", 1000 + REQUEST_MS), null);
  assert.equal(takeRequest("w1", 1001), null);
});
