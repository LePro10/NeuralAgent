import assert from "node:assert/strict";
import { test } from "node:test";
import { DaemonClient, type Transport } from "./client.ts";

/** A daemon that answers `cv_attach` when the test says so. */
function daemon() {
  const asked: number[] = [];
  const t: Transport = {
    onmessage: null,
    onclose: null,
    close: () => {},
    send(text) {
      const m = JSON.parse(text);
      if (m.t === "hello") queueMicrotask(() => t.onmessage?.(JSON.stringify({ t: "hello_ok", daemon_version: "1", host: null, features: [] })));
      if (m.t === "req" && m.req.m === "cv_attach") asked.push(m.id);
    },
  };
  const answer = (id: number) => t.onmessage?.(JSON.stringify({ t: "res", id, ok: true, r: { messages: [], more: false, meta: {}, prompt: null, tasks: [] } }));
  return { t, asked, answer };
}

test("two places open the same conversation at once: both get it", async () => {
  const d = daemon();
  const c = new DaemonClient(async () => d.t, { name: "test", platform: "test" } as never);
  const got: string[] = [];
  const sink = (name: string) => ({ reset: () => got.push(name), event: () => {} });
  // The waiting row on the list, and the chat a moment later.
  c.attachCv("s", sink("row"));
  c.attachCv("s", sink("chat"));
  while (d.asked.length < 2) await new Promise((r) => setTimeout(r, 1));
  for (const id of d.asked) d.answer(id);
  await new Promise((r) => setTimeout(r, 5));
  c.close();
  assert.deepEqual(got.sort(), ["chat", "row"]);
});
