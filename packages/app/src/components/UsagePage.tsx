// Usage answers three questions in this order: how much of my plan is left, when does it come back,
// and what cost the most. First the limits per agent CLI (what is left, the reset time, a bar; a
// report that is old or from before the reset says so instead of looking current), then the chosen
// range: the cost at API prices, the cost per day, and by project and model as ranked rows. The
// numbers come from the CLIs' own transcripts on this computer (the daemon's usage report) and from
// what the CLIs report about their limits. Desktop page and pushed phone page alike.
//
// Loading holds the final layout: the same headings, figure, chart and rows are there from the first
// frame, empty, so nothing jumps when the report arrives.
import type { UsageReport } from "@neuralagent/protocol";
import { Page, useLayoutMode } from "@neuralagent/ui";
import {
  ArrowClockwiseIcon,
  Banner,
  Button,
  ChevronRightIcon,
  GlassGroup,
  GlassGroupButton,
  GlassScope,
  NavigationBarButton,
  Progress,
  SegmentedControl,
  SpendChart,
  Table,
  useElementWidth,
  type TableColumn,
} from "fluid-goo";
import { formatUsageReset } from "fluid-goo/claude-code";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { compact, duration, money } from "../lib/format";
import { useRemembered } from "../lib/remember";
import { useClient, useDaemon } from "../lib/store";
import { useWindowState } from "./workspace/windowState";
import { AgentLogo } from "./AgentLogo";
import { agentTime, ago, costByDay, costText, engineName, groupBy, leftPercent, limitState, limitsByEngine, modelName, resetsIn, tokenSum, totalsOf, unpricedModels, type EngineLimits, type Group } from "./usage/usage";

type Range = "1" | "7" | "30";
const RANGES: { value: Range; label: string }[] = [
  { value: "1", label: "Today" },
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
];
/** Figures older than this are read again while the page is looked at. */
const STALE_MS = 5 * 60_000;
let grown = false;
/** Rows of a ranked list before "Show all". */
const TOP = 5;
/** The last report, also from the last run: the page opens with it at once and refreshes behind. */
interface Got {
  days: Range;
  report: UsageReport;
}
const KEPT = "neuralagent.usage";
let last: Got | null = null;
function lastReport(): Got | null {
  if (last) return last;
  try {
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? "null") as Got | null;
    if (kept?.report?.rows && RANGES.some((r) => r.value === kept.days)) last = kept;
  } catch {
    // Unreadable, or no storage: the page starts empty, as the first time.
  }
  return last;
}
function keep(got: Got) {
  last = got;
  try {
    localStorage.setItem(KEPT, JSON.stringify(got));
  } catch {
    // It lasts for this run.
  }
}
/** Chart colours per agent CLI: the palette's second colour is orange, and orange only means "needs you". */
const ENGINE_COLOR: Record<string, string> = { claude: "var(--fg-accent)", codex: "var(--fg-system-teal)" };

