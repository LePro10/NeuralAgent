import {
  AppShell,
  Avatar,
  Banner,
  Button,
  ChartBarIcon,
  ClockArrowCirclepathIcon,
  DownloadIcon,
  ExclamationmarkTriangleFillIcon,
  HouseIcon,
  KeyIcon,
  NavList,
  Page,
  PersonIcon,
  SegmentedControl,
  SignOutIcon,
  TrayIcon,
  type NavSection,
} from "fluid-goo";
import { LogoMark } from "@neuralagent/ui/components/effects/Logo.tsx";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Activity } from "./Activity";
import { ApiKeys } from "./ApiKeys";
import { api, type Session } from "./api";
import { Downloads } from "./Downloads";
import { usePolled } from "./hooks";
import { Overview } from "./Overview";
import { Reports } from "./Reports";
import { Requests } from "./Requests";
import { Usage } from "./Usage";
import { Users } from "./Users";

export type Tab = "overview" | "requests" | "users" | "reports" | "usage" | "downloads" | "activity" | "keys";
const TABS: Tab[] = ["overview", "requests", "users", "reports", "usage", "downloads", "activity", "keys"];
export type Period = 7 | 30 | 90;
export type Go = (tab: Tab, sub?: string) => void;

const TITLES: Record<Tab, string> = {
  overview: "Overview",
  requests: "Requests",
  users: "Users",
  reports: "Reports",
  usage: "Usage",
  downloads: "Downloads & website",
  activity: "Activity",
  keys: "API keys",
};

/** `#reports/R-ABC123` -> tab + sub path. */
function parseHash(): { tab: Tab; sub: string } {
  const [t = "", ...rest] = decodeURIComponent(location.hash.replace(/^#\/?/, "")).split("/");
  return { tab: (TABS as string[]).includes(t) ? (t as Tab) : "overview", sub: rest.join("/") };
}

const STATS_TABS: Tab[] = ["overview", "usage", "downloads"];

export function Dashboard({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const [route, setRoute] = useState(parseHash);
  const [days, setDays] = useState<Period>(30);
  const users = usePolled(() => api.users(), 10_000);
  const stats = usePolled(() => api.stats(days), 30_000);
  const reports = usePolled(() => api.reports(), 20_000);
  const me = session.user;

  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  useEffect(() => void stats.reload(), [days]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = useCallback<Go>((tab, sub = "") => {
    location.hash = sub ? `${tab}/${encodeURIComponent(sub)}` : tab;
  }, []);

  const pending = users.data?.filter((u) => u.status === "pending").length ?? 0;
  const open = reports.data?.filter((r) => r.status === "open").length ?? stats.data?.open_reports ?? 0;
  const { tab, sub } = route;

  const sections = useMemo<NavSection[]>(
    () => [
      {
        id: "main",
        items: [
          { value: "overview", label: TITLES.overview, icon: <HouseIcon /> },
          { value: "requests", label: TITLES.requests, icon: <TrayIcon />, badge: pending > 0 ? pending : undefined },
          { value: "users", label: TITLES.users, icon: <PersonIcon /> },
          { value: "reports", label: TITLES.reports, icon: <ExclamationmarkTriangleFillIcon />, badge: open > 0 ? open : undefined },
        ],
      },
      {
        id: "stats",
        label: "Numbers",
        items: [
          { value: "usage", label: TITLES.usage, icon: <ChartBarIcon /> },
          { value: "downloads", label: TITLES.downloads, icon: <DownloadIcon /> },
        ],
      },
      {
        id: "system",
        label: "System",
        items: [
          { value: "activity", label: TITLES.activity, icon: <ClockArrowCirclepathIcon /> },
          { value: "keys", label: TITLES.keys, icon: <KeyIcon /> },
        ],
      },
    ],
    [pending, open],
  );

  const period: ReactNode = STATS_TABS.includes(tab) && (
    <SegmentedControl
      size="sm"
      aria-label="Period"
      value={String(days) as "7" | "30" | "90"}
      onValueChange={(v) => setDays(Number(v) as Period)}
      options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]}
    />
  );

  return (
    <AppShell
      className="na-admin"
      title={TITLES[tab]}
      sidebarStyle="docked"
      sidebarHeader={
        <a href="/" className="na-admin__brand" aria-label="NeuralAgent">
          <LogoMark size={22} />
          <span>NeuralAgent</span>
        </a>
      }
      sidebar={<NavList sections={sections} value={tab} onValueChange={(t) => go(t as Tab)} aria-label="Admin sections" />}
      sidebarFooter={
        <div className="na-admin__account">
          <Avatar name={me.name || me.email} src={me.avatar ?? undefined} size="sm" />
          <span className="na-admin__account-name">{me.name || me.email}</span>
          <Button size="sm" variant="plain" aria-label="Sign out" leadingIcon={<SignOutIcon />} onClick={onSignOut} />
        </div>
      }
    >
      <Page className="na-admin__page">
        {period && <div className="na-admin__period">{period}</div>}
        {STATS_TABS.includes(tab) && stats.error && stats.data && (
          <Banner tone="warning" variant="plain" title="Refresh failed">Showing the last numbers. {stats.error}</Banner>
        )}
        {tab === "overview" && <Overview stats={stats} days={days} users={users.data ?? []} reports={reports.data ?? []} go={go} />}
        {tab === "requests" && <Requests users={users} />}
        {tab === "users" && <Users users={users} reports={reports.data ?? []} me={me.id} sub={sub} go={go} />}
        {tab === "reports" && <Reports list={reports} sub={sub} go={go} />}
        {tab === "usage" && <Usage stats={stats} days={days} />}
        {tab === "downloads" && <Downloads stats={stats} days={days} />}
        {tab === "activity" && <Activity />}
        {tab === "keys" && <ApiKeys />}
      </Page>
    </AppShell>
  );
}
