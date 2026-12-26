import assert from "node:assert/strict";
import { test } from "node:test";
import type { UsageLimit, UsageRow } from "@neuralagent/protocol";
import { agentTime, ago, costByDay, leftPercent, limitState, unpricedModels, costText, groupBy, limitsByEngine, modelName, resetsIn, totalsOf, windowLabel } from "./usage.ts";
import { money } from "../../lib/format.ts";

const limit = (engine: string, window: string, used: number, extra: Partial<UsageLimit> = {}): UsageLimit => ({ engine, window, used_percent: used, updated_at: 1000, ...extra });
const row = (day: string, engine: string, model: string, cost: number | undefined, input = 100, extra: Partial<UsageRow> = {}): UsageRow =>
  ({ day, engine, model, tokens: { input, output: 10, cache_read: 1000, cache_write: 5 }, cost_usd: cost, calls: 2, ...extra }) as UsageRow;

test("limit windows in plain words", () => {
  assert.equal(windowLabel("5h", 300, false), "Current session");
  assert.equal(windowLabel("7d", 10080, false), "Weekly");
  assert.equal(windowLabel("7d", 10080, true), "Weekly · all models");
  assert.equal(windowLabel("7d_opus", 10080, true), "Weekly · Opus");
  assert.equal(windowLabel("3d", 4320, false), "3 days");
  assert.equal(windowLabel("12h", 720, false), "12 hours");
});

test("limits per agent CLI: Claude first, session before week, used as a fraction", () => {
  const list = [limit("codex", "7d", 3, { updated_at: 50 }), limit("claude", "7d_opus", 81), limit("claude", "5h", 42, { resets_at: 9000, updated_at: 2000 }), limit("claude", "7d", 100)];
  const [claude, codex] = limitsByEngine(list);
  assert.equal(claude!.name, "Claude Code");
  assert.equal(claude!.updatedAt, 2000);
  assert.deepEqual(
    claude!.bars.map((b) => [b.id, b.label, b.used]),
    [
      ["5h", "Current session", 0.42],
      ["7d", "Weekly · all models", 1],
      ["7d_opus", "Weekly · Opus", 0.81],
    ],
  );
  assert.equal(claude!.bars[0]!.resetsAt, 9000);
  assert.equal(codex!.name, "Codex");
  assert.equal(codex!.bars[0]!.label, "Weekly");
});

test("reset within a day says how long; later ones are left to the kit", () => {
  const d = (ms: number) => `${Math.round(ms / 60000)} min`;
  assert.equal(resetsIn(10 * 60000, 0, d), "in 10 min");
  assert.equal(resetsIn(2 * 86400000, 0, d), null);
  assert.equal(resetsIn(0, 5, d), "now");
  assert.equal(ago(0, 20_000), "just now");
  assert.equal(ago(0, 4 * 60000), "4 min ago");
  assert.equal(ago(0, 2 * 3600000), "2 h ago");
});

test("totals and groups: unknown prices are said, not counted", () => {
  const rows = [row("2026-12-08", "claude", "opus", 1.5), row("2026-12-09", "claude", "opus", 0.5), row("2026-12-09", "codex", "mystery", undefined, 900)];
  const t = totalsOf(rows);
  assert.equal(t.cost, 2);
  assert.equal(t.unpriced, true);
  assert.equal(t.calls, 6);
  assert.equal(t.tokens.input, 1100);
  const byModel = groupBy(rows, (r) => `${r.engine}/${r.model}`, (_k, r) => r.model, (r) => r.engine);
  assert.deepEqual(
    byModel.map((g) => [g.label, g.engine, g.cost, g.unpriced]),
    [
      ["opus", "claude", 2, false],
      ["mystery", "codex", 0, true],
    ],
  );
  const money = (n: number) => `$${n.toFixed(2)}`;
  assert.equal(costText(byModel[0]!, money), "$2.00");
  assert.equal(costText(byModel[1]!, money), "no price");
  assert.equal(costText(t, money), "$2.00");
});

test("cost per day: every day of the range, oldest first, per agent CLI", () => {
  const now = new Date(2026, 11, 9, 15, 0).getTime();
  const rows = [row("2026-12-09", "claude", "opus", 1), row("2026-12-09", "codex", "gpt", 0.25), row("2026-12-07", "claude", "opus", 2), row("2026-11-01", "claude", "opus", 9)];
  const days = costByDay(rows, 3, now);
  assert.deepEqual(
    days.map((d) => [d.day, d.cost]),
    [
      ["2026-12-07", { claude: 2 }],
      ["2026-12-08", {}],
      ["2026-12-09", { claude: 1, codex: 0.25 }],
    ],
  );
  assert.equal(days[2]!.label, "9 Dec");
});

test("model names and agent time as people say them", () => {
  assert.equal(modelName("claude-opus-5-5"), "Opus 5.5");
  assert.equal(modelName("claude-sonnet-4-5-20250929"), "Sonnet 4.5");
  assert.equal(modelName("claude-opus-4-20250514"), "Opus 4");
  assert.equal(modelName("gpt-5-codex"), "gpt-5-codex");
  assert.equal(modelName("claude-mystery-1"), "claude-mystery-1");
  assert.deepEqual(agentTime(30_000), { value: 1, unit: "min" });
  assert.deepEqual(agentTime(42 * 60000), { value: 42, unit: "min" });
  assert.deepEqual(agentTime(150 * 60000), { value: 2.5, unit: "h" });
});

test("an old limit report is not shown as current", () => {
  const now = 1_000_000_000;
  assert.equal(limitState(now + 1000, now - 60_000, now), "live");
  assert.equal(limitState(now + 1000, now - 4 * 3600_000, now), "old");
  assert.equal(limitState(now - 1, now - 60_000, now), "reset");
  assert.equal(limitState(undefined, now, now), "live");
});

test("what is left, and how many models miss from the cost", () => {
  assert.equal(leftPercent(0.83), 17);
  assert.equal(leftPercent(1.2), 0);
  assert.equal(unpricedModels([row("d", "claude", "a", 1), row("d", "codex", "b", null), row("e", "codex", "b", null), row("d", "codex", "c", null)]), 2);
});

test("a big sum is read in thousands, a tiny one keeps its cent", () => {
  assert.deepEqual([1234567.8, 1299.26, 999, 12.3, 0.004].map(money), ["$1,234,567.80", "$1,299.26", "$999.00", "$12.30", "$0.004"]);
});