export function UsagePage() {
  const client = useClient();
  const phone = useLayoutMode() === "phone";
  const limits = useDaemon((c) => c.state?.limits);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const catalog = useDaemon((c) => c.state?.catalog);
  const [days, setDays] = useState<Range>(() => lastReport()?.days ?? "7");
  // The report with the range it is for: while another range loads, the old numbers stay and dim.
  const [got, setGot] = useState(lastReport);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [tokens, setTokens] = useRemembered("usage.tokens", false);
  // The bars grow the first time and for another range. Coming back to the page, they stand.
  const [still] = useState(() => (grown ? days : null));
  useEffect(() => void (grown = true), []);

  /** The newest question: a slow answer for a range left behind must not take its place. */
  const asked = useRef(0);
  const load = useCallback(
    async (d: Range) => {
      const mine = ++asked.current;
      setLoading(true);
      setError(null);
      try {
        const next: Got = { days: d, report: (await client.req({ m: "usage_report", p: { days: Number(d) } })) as UsageReport };
        if (mine !== asked.current) return;
        keep(next);
        setGot(next);
      } catch (e) {
        if (mine === asked.current) setError((e as Error).message);
      } finally {
        if (mine === asked.current) {
          setLoading(false);
          setNow(Date.now());
        }
      }
    },
    [client],
  );
  useEffect(() => {
    void load(days);
  }, [days, load]);
  // Reset times and "… ago" stay true while the page is open.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  // Left open all day, the figures are not this morning's: read again when they are some minutes old and somebody is there.
  const read = useRef(0);
  const { visible, focused } = useWindowState();
  useEffect(() => {
    if (loading) read.current = Date.now();
    else if (visible && focused && read.current && Date.now() - read.current > STALE_MS) void load(days);
  }, [loading, visible, focused, now, days, load]);

  const report = got?.report ?? null;
  const shownDays = got?.days ?? days;
  const engines = useMemo(() => limitsByEngine(limits ?? []), [limits]);
  const rows = useMemo(() => report?.rows ?? [], [report]);
  const totals = useMemo(() => totalsOf(rows), [rows]);
  const unpriced = useMemo(() => unpricedModels(rows), [rows]);
  // Agent time counts only agents run in NeuralAgent: none yet is left out, not shown as "0 min".
  const busy = agentTime(Object.values(report?.busy_ms ?? {}).reduce((a, b) => a + Number(b), 0));
  const byDay = useMemo(() => costByDay(rows, Number(shownDays), now), [rows, shownDays, now]);
  const series = useMemo(() => [...new Set(rows.map((r) => r.engine))].map((e) => ({ key: e, label: engineName(e), color: ENGINE_COLOR[e] ?? "var(--fg-system-gray)" })), [rows]);
  const byModel = useMemo(() => groupBy(rows, (r) => `${r.engine}/${r.model}`, (_k, r) => modelName(r.model), (r) => r.engine), [rows]);
  const byProject = useMemo(() => groupBy(rows, (r) => r.workspace_id ?? "", (k) => workspaces?.find((w) => w.id === k)?.name ?? "Other folders"), [rows, workspaces]);
  // An installed CLI that reports plan limits and has sent none yet: say why it is missing. From the
  // catalog, not the report, so the line is there from the first frame and moves nothing.
  const silent = (catalog ?? []).filter((a) => a.installed && (a.id === "claude" || a.id === "codex") && !engines.some((e) => e.engine === a.id)).map((a) => a.id);

  const first = !report && !error;
  const empty = !!report && rows.length === 0;
  const refresh = () => void (loading || load(days));
  const action = phone ? (
    <NavigationBarButton icon={<ArrowClockwiseIcon />} aria-label="Refresh" disabled={loading} onClick={refresh} />
  ) : (
    <GlassGroup bare size="sm">
      <GlassGroupButton icon={<ArrowClockwiseIcon />} aria-label="Refresh" title="Read the transcripts again" disabled={loading} onClick={refresh} />
    </GlassGroup>
  );

  return (
    <Page title="Usage" actions={action}>
      {/* The chart's annotation and the table stand on the page itself, not on glass. */}
      <GlassScope glass={false}>
        <div className="na-usage">
          <section className="na-usage__part" aria-label="Plan limits">
            <h2 className="na-usage__title">Left on your plan</h2>
            {engines.map((e) => (
              <Limits key={e.engine} of={e} now={now} />
            ))}
            {engines.length === 0 && (
              <p className="na-usage__note">No plan limit reported yet. Claude Code and Codex send it with their answers (subscription plans only): start an agent and send one message.</p>
            )}
            {engines.length > 0 &&
              silent.map((e) => (
                <p key={e} className="na-usage__note">
                  {engineName(e)} has not reported a plan limit yet. It comes with the next answer of an agent started here.
                </p>
              ))}
          </section>

          <section className="na-usage__part" aria-label="What was used" aria-busy={loading || undefined}>
            <div className="na-usage__head">
              <h2 className="na-usage__title">Used</h2>
              <SegmentedControl<Range> size="sm" aria-label="Range" options={RANGES} value={days} onValueChange={setDays} />
            </div>
            {error ? (
              <Banner tone="danger" title="Could not read usage" actions={<Button size="sm" onClick={refresh}>Try again</Button>}>
                {error}
              </Banner>
            ) : (
              <div className="na-usage__in" data-busy={(loading && !first && shownDays !== days) || undefined}>
                <div className="na-usage__sum">
                  <p className="na-usage__cost">{first ? " " : totals.unpriced && totals.cost === 0 ? "No price" : money(totals.cost)}</p>
                  <p className="na-usage__facts" role="status" data-reading={first || undefined}>
                    {first ? (
                      "Reading the agents’ transcripts…"
                    ) : empty ? (
                      "Nothing used in this range."
                    ) : (
                      <>
                        {["at API list prices", `${compact(tokenSum(totals.tokens))} tokens`, `${compact(totals.calls)} model calls`, busy.value > 0 ? `${busy.value} ${busy.unit} agent time` : null]
                          .filter(Boolean)
                          .join(" · ")}
                        {unpriced > 0 && <span className="na-usage__without">Without {unpriced === 1 ? "1 model that has" : `${unpriced} models that have`} no price.</span>}
                      </>
                    )}
                  </p>
                </div>
                {days !== "1" && (
                  <div className="na-usage__chart" data-one={series.length < 2 || undefined} data-still={still === shownDays || undefined}>
                    {!first && !empty && <SpendChart aria-label="API price equivalent per day" height={160} series={series} data={byDay.map((d) => ({ label: d.label, values: d.cost }))} />}
                  </div>
                )}
              </div>
            )}
          </section>

          {!error && !empty && (
            <div className="na-usage__lists na-usage__in" data-busy={(loading && !first) || undefined}>
              <Ranked title="By project" groups={first ? null : byProject} />
              <Ranked title="By model" groups={first ? null : byModel} agent={series.length > 1} />
            </div>
          )}

          {!error && rows.length > 0 && (
            <section className="na-usage__part">
              <Button variant="plain" size="sm" className="na-usage__more na-usage__fold" trailingIcon={<ChevronRightIcon />} aria-expanded={tokens} onClick={() => setTokens(!tokens)}>
                Token details
              </Button>
              {tokens && <TokenTable groups={byModel} />}
              <p className="na-usage__note">Estimates from the agents' transcripts on this computer. With a subscription you pay the plan, not these amounts.</p>
            </section>
          )}
        </div>
      </GlassScope>
    </Page>
  );
}

