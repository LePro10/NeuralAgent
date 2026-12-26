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
// On the desktop a section is one sheet: its head (title, back) belongs to it, so a detail slides in and out
// whole, with its own title, and nothing is ever drawn twice or late. Another section is a cut. What a section
// shows is asked for as soon as Settings opens (`settings/warm.ts`).
import { isArchived } from "../lib/archive";
import { Page, PageFrameContext, type PageProps } from "@neuralagent/ui";
import {
  Banner,
  Button,
  ClockArrowCirclepathIcon,
  DisplayIcon,
  EmptyState,
  ChevronLeftIcon,
  GaugeIcon,
  NavList,
  PaneStack,
  SearchField,
  SettingRow,
  Settings,
  SettingsGroup,
  type NavSection,
  getOpenOverlays,
  useOverlayRegistration,
} from "fluid-goo";
import { Dialog } from "./Dialog";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { canCall } from "../lib/callState";
import { recall } from "../lib/kept";
import { phoneRouter, usePhoneNav } from "../lib/phoneRoute";
import type { VoiceStatus } from "../lib/voice";
import { closeSettings, resolveSection, takeSettingsAnchor, takeSettingsSection, useSettingsRoute, type SectionId } from "../lib/settingsRoute";
import { useClient, useDaemon, usePlatform } from "../lib/store";
import { openUpdateDialog, useUpdates } from "../lib/updates";
import { Tile } from "./settings/kit";
import { SettingsNavCtx, type SettingsNav } from "./settings/nav";
import { searchSettings, type IndexRow } from "./settings/searchIndex";
import { useSections, type Detail, type SectionDef, type SectionGroup } from "./settings/sections";
import { KEPT, warmSettings } from "./settings/warm";

const flat = (groups: SectionGroup[]) => groups.flatMap((g) => g.items);

