import assert from "node:assert/strict";
import { test } from "node:test";
import { pickSessions, type Sessions } from "./wsSessions.ts";

const s = (id: string, ws: string, status = "idle") => ({ id, workspace_id: ws, status }) as unknown as NonNullable<Sessions[string]>;

test("keeps only the workspace's sessions", () => {
  const all = { a: s("a", "W"), b: s("b", "X"), c: s("c", "W") };
  assert.deepEqual(Object.keys(pickSessions(all, "W", undefined)!), ["a", "c"]);
});

test("returns the same object while none of its sessions changed", () => {
  const a = s("a", "W");
  const first = pickSessions({ a, b: s("b", "X") }, "W", undefined);
  // another workspace's agent changes: same object
  assert.equal(pickSessions({ a, b: s("b", "X", "working") }, "W", first), first);
  // its own agent changes, one is added or removed: a new one
  assert.notEqual(pickSessions({ a: s("a", "W", "working") }, "W", first), first);
  assert.notEqual(pickSessions({ a, c: s("c", "W") }, "W", first), first);
  assert.notEqual(pickSessions({}, "W", first), first);
  assert.equal(pickSessions(undefined, "W", first), undefined);
});