/** One agent CLI's limits: what is left and when it comes back; a report that no longer holds looks it. */
function Limits({ of, now }: { of: EngineLimits; now: number }) {
  const states = of.bars.map((b) => limitState(b.resetsAt, of.updatedAt, now));
  const stale = states.some((s) => s !== "live");
  return (
    <div className="na-usage__engine">
      <p className="na-usage__from">
        <strong>
          <AgentLogo engine={of.engine} size={16} tone="mono" />
          {of.name}
        </strong>
        <span>{stale ? `Last heard from ${ago(of.updatedAt, now)}. Send a message in one of its agents to update.` : `Updated ${ago(of.updatedAt, now)}`}</span>
      </p>
      <ul className="na-usage__limits">
        {of.bars.map((b, i) => {
          const state = states[i]!;
          const left = leftPercent(b.used);
          const back = typeof b.resetsAt === "number" ? (resetsIn(b.resetsAt, now, duration) ?? formatUsageReset(b.resetsAt, now)) : b.resetsAt;
          const word = state === "reset" ? "Full again" : left === 0 ? "Used up" : `${left}% left`;
          return (
            <li key={b.id} className="na-usage__limit" data-stale={state === "live" ? undefined : ""}>
              <span className="na-usage__window">{b.label}</span>
              <span className="na-usage__left" data-out={state === "live" && left === 0 ? "" : undefined}>
                {word}
              </span>
              <Progress
                size="md"
                className="na-usage__bar"
                aria-label={`${of.name}, ${String(b.label)}: ${word}`}
                /* The bar shows what the words say: what is left, like a battery. */
                value={state === "reset" ? 100 : left}
                color={state !== "live" ? "var(--fg-label-tertiary)" : left <= 10 ? "var(--fg-system-red)" : undefined}
              />
              <span className="na-usage__reset">
                {state === "reset" ? `Reset since the last report` : back === undefined ? "" : `Resets ${back}${state === "old" ? " (as last reported)" : ""}`}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** What cost the most: rows ranked, each with its share of the biggest. `null`: still reading (same height). */
function Ranked({ title, groups, agent }: { title: string; groups: Group[] | null; agent?: boolean }) {
  const [all, setAll] = useRemembered(`usage.all.${title}`, false);
  const top = Math.max(1e-9, ...(groups ?? []).map((g) => g.cost));
  const shown = groups ? (all ? groups : groups.slice(0, TOP)) : [];
  return (
    <section className="na-usage__part" aria-label={title}>
      <h3 className="na-usage__subtitle">{title}</h3>
      <ul className="na-usage__rank">
        {groups === null && Array.from({ length: 3 }, (_, i) => <li key={i} className="na-usage__row" aria-hidden />)}
        {shown.map((g) => (
          <li key={g.key} className="na-usage__row">
            <span className="na-usage__name" title={g.label}>
              {g.label}
              {agent && g.engine && <span className="na-usage__agent"><AgentLogo engine={g.engine} size={12} tone="mono" />{engineName(g.engine)}</span>}
            </span>
            <span className="na-usage__amount">{costText(g, money)}</span>
            {/* (A share of itself says nothing.) */}
            {shown.length > 1 && (
              <span className="na-usage__share" aria-hidden>
                <span style={{ width: `${Math.max(g.cost > 0 ? 1 : 0, (g.cost / top) * 100)}%` }} />
              </span>
            )}
          </li>
        ))}
      </ul>
      {groups && groups.length > TOP && (
        <Button variant="plain" size="sm" className="na-usage__more" onClick={() => setAll(!all)}>
          {all ? "Show fewer" : `Show all ${groups.length}`}
        </Button>
      )}
    </section>
  );
}

/** Token kinds per model, for who wants them. The name gives way, never a number. */
function TokenTable({ groups }: { groups: Group[] }) {
  const box = useRef<HTMLDivElement>(null);
  const wide = useElementWidth(box) >= 560;
  const kinds: TableColumn<Group>[] = wide
    ? [
        { key: "input", header: "Input", align: "end", render: (g) => compact(g.tokens.input) },
        { key: "output", header: "Output", align: "end", render: (g) => compact(g.tokens.output) },
        { key: "cache_read", header: "Cache read", align: "end", render: (g) => compact(g.tokens.cache_read) },
        { key: "cache_write", header: "Cache write", align: "end", render: (g) => compact(g.tokens.cache_write) },
      ]
    : [];
  return (
    <div ref={box} className="na-usage__table">
      <Table<Group>
        aria-label="Tokens by model"
        dense
        rowKey={(g) => g.key}
        data={groups}
        columns={[{ key: "label", header: "Model", width: "100%", render: (g) => <span className="na-usage__model" title={g.label}>{g.label}</span> }, ...kinds, { key: "tokens", header: wide ? "Total" : "Tokens", align: "end", render: (g) => compact(tokenSum(g.tokens)) }]}
      />
    </div>
  );
}
