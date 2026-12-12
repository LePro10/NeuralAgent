// Counter views on Fluid Goo's Charts and Settings rows.
import { BarChart, Card, LineChart, Progress, SettingRow, SettingsGroup } from "fluid-goo";
import type { ReactNode } from "react";
import type { Count, DayStats } from "./api";

const label = (day: string) => day.slice(5);
/** Short x labels for the line chart ("12/2"): the library places a few of them and long ones touch at the right edge on a phone. */
const shortLabel = (day: string) => `${+day.slice(5, 7)}/${+day.slice(8, 10)}`;

/** A daily series: bars up to a month, a line beyond (90 labels do not fit under bars). */
export function DayChart({ title, days, values, line, level }: { title: string; days: string[]; values: number[]; line?: boolean; level?: boolean }) {
  const data = days.map((d, i) => ({ label: line ? shortLabel(d) : label(d), value: values[i] ?? 0 }));
  const total = values.reduce((a, b) => a + b, 0);
  const many = data.length > 14;
  return (
    <Card title={title} description={level ? `today ${values.at(-1) ?? 0}, peak ${Math.max(0, ...values)}` : `${total} in ${days.length} ${days.length === 1 ? "day" : "days"}`} className="na-admin__chart">
      {line ? (
        <LineChart data={data} height={160} aria-label={`${title} per day`} emptyLabel="No data yet" />
      ) : (
        <BarChart data={data} height={160} showLabels={!many} aria-label={`${title} per day`} emptyLabel="No data yet" />
      )}
    </Card>
  );
}

/** Daily series for one counter key (or the sum of several) from the `days` rows. A key ending in `*` matches by prefix. */
export function DayKeyChart({ title, days, keys }: { title: string; days: DayStats[]; keys: string | string[] }) {
  const ks = Array.isArray(keys) ? keys : [keys];
  const hit = (k: string) => ks.some((p) => (p.endsWith("*") ? k.startsWith(p.slice(0, -1)) : k === p));
  const values = days.map((d) => Object.entries(d).reduce((a, [k, v]) => (typeof v === "number" && hit(k) ? a + v : a), 0));
  return <DayChart title={title} days={days.map((d) => d.day)} values={values} />;
}

/** A ranked list with count, share and a bar. */
export function CountList({ title, rows, format, limit = 8 }: { title: string; rows: Count[]; format?: (key: string) => ReactNode; limit?: number }) {
  const shown = rows.slice(0, limit);
  const total = rows.reduce((a, r) => a + r.n, 0);
  const max = Math.max(1, ...shown.map((r) => r.n));
  return (
    <SettingsGroup title={title} footer={rows.length > limit ? `+ ${rows.length - limit} more` : undefined}>
      {shown.length === 0 && <SettingRow label={<span className="na-admin__dim">No data yet</span>} />}
      {shown.map((r) => (
        <SettingRow
          key={r.key}
          label={format ? format(r.key) : r.key || "—"}
          control={<span className="na-admin__num">{r.n} · {total ? Math.round((r.n / total) * 100) : 0}%</span>}
          description={<Progress value={r.n} max={max} size="sm" aria-label={`${r.key || "—"}: ${r.n}`} />}
        />
      ))}
    </SettingsGroup>
  );
}
