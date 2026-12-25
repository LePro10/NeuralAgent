// Settings (D96), built from Fluid Goo's Settings parts. One list of sections
// (`settings/sections.tsx`), two frames:
//
//   phone    the Settings tab. `PhoneSettingsRoot` is the list (the computer on top, then the
//            groups); every section is a route of the phone shell (`#/settings/<section>`, a
//            detail as `#/settings/<section>/<key>`) drawn by `PhoneSettingsSection`. The shell
//            owns the stack and the bar: each screen here is one `<Page>`.
//   desktop  `SettingsDialog`: a large dialog over whatever is on screen, the sections on the
//            leading side, the chosen one beside it. It follows `useSettingsRoute().open`, so
//            `openSettings()` / `requestSettingsSection()` from anywhere open it.
//
// A section can show a detail above itself (a profile, an MCP server, a workspace) through
// `useSettingsNav`. Search finds sections and the rows inside them (`settings/searchIndex.ts`).
//
// Opening on the desktop: the dialog grows out of what opened it (the account row, ⌘,). A section
// costs tens of milliseconds to mount, which used to land in the first frames of that grow and made
// it start late and stutter. So the dialog opens with the section list only, and the section itself
// mounts once the grow has landed (`useLanded`) and fades in. Switching sections later, or
// a request while Settings is open, shows the section at once.
import { isArchived } from "../lib/archive";
import { Page, PageFrameContext, type PageProps } from "@neuralagent/ui";
import {
  Badge,
  Banner,
  Button,
  ClockArrowCirclepathIcon,
  Dialog,
  DisplayIcon,
  EmptyState,
  GaugeIcon,
  GROW,
  NavList,
  NavigationBar,
  PaneStack,
  SearchField,
  SettingRow,
  Settings,
  SettingsGroup,
  prefersReducedMotion,
  settleTime,
  type NavSection,
  type PaneStackEntry,
} from "fluid-goo";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { phoneRouter, usePhoneNav } from "../lib/phoneRoute";
import { closeSettings, resolveSection, takeSettingsAnchor, takeSettingsSection, useSettingsRoute, type SectionId } from "../lib/settingsRoute";
import { useDaemon, usePlatform } from "../lib/store";
import { openUpdateDialog, useUpdates } from "../lib/updates";
import { Tile } from "./settings/kit";
import { SettingsNavCtx, type SettingsNav } from "./settings/nav";
import { searchSettings, type IndexRow } from "./settings/searchIndex";
import { useSections, type Detail, type SectionDef, type SectionGroup } from "./settings/sections";

const flat = (groups: SectionGroup[]) => groups.flatMap((g) => g.items);

/** Brings the row named `anchor` (`data-setting`) into view once its section has drawn it. */
function reveal(root: HTMLElement | null, anchor: string) {
  let tries = 0;
  const look = () => {
    const el = root?.querySelector<HTMLElement>(`[data-setting="${CSS.escape(anchor)}"]`);
    if (el) {
      el.scrollIntoView({ block: "center" });
      // What loads above it a moment later (a banner, the permission list) pushes it away again.
      for (const ms of [350, 900]) window.setTimeout(() => el.isConnected && el.scrollIntoView({ block: "center" }), ms);
      // It lights up for a moment (settings.css), so the eye finds it.
      el.classList.add("is-found");
      window.setTimeout(() => el.classList.remove("is-found"), 1900);
    } else if (++tries < 12) window.setTimeout(look, 120);
  };
  look();
}

/** After `key` (a section) shows: the row a link or a search result asked for comes into view. */
function useReveal(root: RefObject<HTMLElement | null>, key: string) {
  useEffect(() => {
    const anchor = takeSettingsAnchor();
    if (anchor) reveal(root.current, anchor);
  }, [root, key]);
}

/* ───────────────────────────── phone ───────────────────────────── */

