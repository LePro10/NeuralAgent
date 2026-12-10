// Usage: how close am I to my plan's limits, and how much did my agents use lately. First the
// limits per agent CLI (the Claude Code kit's limit bars: session and week, with the reset time),
// then the chosen range: four figures and the cost per day, then by model and by project. The
// numbers come from the CLIs' own transcripts on this computer (the daemon's usage report) and
// from what the CLIs report about their limits. Desktop page and pushed phone page alike.
//
// Loading is quiet: the first report usually arrives at once, so nothing stands in for it at first;
// only when reading takes a moment does one line with a spinner fade in (no grey bones, no fake
// bars), and the figures, the chart and the tables then fade in with the real numbers. While
// another range loads, the numbers shown stay and dim a little.
import type { UsageReport } from "@neuralagent/protocol";
import { Page, useLayoutMode } from "@neuralagent/ui";
import {
  ArrowClockwiseIcon,
  Banner,
  Button,
  Card,
  EmptyState,
  GlassScope,
  NavigationBarButton,
  SegmentedControl,
  SpendChart,
  Spinner,
  Stat,
  Table,
  ToolbarButton,
  useElementWidth,
  type TableColumn,
} from "fluid-goo";
import { formatUsageReset, UsageView } from "fluid-goo/claude-code";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { compact, duration, money } from "../lib/format";
import { useClient, useDaemon } from "../lib/store";
import { agentTime, ago, costByDay, costText, engineName, groupBy, limitsByEngine, modelName, resetsIn, tokenSum, totalsOf, type Group } from "./usage/usage";

type Range = "1" | "7" | "30";

/** How long the first report may take before the "Reading…" line fades in: most arrive well within it. */
const QUIET_MS = 400;

