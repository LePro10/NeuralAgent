import { Stat } from "fluid-goo";
import type { Stats } from "./api";
import { CountList, DayKeyChart } from "./charts";
import { countryLabel } from "./countries";
import type { Period } from "./Dashboard";
import type { Polled } from "./hooks";
import { ErrorBanner, StatSkeletons, prefixed } from "./ui";

export function Downloads({ stats, days }: { stats: Polled<Stats>; days: Period }) {
  const s = stats.data;
  if (!s) {
    if (stats.error) return <ErrorBanner title="Could not load stats" message={stats.error} onRetry={() => void stats.reload()} />;
    return <StatSkeletons n={4} />;
  }
  const t = s.totals ?? {};
  const sum = (p: string) => prefixed(t, p).reduce((a, r) => a + r.n, 0);
  return (
    <div className="na-admin__stack">
      <div className="na-admin__stats">
        <Stat compact value={sum("dl:")} label={`Downloads (${days} d)`} />
        <Stat compact value={sum("dlclick:")} label="Download clicks" />
        <Stat compact value={sum("page:")} label="Page views" />
        <Stat compact value={sum("update_check:")} label="Update checks" />
      </div>

      <h2 className="na-admin__h2">Downloads</h2>
      <DayKeyChart title="Downloads per day" days={s.days} keys="dl:*" />
      <div className="na-admin__grid">
        <CountList title="Per platform" rows={prefixed(t, "dl:")} />
        <CountList title="Per version" rows={prefixed(t, "dl_v:")} />
        <CountList title="Per country" rows={prefixed(t, "dl_cc:")} format={countryLabel} />
        <CountList title="Download clicks on the website" rows={prefixed(t, "dlclick:")} />
        <CountList title="Update checks per platform" rows={prefixed(t, "update_check:")} />
        <CountList title="Update downloads" rows={prefixed(t, "update_dl:")} />
      </div>

      <h2 className="na-admin__h2">Website</h2>
      <DayKeyChart title="Page views per day" days={s.days} keys="page:*" />
      <div className="na-admin__grid">
        <CountList title="Views per page" rows={prefixed(t, "page:")} />
        <CountList title="Visits per country" rows={prefixed(t, "visit_cc:")} format={countryLabel} />
        <CountList title="Top referrers" rows={prefixed(t, "ref:")} />
      </div>
      {!s.geoip && <p className="na-admin__note">Countries need the GeoIP table, see deploy/relay/geoip.sh.</p>}
      <p className="na-admin__note">Cookieless counts; Do Not Track / GPC visitors are not counted.</p>
    </div>
  );
}