/** Settings as the phone shell mounts it: the list, or one section (or a detail inside it). */
export function SettingsPage({ section, detail }: { section?: string; detail?: string }) {
  return section ? <PhoneSettingsSection id={section} detail={detail} /> : <PhoneSettingsRoot />;
}

/** The phone's Settings tab: search, the computer on top, then every section, then History and Usage. */
export function PhoneSettingsRoot() {
  const groups = useSections();
  const [query, setQuery] = useState("");
  const retap = usePhoneNav((s) => (s.tab === "settings" ? s.retap : 0));
  const searching = query.trim() !== "";
  const all = flat(groups);
  const rows = searching ? searchSettings(query, all.map((s) => s.id)).rows : [];
  const open = (s: SectionDef) => phoneRouter().push({ k: "section", id: s.id });
  const jump = (r: IndexRow) => {
    useSettingsRoute.setState({ anchor: r.anchor });
    phoneRouter().push({ k: "section", id: r.section });
  };
  return (
    <Page title="Settings" scrollTopKey={retap}>
      <Settings className="na-set-root" search="Search settings" query={query} onQueryChange={setQuery}>
        {!searching && <ComputerGroup />}
        {groups.map((g) => {
          // The computer on top already leads to its account and devices.
          const items = searching ? g.items : g.items.filter((s) => s.id !== "remote");
          return (
            <SettingsGroup key={g.id} title={g.title}>
              {items.map((s) => (
                <SettingRow key={s.id} icon={s.icon} iconColor={s.color} label={s.title} detail={s.summary} keywords={s.keywords} onClick={() => open(s)} />
              ))}
            </SettingsGroup>
          );
        })}
        <SettingsGroup title="Activity">
          {!isArchived("history") && <SettingRow icon={<ClockArrowCirclepathIcon />} iconColor="gray" label="History" keywords={["past", "conversations", "transcripts", "resume"]} onClick={() => phoneRouter().push({ k: "history" })} />}
          <SettingRow icon={<GaugeIcon />} iconColor="gray" label="Usage" keywords={["tokens", "cost", "limits"]} onClick={() => phoneRouter().push({ k: "usage" })} />
        </SettingsGroup>
        {rows.length > 0 && (
          <SettingsGroup title="Inside the sections">
            {rows.map((r) => (
              // The index already matched this row: the query itself keeps the list's own filter from folding it.
              <SettingRow key={`${r.section}/${r.anchor}`} label={r.label} detail={all.find((s) => s.id === r.section)?.title} keywords={[query]} onClick={() => jump(r)} />
            ))}
          </SettingsGroup>
        )}
      </Settings>
    </Page>
  );
}

/** The computer the agents run on: its name and whether it is reachable; an update that is ready. */
function ComputerGroup() {
  const platform = usePlatform();
  const host = useDaemon((c) => c.host?.name);
  const status = useDaemon((c) => c.status);
  const u = useUpdates();
  const remote = platform.kind !== "desktop";
  const state = status === "open" ? "Connected" : status === "connecting" ? "Connecting…" : "Not reachable";
  return (
    <>
      {u.offer && (
        <Banner
          tone="info"
          title={u.kind === "web" ? "A newer version is ready" : `Version ${u.offer.version} is ready`}
          actions={
            <Button size="sm" variant="tinted" onClick={() => openUpdateDialog("offer")}>
              What’s new
            </Button>
          }
        />
      )}
      <SettingsGroup>
        <SettingRow
          icon={<DisplayIcon />}
          iconColor={status === "open" ? "blue" : "gray"}
          label={remote ? (host ?? "Your computer") : "This computer"}
          description={remote ? `${state} · Account, devices, switch computer` : `${state} · Remote access and devices`}
          onClick={() => phoneRouter().push({ k: "section", id: "remote" })}
        />
      </SettingsGroup>
    </>
  );
}

/** Detail pages a section pushed (`useSettingsNav().push`), by "<section>/<key>"; kept for this run. */
const details = new Map<string, Detail>();