/** True once `on` has stayed true for `ms`. */
function useLate(on: boolean, ms: number) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    setLate(false);
    if (!on) return;
    const t = window.setTimeout(() => setLate(true), ms);
    return () => window.clearTimeout(t);
  }, [on, ms]);
  return on && late;
}
const RANGES: { value: Range; label: string }[] = [
  { value: "1", label: "Today" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
];

export function UsagePage() {
  const client = useClient();
  const phone = useLayoutMode() === "phone";
  const limits = useDaemon((c) => c.state?.limits);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const [days, setDays] = useState<Range>("7");
  const [report, setReport] = useState<UsageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(
    async (d: Range) => {
      setLoading(true);
      setError(null);
      try {
        setReport((await client.req({ m: "usage_report", p: { days: Number(d) } })) as UsageReport);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
        setNow(Date.now());
      }
    },
    [client],
  );
  useEffect(() => {
    void load(days);
  }, [days, load]);
  // Reset times and "updated … ago" stay true while the page is open.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const engines = useMemo(() => limitsByEngine(limits ?? []), [limits]);
  const rows = useMemo(() => report?.rows ?? [], [report]);
  const totals = useMemo(() => totalsOf(rows), [rows]);
  // Agent time counts only agents run in NeuralAgent, tokens every transcript on this computer: no
  // time yet (under half a minute) is shown as no figure, not as "0 min" next to thousands of calls.
  const busy = agentTime(Object.values(report?.busy_ms ?? {}).reduce((a, b) => a + Number(b), 0));
  const byDay = useMemo(() => costByDay(rows, Number(days), now), [rows, days, now]);
  const series = useMemo(() => [...new Set(rows.map((r) => r.engine))].map((e) => ({ key: e, label: engineName(e) })), [rows]);
  const byModel = useMemo(() => groupBy(rows, (r) => `${r.engine}/${r.model}`, (_k, r) => modelName(r.model), (r) => r.engine), [rows]);
  const byProject = useMemo(() => groupBy(rows, (r) => r.workspace_id ?? "", (k) => workspaces?.find((w) => w.id === k)?.name ?? "Other folders"), [rows, workspaces]);

  const first = !report && !error;
  const slow = useLate(first, QUIET_MS);
  const refresh = () => void (loading || load(days));
  const action = phone ? (
    <NavigationBarButton icon={<ArrowClockwiseIcon />} aria-label="Refresh" disabled={loading} onClick={refresh} />
  ) : (
    <ToolbarButton icon={<ArrowClockwiseIcon />} aria-label="Refresh" title="Read the transcripts again" disabled={loading} onClick={refresh} />
  );

  return (
    <Page title="Usage" actions={action}>
      {/* Opaque cards, as on the Agents page: the chart's glass annotation floats over content, not over glass. */}
      <GlassScope glass={false}>
        <div className="na-usage">
          {/* ── how close to the limits ── */}
          {engines.length > 0 ? (
            <section className="na-usage__limits" aria-label="Plan limits">
              {engines.map((e) => (
                <Card key={e.engine} variant="solid" title={e.name} description={`Plan limits · updated ${ago(e.updatedAt, now)}`} className="na-usage__card">
                  <UsageView
                    className="na-usage__bars"
                    limits={e.bars}
                    now={() => now}
                    formatReset={(r) => (typeof r === "number" ? (resetsIn(r, now, duration) ?? formatUsageReset(r, now)) : r)}
                  />
                </Card>
              ))}
            </section>
          ) : (
            <p className="na-usage__note">Plan limits show here once Claude Code or Codex report them (subscription plans only).</p>
          )}

          {/* ── how much lately ── */}
          <Card
            variant="solid"
            title="Activity"
            actions={<SegmentedControl<Range> size="sm" aria-label="Range" options={RANGES} value={days} onValueChange={setDays} />}
            className="na-usage__card"
          >
            {error ? (
              <Banner tone="danger" title="Could not read usage" actions={<Button size="sm" onClick={refresh}>Try again</Button>}>
                {error}
              </Banner>
            ) : first ? (
              <div className="na-usage__reading" data-show={slow || undefined} role="status">
                <Spinner size="sm" aria-hidden />
                <span>Reading the agents’ transcripts…</span>
              </div>
            ) : rows.length === 0 ? (
              <EmptyState size="sm" illustration="search" title="No usage in this range" description="Agent runs from Claude Code and Codex on this computer show up here." />
            ) : (
              <div className="na-usage__in" data-busy={loading || undefined}>
                <div className="na-usage__figures">
                  <Stat variant="plain" label="API price equivalent" value={totals.cost} format={(v) => (totals.unpriced && v === 0 ? "—" : money(v))} />
                  <Stat variant="plain" label="Tokens" value={tokenSum(totals.tokens)} format={compact} />
                  <Stat variant="plain" label="Model calls" value={totals.calls} format={compact} />
                  {busy.value > 0 && <Stat variant="plain" label="Agent time" value={busy.value} unit={busy.unit} />}
                </div>
                {days !== "1" && (
                  <SpendChart aria-label="API price equivalent per day" height={180} series={series} data={byDay.map((d) => ({ label: d.label, values: d.cost }))} />
                )}
              </div>
            )}
          </Card>

          {!error && rows.length > 0 && (
            <>
              <Card variant="solid" title="By model" className="na-usage__card na-usage__in" data-busy={loading || undefined}>
                <ModelTable groups={byModel} />
              </Card>
              <Card variant="solid" title="By project" className="na-usage__card na-usage__in" data-busy={loading || undefined}>
                <Table<Group>
                  aria-label="Usage by project"
                  dense
                  rowKey={(g) => g.key}
                  data={byProject}
                  columns={[
                    { key: "label", header: "Project" },
                    { key: "tokens", header: "Tokens", align: "end", render: (g) => compact(tokenSum(g.tokens)) },
                    { key: "cost", header: "Cost", align: "end", render: (g) => costText(g, money) },
                  ]}
                />
              </Card>
              <p className="na-usage__note">
                {totals.unpriced ? "— means the model's price is unknown, so it is not counted. " : ""}
                Costs are estimates at API list prices, from the agents' transcripts on this computer. With a subscription you pay the plan, not these amounts.
              </p>
            </>
          )}
        </div>
      </GlassScope>
    </Page>
  );
}

/** By model: what each model used, the token kinds when there is room for them. */
function ModelTable({ groups }: { groups: Group[] }) {
  const box = useRef<HTMLDivElement>(null);
  const wide = useElementWidth(box) >= 640;
  const kinds: TableColumn<Group>[] = wide
    ? [
        { key: "input", header: "Input", align: "end", render: (g) => compact(g.tokens.input) },
        { key: "output", header: "Output", align: "end", render: (g) => compact(g.tokens.output) },
        { key: "cache_read", header: "Cache read", align: "end", render: (g) => compact(g.tokens.cache_read) },
        { key: "cache_write", header: "Cache write", align: "end", render: (g) => compact(g.tokens.cache_write) },
      ]
    : [];
  return (
    <div ref={box}>
      <Table<Group>
        aria-label="Usage by model"
        dense
        rowKey={(g) => g.key}
        data={groups}
        columns={[
          { key: "label", header: "Model" },
          ...(wide ? [{ key: "engine", header: "Agent", muted: true, render: (g: Group) => engineName(g.engine ?? "") }] : []),
          ...kinds,
          { key: "tokens", header: wide ? "Total" : "Tokens", align: "end", render: (g) => compact(tokenSum(g.tokens)) },
          { key: "cost", header: "Cost", align: "end", render: (g) => costText(g, money) },
        ]}
      />
    </div>
  );
}
