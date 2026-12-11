import { CheckmarkCircleFillIcon, EmptyState, SettingRow, SettingsGroup, Stat, Tag, TrayIcon, ExclamationmarkTriangleFillIcon } from "fluid-goo";
import type { Report, Stats, User } from "./api";
import { DayChart, DayKeyChart } from "./charts";
import type { Go, Period } from "./Dashboard";
import { ago } from "./format";
import type { Polled } from "./hooks";
import { ErrorBanner, StatSkeletons } from "./ui";

const sumPrefix = (t: Record<string, number>, p: string) =>
  Object.entries(t).reduce((a, [k, n]) => (k.startsWith(p) ? a + n : a), 0);

export function Overview({ stats, days, users, reports, go }: { stats: Polled<Stats>; days: Period; users: User[]; reports: Report[]; go: Go }) {
  const s = stats.data;
  const pending = users.filter((u) => u.status === "pending");
  const open = reports.filter((r) => r.status === "open");
  const attention = (
    <SettingsGroup title="Needs attention">
      {pending.length + open.length === 0 ? (
        <EmptyState size="sm" icon={<CheckmarkCircleFillIcon />} title="All clear" description="No pending requests and no open reports." />
      ) : (
        <>
          {pending.map((u) => (
            <SettingRow
              key={u.id}
              icon={<TrayIcon />}
              iconColor="orange"
              label={u.name || u.email}
              description={`Access request · ${u.email} · ${ago(u.created_at)}`}
              control={<Tag size="sm" tone="warning">pending</Tag>}
              onClick={() => go("requests")}
            />
          ))}
          {open.map((r) => (
            <SettingRow
              key={r.id}
              icon={<ExclamationmarkTriangleFillIcon />}
              iconColor="red"
              label={r.summary || r.id}
              description={`${r.id} · ${r.app ?? "app"} ${r.version ?? ""} · ${ago(r.created_at)}`}
              control={<Tag size="sm" tone="danger">open</Tag>}
              onClick={() => go("reports", r.id)}
            />
          ))}
        </>
      )}
    </SettingsGroup>
  );

  if (!s) {
    if (stats.error) return <ErrorBanner title="Could not load stats" message={stats.error} onRetry={() => void stats.reload()} />;
    return (
      <div className="na-admin__stack">
        <StatSkeletons n={8} />
        {attention}
      </div>
    );
  }
  const t = s.totals ?? {};
  const ins = s.installs;
  return (
    <div className="na-admin__stack">
      <div className="na-admin__stats">
        <Stat compact value={ins?.active.d7 ?? 0} label="Active installs (7 d)" />
        <Stat compact value={ins?.active.d30 ?? 0} label="Active installs (30 d)" />
        <Stat compact value={s.users} label="Approved users" />
        <Stat compact value={s.pending} label="Pending requests" />
        <Stat compact value={s.open_reports} label="Open reports" />
        <Stat compact value={s.online} label="Online connections" />
        <Stat compact value={sumPrefix(t, "dl:")} label={`Downloads (${days} d)`} />
        <Stat compact value={sumPrefix(t, "page:")} label={`Page views (${days} d)`} />
      </div>
      {attention}
      <div className="na-admin__charts">
        <DayChart title="Active installs" days={(ins?.daily ?? []).map((d) => d.day)} values={(ins?.daily ?? []).map((d) => d.n)} line level />
        <DayKeyChart title="Downloads" days={s.days} keys="dl:*" />
        <DayKeyChart title="Sign-ins" days={s.days} keys="signins" />
      </div>
    </div>
  );
}