/** One section (or a detail a section pushed) as its own page. Old section ids land where their content moved. */
export function PhoneSettingsSection({ id: asked, detail }: { id: string; detail?: string }) {
  const groups = useSections();
  const to = resolveSection(asked);
  const id = to?.section ?? asked;
  const s = flat(groups).find((x) => x.id === id);
  const root = useRef<HTMLDivElement>(null);
  // A moved section's old link also names the row its content sits at now.
  useEffect(() => {
    if (to?.anchor && !detail) reveal(root.current, to.anchor);
  }, [asked]);
  useReveal(root, `${id}/${detail ?? ""}`);
  const back = () => void phoneRouter().back();
  const nav: SettingsNav = {
    push: (key, title, node) => {
      details.set(`${id}/${key}`, { title, node });
      phoneRouter().push({ k: "section", id, detail: key });
    },
    back,
  };
  if (!s) {
    return (
      <Page title="Settings">
        <EmptyState size="sm" illustration="search" title="Nothing here" description="This setting is not available on this device." />
      </Page>
    );
  }
  // A section that is a whole page of its own (a remote's account) brings its own Page.
  if (s.own && !detail) return <SettingsNavCtx.Provider value={nav}>{s.render()}</SettingsNavCtx.Provider>;
  // A detail from an earlier run (reload) is rebuilt from its key where the section can; else the section stands in.
  const d = detail ? (details.get(`${id}/${detail}`) ?? s.detail?.(detail, back)) : undefined;
  const shown = d ?? { title: s.title, node: s.render() };
  return (
    <SettingsNavCtx.Provider value={nav}>
      <Page title={shown.title}>
        <Settings ref={root} className="na-set-page">
          {shown.node}
        </Settings>
      </Page>
    </SettingsNavCtx.Provider>
  );
}

/* ──────────────────────────── desktop ──────────────────────────── */

/** The section the dialog showed last, for as long as the app runs. */
let lastSection: SectionId = "appearance";
/** The section on screen, while the dialog is open. */
export const openSection = (): SectionId | undefined => (useSettingsRoute.getState().open ? lastSection : undefined);

/**
 * Settings pours out of the account row at the sidebar's foot and back into it, however it was asked
 * for (a click there, ⌘, the palette). Without the sidebar the dialog finds its own trigger.
 */
const ACCOUNT_ROW = {
  get current() {
    return document.querySelector<HTMLElement>('[aria-label$=", settings"]');
  },
};

/** Settings over the page: opened by ⌘, the sidebar's foot, the palette or `requestSettingsSection`. */
export function SettingsDialog() {
  const open = useSettingsRoute((r) => r.open);
  return (
    <Dialog originRef={ACCOUNT_ROW} open={open} onOpenChange={(o) => !o && closeSettings()} title="Settings" size="lg" closeLabel="Close Settings" className="na-settings">
      <DialogBody />
    </Dialog>
  );
}

/** A page that brings its own `<Page>` (a browser's account page) inside the dialog: only its content. */
function OwnPageFrame({ header, children }: PageProps) {
  return (
    <>
      {header}
      {children}
    </>
  );
}

/**
 * False while the dialog's grow is still on its way (the library's `grow` spring, until it is within
 * 0.1 % of its size: about a pixel, so even its tail keeps its pace), then true. Starts true under
 * reduced motion (no grow to protect).
 */
function useLanded() {
  const [landed, setLanded] = useState(prefersReducedMotion);
  useEffect(() => {
    if (landed) return;
    const t = window.setTimeout(() => setLanded(true), settleTime(GROW, 0.001) * 1000);
    return () => window.clearTimeout(t);
  }, []);
  return landed;
}

