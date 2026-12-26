// The Usage page's numbers (UsagePage.tsx): the plan limits per agent CLI as the Claude Code kit's
// limit bars want them, and the daemon's usage report summed by day, model and project.
// Pure, so it is unit-tested (usage.test.ts); the page only renders it.
import type { TokenCounts, UsageLimit, UsageRow } from "@neuralagent/protocol";
import type { UsageLimit as LimitBar } from "fluid-goo/claude-code";

export const ENGINES: Record<string, string> = { claude: "Claude Code", codex: "Codex", gemini: "Gemini CLI", opencode: "OpenCode" };
export const engineName = (e: string) => ENGINES[e] ?? e.charAt(0).toUpperCase() + e.slice(1);

const MODELS: Record<string, string> = { opus: "Opus", sonnet: "Sonnet", haiku: "Haiku", fable: "Fable" };

/** A Claude model id as people say it ("claude-opus-5-5" → "Opus 5.5", dated ids too); others stay as they are. */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id);
  if (!m || !MODELS[m[1]!]) return id;
  return `${MODELS[m[1]!]} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

/** Agent time as a figure and its unit: minutes below an hour, else hours with one decimal. */
export function agentTime(ms: number): { value: number; unit: string } {
  const min = ms / 60000;
  return min < 60 ? { value: Math.round(min), unit: "min" } : { value: Math.round(min / 6) / 10, unit: "h" };
}

/** "5h" → "Current session", "7d" → "Weekly" (or "Weekly · all models" next to a model's own week), "7d_opus" → "Weekly · Opus". */
export function windowLabel(window: string, minutes: number | undefined, perModel: boolean): string {
  if (window === "5h") return "Current session";
  if (window === "7d") return perModel ? "Weekly · all models" : "Weekly";
  const model = /^7d_(.+)$/.exec(window)?.[1];
  if (model) return `Weekly · ${MODELS[model] ?? model.charAt(0).toUpperCase() + model.slice(1)}`;
  const m = minutes ?? 0;
  if (m && m % 1440 === 0) return `${m / 1440} days`;
  if (m && m % 60 === 0) return `${m / 60} hours`;
  return window;
}

/** The session first, then the week, then a model's own week. */
const RANK = (w: string) => (w === "5h" ? 0 : w === "7d" ? 1 : w.startsWith("7d_") ? 2 : 3);

export interface EngineLimits {
  engine: string;
  name: string;
  /** When the CLI last reported them (ms). */
  updatedAt: number;
  bars: LimitBar[];
}

/** The limits grouped per agent CLI (Claude Code first), as the kit's bars (`used` is 0..1). */
export function limitsByEngine(limits: UsageLimit[]): EngineLimits[] {
  const engines = [...new Set(limits.map((l) => l.engine))].sort((a, b) => Number(b === "claude") - Number(a === "claude") || a.localeCompare(b));
  return engines.map((engine) => {
    const own = limits.filter((l) => l.engine === engine).sort((a, b) => RANK(a.window) - RANK(b.window) || a.window.localeCompare(b.window));
    const perModel = own.some((l) => l.window.startsWith("7d_"));
    return {
      engine,
      name: engineName(engine),
      updatedAt: Math.max(...own.map((l) => l.updated_at)),
      bars: own.map((l) => ({ id: l.window, label: windowLabel(l.window, l.window_minutes, perModel), used: l.used_percent / 100, resetsAt: l.resets_at })),
    };
  });
}

/** "in 2 h 14 min" within a day (the kit says "Resets in …"), else null (the kit's own weekday and time). */
export function resetsIn(at: number, now: number, duration: (ms: number) => string): string | null {
  const left = at - now;
  if (left <= 0) return "now";
  return left < 24 * 3600_000 ? `in ${duration(left)}` : null;
}

/** "just now", "4 min ago", "2 h ago". */
export function ago(ms: number, now: number): string {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} days ago`;
}