/** Brings the row named `anchor` (`data-setting`) into view once its section has drawn it. */
function reveal(root: HTMLElement | null, anchor: string) {
  let tries = 0;
  const look = () => {
    const el = root?.querySelector<HTMLElement>(`[data-setting="${CSS.escape(anchor)}"]`);
    if (el) {
      el.scrollIntoView({ block: "center" });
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
  const rows = searching ? searchSettings(query, all.map((s) => s.id), ["appearance/wallpaper"]).rows : [];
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
          description={remote ? `${state} · Account and devices` : `${state} · Remote access and devices`}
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
  const known = detail ? s.detail?.(detail, back) : undefined;
  const d = detail ? (details.get(`${id}/${detail}`) ?? known) : undefined;
  const shown = d ? { title: known?.title ?? d.title, node: d.node } : { title: s.title, node: s.render() };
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

/** Settings over the page: opened by ⌘, the sidebar's foot, the palette or `requestSettingsSection`. */
export function SettingsDialog() {
  const open = useSettingsRoute((r) => r.open);
  const client = useClient();
  const platform = usePlatform();
  const connected = useDaemon((c) => c.status === "open");
  // Before anybody can choose a section: what it asks the computer is there when it is shown.
  useEffect(() => {
    if (open && connected) warmSettings(client, platform);
  }, [client, platform, connected, open]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && closeSettings()} title="Settings" size="lg" closeLabel="Close Settings" className="na-settings">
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

/** One screen of the dialog: its head (back, title) over what scrolls. The head moves with it. */
function Sheet({ title, onBack, children }: { title: string; onBack?: () => void; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  // A banner or a hint that comes with the page is simply there; one that comes later unfolds.
  // fluid-goo gap: both always unfold when they mount, and push the page down.
  useLayoutEffect(() => root.current?.querySelectorAll<HTMLElement>(".fg-banner, .fg-field__hint").forEach((b) => (b.style.animation = "none")), []);
  return (
    <div ref={root} className="na-settings__sheet">
      <div className="na-settings__scroll">
        <Settings className="na-settings__content">{children}</Settings>
      </div>
      <header className="na-settings__bar">
        {onBack && (
          <button type="button" className="na-settings__back" aria-label="Back" onClick={onBack}>
            <ChevronLeftIcon />
          </button>
        )}
        <h2 className="na-settings__title">{title}</h2>
      </header>
    </div>
  );
}

const FIELD = "input, textarea, [contenteditable]";

function DialogBody() {
  const groups = useSections();
  const all = flat(groups);
  const [query, setQuery] = useState("");
  // A section asked for before Settings opened shows right away, without a flash of the last one.
  const [id, setId] = useState<SectionId>(() => (resolveSection(takeSettingsSection())?.section ?? lastSection));
  const [detail, setDetail] = useState<(Detail & { key: string }) | null>(null);
  const main = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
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

  // The control pressed last: a detail opened by it gives the keyboard back to it. (macOS does not focus a pressed button.)
  const pressed = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const back = () => setDetail(null);
  const nav: SettingsNav = useMemo(
    () => ({
      push: (key, title, node) => {
        opener.current = pressed.current;
        setDetail({ key, title, node });
      },
      back,
    }),
    [],
  );
  useDetailKeys(!!detail, back);
  const shown = useRef(detail);
  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = detail;
    if (!!was === !!detail) return;
    const field = document.activeElement;
    const to = detail ? (field?.matches(FIELD) && main.current?.contains(field) ? field : null) : opener.current;
    // fluid-goo gap: PaneStack gives the keyboard to the new pane one frame later, over a field that has it already.
    const f = requestAnimationFrame(() => to instanceof HTMLElement && to.isConnected && to.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(f);
  }, [detail]);

  const searching = query.trim() !== "";
  const client = useClient();
  const wake = canCall(client.state) || !!recall<VoiceStatus>(client, KEPT.voice)?.config.wake_word;
  const found = useMemo(() => (searching ? searchSettings(query, all.map((s) => s.id), wake ? [] : ["voice/wake"]) : null), [query, searching, wake, all.map((s) => s.id).join()]);
  const item = (s: SectionDef) => ({
    value: s.id,
    label: s.title,
    icon: <Tile color={s.color}>{s.icon}</Tile>,
    badge: s.attention && <span className="na-settings__dot" data-tone={s.attention} role="img" aria-label={s.attention === "needs" ? "Needs you" : "Update available"} />,
  });
  const sections: NavSection[] = found
    ? [
        { id: "sections", items: all.filter((s) => found.sections.some((f) => f.id === s.id)).map(item) },
        ...all.map((s) => ({ id: s.id, label: s.title, items: found.rows.filter((r) => r.section === s.id).map((r) => ({ value: `row:${r.section}/${r.anchor}`, label: r.label })) })),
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

  /** The arrows walk through the list, from the search field too; Return in the field takes the first hit. */
  const walk = (e: KeyboardEvent) => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>(".fg-nav__item") ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Enter" && at < 0 && found && !e.nativeEvent.isComposing) {
      const first = sections[0]?.items[0];
      if (first) pick(first.value);
    } else if (e.key === "ArrowDown") rows[at + 1]?.focus();
    else if (e.key === "ArrowUp" && at >= 0) (rows[at - 1] ?? e.currentTarget.querySelector("input"))?.focus();
    else return;
    e.preventDefault();
  };

  return (
    <SettingsNavCtx.Provider value={nav}>
      <div className="na-settings__layout" onClickCapture={(e) => (pressed.current = (e.target as Element).closest<HTMLElement>("button, a"))}>
        <nav className="na-settings__side" aria-label="Settings sections" onKeyDown={walk}>
          <SearchField aria-label="Search settings" placeholder="Search" size="sm" value={query} onChange={(e) => setQuery(e.target.value)} onClear={() => setQuery("")} />
          <div ref={list} className="na-settings__nav">
            {sections.length > 0 ? (
              // `filter`: the library marks the words only in a list it filters itself; these are already the hits.
              <NavList aria-label="Sections" sections={sections} value={found ? "" : section.id} onValueChange={pick} filter={found ? () => true : undefined} highlight={query.trim() || undefined} />
            ) : (
              <EmptyState size="sm" illustration="search" title="No settings found" description="Try another word." />
            )}
          </div>
        </nav>
        <div ref={main} className="na-settings__main">
          <PaneStack
            key={section.id}
            className="na-settings__stack"
            bar={false}
            contentMode="fill"
            swipeBack={false}
            panes={
              detail
                ? [
                    {
                      key: detail.key,
                      contentMode: "fill",
                      element: (
                        // A detail the section knows by its key follows it (a workspace that is renamed here).
                        <Sheet title={section.detail?.(detail.key, back)?.title ?? detail.title} onBack={back}>
                          {detail.node}
                        </Sheet>
                      ),
                    },
                  ]
                : []
            }
            onPanesChange={(next) => next.length === 0 && back()}
          >
            <Sheet title={section.title}>
              <PageFrameContext.Provider value={OwnPageFrame}>{section.render()}</PageFrameContext.Provider>
            </Sheet>
          </PaneStack>
        </div>
      </div>
    </SettingsNavCtx.Provider>
  );
}

/** Escape leaves a detail before the dialog, wherever the keyboard is; what floats over it goes first. */
function useDetailKeys(open: boolean, back: () => void) {
  useOverlayRegistration(open, "pane", back);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || getOpenOverlays().at(-1)?.kind !== "pane") return;
      e.preventDefault();
      e.stopPropagation();
      back();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);
}