function DialogBody() {
  const landed = useLanded();
  const groups = useSections();
  const all = flat(groups);
  const [query, setQuery] = useState("");
  // A section asked for before Settings opened shows right away, without a flash of the last one.
  const [id, setId] = useState<SectionId>(() => (resolveSection(takeSettingsSection())?.section ?? lastSection));
  const [detail, setDetail] = useState<(Detail & { key: string }) | null>(null);
  const main = useRef<HTMLDivElement>(null);
  const section = all.find((s) => s.id === id) ?? all[0]!;
  lastSection = section.id;

  const show = (next: SectionId) => {
    setId(next);
    setDetail(null);
  };
  // A request that arrives while Settings is open.
  const want = useSettingsRoute((r) => r.section);
  useEffect(() => {
    if (!want) return;
    const to = resolveSection(takeSettingsSection());
    if (to) show(to.section);
  }, [want]);
  useReveal(main, section.id);

  const nav: SettingsNav = useMemo(() => ({ push: (key, title, node) => setDetail({ key, title, node }), back: () => setDetail(null) }), []);

  const searching = query.trim() !== "";
  const found = useMemo(() => (searching ? searchSettings(query, all.map((s) => s.id)) : null), [query, searching, all.map((s) => s.id).join()]);
  const item = (s: SectionDef) => ({
    value: s.id,
    label: s.title,
    icon: <Tile color={s.color}>{s.icon}</Tile>,
    badge: s.attention ? <Badge tone="warning" variant="solid" dot aria-label="Needs you" /> : undefined,
  });
  const sections: NavSection[] = found
    ? [
        { id: "sections", items: all.filter((s) => found.sections.some((f) => f.id === s.id)).map(item) },
        {
          id: "rows",
          label: "Inside the sections",
          items: found.rows.map((r) => ({ value: `row:${r.section}/${r.anchor}`, label: r.label, badge: all.find((s) => s.id === r.section)?.title })),
        },
      ].filter((s) => s.items.length > 0)
    : groups.map((g) => ({ id: g.id, label: g.title, items: g.items.map(item) }));

  const pick = (value: string) => {
    if (!value.startsWith("row:")) return show(value as SectionId);
    const [sec, anchor] = value.slice(4).split("/") as [SectionId, string];
    setQuery("");
    if (sec === section.id && !detail) return reveal(main.current, anchor);
    useSettingsRoute.setState({ anchor });
    show(sec);
  };

  const panes: PaneStackEntry[] = detail
    ? [
        {
          key: `${section.id}/${detail.key}`,
          title: detail.title,
          element: (
            <>
              <NavigationBar title={detail.title} titleDisplay="inline" />
              <Settings className="na-settings__content">{detail.node}</Settings>
            </>
          ),
        },
      ]
    : [];

  return (
    <SettingsNavCtx.Provider value={nav}>
      <div
        className="na-settings__layout"
        onKeyDown={(e) => {
          // Escape leaves a detail first; the dialog closes on the next one.
          if (e.key !== "Escape" || e.defaultPrevented || !detail) return;
          e.stopPropagation();
          setDetail(null);
        }}
      >
        <nav className="na-settings__side" aria-label="Settings sections">
          <SearchField aria-label="Search settings" placeholder="Search" size="sm" value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery("")} />
          <div className="na-settings__nav">
            {sections.length > 0 ? (
              <NavList aria-label="Sections" sections={sections} value={found ? "" : section.id} onValueChange={pick} highlight={query.trim() || undefined} />
            ) : (
              <EmptyState size="sm" illustration="search" title="No settings found" description="Try another word." />
            )}
          </div>
        </nav>
        <div ref={main} className="na-settings__main">
          {landed && (
            <PaneStack className="na-settings__stack" swipeBack={false} panes={panes} onPanesChange={(next) => next.length === 0 && setDetail(null)}>
              <NavigationBar title={section.title} titleDisplay="inline" />
              <PageFrameContext.Provider value={OwnPageFrame}>
                <Settings key={section.id} className="na-settings__content">
                  {section.render()}
                </Settings>
              </PageFrameContext.Provider>
            </PaneStack>
          )}
        </div>
      </div>
    </SettingsNavCtx.Provider>
  );
}
