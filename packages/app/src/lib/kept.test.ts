import assert from "node:assert/strict";
import { test } from "node:test";
import type { DaemonClient } from "@neuralagent/protocol";
import { keep, recall } from "./kept.ts";

const client = () => ({}) as DaemonClient;

test("an answer is there for the next one who asks, per computer", () => {
  const [a, b] = [client(), client()];
  assert.equal(recall(a, "system.status"), null);
  keep(a, "system.status", { os: "macos" });
  assert.deepEqual(recall(a, "system.status"), { os: "macos" });
  assert.equal(recall(b, "system.status"), null);
});

test("the same answer again stays the same object, so nothing is drawn again", () => {
  const c = client();
  const first = { a: 1 };
  keep(c, "k", first);
  keep(c, "k", { a: 1 });
  assert.equal(recall(c, "k"), first);
  keep(c, "k", { a: 2 });
  assert.deepEqual(recall(c, "k"), { a: 2 });
  keep(c, "k", null);
  assert.equal(recall(c, "k"), null);
});