export const ZERO: TokenCounts = { input: 0, output: 0, cache_read: 0, cache_write: 0 };
const add = (a: TokenCounts, b: TokenCounts): TokenCounts => ({ input: a.input + b.input, output: a.output + b.output, cache_read: a.cache_read + b.cache_read, cache_write: a.cache_write + b.cache_write });
export const tokenSum = (t: TokenCounts) => t.input + t.output + t.cache_read + t.cache_write;

export interface Totals {
  tokens: TokenCounts;
  /** Known cost (rows without a price add nothing). */
  cost: number;
  /** Some rows have no price (their model is unknown to the price list). */
  unpriced: boolean;
  calls: number;
}

export function totalsOf(rows: UsageRow[]): Totals {
  return rows.reduce<Totals>(
    (t, r) => ({ tokens: add(t.tokens, r.tokens), cost: t.cost + (r.cost_usd ?? 0), unpriced: t.unpriced || r.cost_usd == null, calls: t.calls + Number(r.calls) }),
    { tokens: ZERO, cost: 0, unpriced: false, calls: 0 },
  );
}

export interface Group extends Totals {
  key: string;
  label: string;
  /** The agent CLI, for a model's row. */
  engine?: string;
}

/** Rows summed per key, the most expensive first (then the most tokens). */
export function groupBy(rows: UsageRow[], keyOf: (r: UsageRow) => string, labelOf: (k: string, r: UsageRow) => string, engineOf?: (r: UsageRow) => string): Group[] {
  const map = new Map<string, { label: string; engine?: string; rows: UsageRow[] }>();
  for (const r of rows) {
    const k = keyOf(r);
    const g = map.get(k) ?? { label: labelOf(k, r), engine: engineOf?.(r), rows: [] };
    g.rows.push(r);
    map.set(k, g);
  }
  return [...map.entries()]
    .map(([key, g]) => ({ key, label: g.label, engine: g.engine, ...totalsOf(g.rows) }))
    .sort((a, b) => b.cost - a.cost || tokenSum(b.tokens) - tokenSum(a.tokens));
}

/** `YYYY-MM-DD` of a local date. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export interface Day {
  day: string;
  /** "9 Dec". */
  label: string;
  /** Cost per agent CLI. */
  cost: Record<string, number>;
}

/** The last `days` days up to today (oldest first), each with its cost per agent CLI. */
export function costByDay(rows: UsageRow[], days: number, now: number): Day[] {
  const out: Day[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const day = dayKey(d);
    const cost: Record<string, number> = {};
    for (const r of rows) if (r.day === day && r.cost_usd != null) cost[r.engine] = (cost[r.engine] ?? 0) + r.cost_usd;
    out.push({ day, label: d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), cost });
  }
  return out;
}

/** A cost as shown: the known amount, or "no price" when none of it has one. What is left out of a sum is named once, by the total. */
export function costText(g: Pick<Totals, "cost" | "unpriced">, money: (usd: number) => string): string {
  return g.unpriced && g.cost === 0 ? "no price" : money(g.cost);
}

/** After this long without a report a limit is shown as old: agents report while they work. */
export const STALE_MS = 3 * 3600_000;

/** How much a limit's last report still says: current, too old to trust, or from before its reset. */
export function limitState(resetsAt: number | string | undefined, updatedAt: number, now: number): "live" | "old" | "reset" {
  if (typeof resetsAt === "number" && resetsAt <= now) return "reset";
  return now - updatedAt > STALE_MS ? "old" : "live";
}

/** What is left of a limit, in whole percent (0 when reached or past it). */
export const leftPercent = (used: number) => Math.max(0, Math.round((1 - used) * 100));

/** How many different models have no price: their use is missing from every cost total. */
export const unpricedModels = (rows: UsageRow[]) => new Set(rows.filter((r) => r.cost_usd == null).map((r) => r.model)).size;
