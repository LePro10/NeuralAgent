import assert from "node:assert/strict";
import { test } from "node:test";
import type { State } from "@neuralagent/protocol";
import { widgetCounts, widgetSnapshot, widgetSync } from "./widgets.ts";

const session = (id: string, profile_id: string, status: string, since: number, alive = true) => ({
  id,
  workspace_id: "w1",
  profile_id,
  title: `Agent ${id}`,
  cwd: "/x",
  status,
  status_since: since * 1000,
  started_at: 0,
  busy_ms: 0,
  cols: 80,
  rows: 24,
  alive,
  status_source: "hooks",
});

const state = {
  workspaces: [{ id: "w1", name: "shop" }],
  profiles: [
    { id: "p-c", engine: "claude" },
    { id: "p-o", engine: "codex" },
    { id: "p-s", engine: "shell" },
  ],
  sessions: {
    a: session("a", "p-c", "working", 10),
    b: session("b", "p-o", "waiting", 5),
    c: session("c", "p-s", "working", 1),
    d: session("d", "p-c", "error", 7),
    e: session("e", "p-c", "done", 3, false),
    f: session("f", "install:claude", "working", 1),
  },
  limits: [{ engine: "claude", window: "5h", used_percent: 41.6, resets_at: 9000, updated_at: 0 }],
} as unknown as State;

test("the snapshot lists agents most relevant first, without shells and installers", () => {
  const s = widgetSnapshot(state, { id: "h1", name: "Mac" });
  assert.deepEqual(
    s.agents.map((a) => `${a.id}:${a.s}:${a.e}`),
    ["b:n:o", "d:e:c", "a:w:c"],
  );
  assert.equal(s.agents[0]!.p, "shop");
  assert.equal(s.agents[0]!.since, 5);
  assert.deepEqual(s.limits, [{ e: "c", w: "5h", pct: 42, resets: 9 }]);
  assert.deepEqual(widgetCounts(s), { running: 3, working: 1, waiting: 1 });
});

test("sync sends only changes and falls back to counts on old APKs", async () => {
  const sent: string[] = [];
  const counts: string[] = [];
  const sync = widgetSync(
    async (j) => {
      sent.push(j);
      throw new Error("old APK");
    },
    async (computer, c) => void counts.push(`${computer}:${c.running}`),
    0,
  );
  const s = widgetSnapshot(state, { id: "h1", name: "Mac" });
  sync.update(s);
  sync.update(s);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(sent.length, 1);
  assert.deepEqual(counts, ["Mac:3"]);
  sync.update({ ...s, agents: [] });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(sent.length, 1, "no second try after the first rejection");
  assert.deepEqual(counts, ["Mac:3", "Mac:0"]);
});
