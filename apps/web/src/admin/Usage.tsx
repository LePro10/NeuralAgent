import { Banner, SettingRow, SettingsGroup, Stat } from "fluid-goo";
import type { Stats } from "./api";
import { CountList, DayChart } from "./charts";
import { countryLabel } from "./countries";
import type { Period } from "./Dashboard";
import type { Polled } from "./hooks";
import { ErrorBanner, StatSkeletons, prefixed } from "./ui";

const LABELS: Record<string, string> = {
  agents_started: "Agents started",
  neural_turns: "Neural turns",
  calls: "Calls",
  call_minutes: "Call minutes",
  teams_started: "Teams started",
  remote_sessions: "Remote sessions",
};

export function Usage({ stats, days }: { stats: Polled<Stats>; days: Period }) {
  const s = stats.data;
  if (!s) {
    if (stats.error) return <ErrorBanner title="Could not load stats" message={stats.error} onRetry={() => void stats.reload()} />;
    return <StatSkeletons n={5} />;
  }
  const i = s.installs;
  const t = s.totals ?? {};
  if (!i) return <Banner tone="warning" title="No install data">The relay did not return install statistics.</Banner>;
  const features = prefixed(t, "use:").filter((r) => !r.key.startsWith("agent."));
  const clis = prefixed(t, "use:agent.");
  const versions = prefixed(t, "update_from:");
  return (
    <div className="na-admin__stack">
      <div className="na-admin__stats">
        <Stat compact value={i.total} label="Known installs" />
        <Stat compact value={i.active.d1} label="Active (1 d)" />
        <Stat compact value={i.active.d7} label="Active (7 d)" />
        <Stat compact value={i.active.d30} label="Active (30 d)" />
        <Stat compact value={i.new} label={`New (${days} d)`} />
      </div>
      <DayChart title="Daily active installs" days={i.daily.map((d) => d.day)} values={i.daily.map((d) => d.n)} line level />

      <h2 className="na-admin__h2">Active installs, last 30 days</h2>
      <div className="na-admin__grid">
        <CountList title="App" rows={i.by_app} />
        <CountList title="Operating system" rows={i.by_os} />
        <CountList title="OS version" rows={i.by_os_version} />
        <CountList title="App version" rows={i.by_version} />
        <CountList title="Country" rows={i.by_country} format={countryLabel} />
        <CountList title="Architecture" rows={i.by_arch} />
        <CountList title="Language" rows={i.by_language} />
      </div>
      {!s.geoip && <p className="na-admin__note">Countries need the GeoIP table, see deploy/relay/geoip.sh.</p>}

      <h2 className="na-admin__h2">Feature use, last {days} days</h2>
      <div className="na-admin__grid">
        <SettingsGroup title="Features">
          {features.length === 0 && <SettingRow label={<span className="na-admin__dim">No data yet</span>} />}
          {features.map((r) => (
            <SettingRow key={r.key} label={LABELS[r.key] ?? r.key} control={<span className="na-admin__num">{r.n}</span>} />
          ))}
        </SettingsGroup>
        <CountList title="Agent starts per CLI" rows={clis} />
        <CountList title="Installed versions (from update checks)" rows={versions} />
      </div>
      <p className="na-admin__note">Anonymous: installs are a random id, no IP, no account. Users can turn this off in Settings → Privacy.</p>
    </div>
  );
}
