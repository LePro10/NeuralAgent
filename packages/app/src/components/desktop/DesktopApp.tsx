// The desktop window (D96): Fluid Goo's `AppShell` with a floating glass sidebar (Sidebar.tsx),
// a toolbar row that belongs to the page on screen, and the page itself. Everything a phone
// shares (alerts, calls, tray, shared sheets) lives in App.tsx and arrives as `shared`.
//
//   sidebar   paper; its toggle stands beside the window's own buttons, in one place whether the
//             sidebar is there or not
//   content   one kind of thing: a pane of paper with a bare title at the start of its head and one
//             group of tools at the end; what scrolls fades out under the head. A page brings its pane
//             (`DesktopPageFrame`), a workspace a wall of them, Neural lays itself out
//   toolbar   has no surface: it is the head of what lies under it. Back + title (from the page,
//             PageFrame.tsx) · the slot a workspace fills (`<InToolbar>`) · the page's tools · the
//             "needs you" button (NeedsYou.tsx), only while the sidebar, which says the same, is away
//
// Layout notes: docs/notes/redesign.md; styles: desktop.css.
import { CoreDialog, useCoreAvailable } from "../CoreDialog";
import type { Workspace } from "@neuralagent/protocol";
import { Page, PageFrameContext } from "@neuralagent/ui";
import { AGENT_STATUS_LABEL, AppShell, ArrowClockwiseIcon, Banner, Button, EmptyState, FolderBadgePlusIcon, SidebarToggle } from "fluid-goo";
import { MotionConfig } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AgentsDashboard } from "../AgentsDashboard";
import { HistoryPage } from "../HistoryPage";
import { UsagePage } from "../UsagePage";
import { useFolderReady } from "../files/hooks";
import { SettingsDialog } from "../SettingsPage";
import { NeuralPage } from "../NeuralPage";
import { KeptWorkspaces } from "../workspace/KeptWorkspaces";
import { useStage } from "../workspace/stage";
import { OfflineContext, useConnectionWords } from "../phone/ConnectionBanner";
import { ZoomControl } from "../ZoomControl";
import { activeTab } from "../../lib/layout";
import { HOME, LEGACY_HOME, PAGE, PAGES, pageOf } from "../../lib/nav";
import { openAgentOnDesktop } from "../../lib/openAgent";
import { HeadNote, ShellSlotsProvider } from "../../lib/shellSlots";
import { useClient, useDaemon, usePlatform, useUi } from "../../lib/store";
import { MOVED_TO_SETTINGS, closeSettings, openSettings as showSettings, useSettingsRoute } from "../../lib/settingsRoute";
import { attention, failureKey, focusedAgent, nextWanting, rowMark, sortWorkspaces, visibleSessions } from "./attention";
import { NeedsYouCapsule } from "./NeedsYou";
import { DesktopPageFrame, FrameHostContext, TitleText, type FrameHost } from "./PageFrame";
import { Palette } from "./Palette";
import { useSettling } from "./settling";
import { useSidebarSlide } from "./slide";
import { SidebarFoot, SidebarHead, SidebarNav, useAddWorkspace } from "./Sidebar";
import { useTypedToPane, useWindowKeys } from "./shortcuts";
import { useKeysAfter } from "../../lib/keyboard";
import { useSidebarOver, useSidebarState } from "./sidebarState";
import { useToastPlace } from "./toastPlace";

const SIDEBAR_WIDTH = 248;
/** Old spacing variables some pages still read: the window has no floating bars over a page any more. */
const OLD_SPACING = { "--sidebar-space": "0px", "--safe-top": "0px", "--tabbar-space": "0px", "--dock-h": "0px" } as CSSProperties;

const isPage = (id: string | null) => id === null || LEGACY_HOME.includes(id) || (Object.values(PAGE) as string[]).includes(id) || !!MOVED_TO_SETTINGS[id];

/** The workspace on screen right now (undefined on a page), for App.tsx's alert rules. */
export function useShownWorkspace(): Workspace | undefined {
  const workspace = useUi((u) => u.workspace);
  const list = useDaemon((c) => c.state?.workspaces);
  return useMemo(() => {
    if (isPage(workspace)) return undefined;
    const sorted = sortWorkspaces(list);
    return sorted.find((w) => w.id === workspace) ?? sorted[0];
  }, [workspace, list]);
}

export function DesktopApp({ shared, disconnected }: { shared: ReactNode; disconnected: boolean }) {
  const client = useClient();
  const platform = usePlatform();
  const state = useDaemon((c) => c.state);
  const { workspace, setWorkspace } = useUi();
  const workspaces = useMemo(() => sortWorkspaces(state?.workspaces), [state?.workspaces]);
  const coreOn = useCoreAvailable();
  const pages = useMemo(() => PAGES.filter((p) => p.id !== PAGE.settings), []);

  // ── which page ──
  // Settings is a dialog over the page (SettingsDialog), not a page. `PAGE.settings` and the pages
  // that moved into Settings are still asked for (AgentCatalog, an older build's remembered page):
  // such a request opens the dialog and the window stays where it was. One remembered from the last
  // run only falls back to home, so Settings does not pop up at launch.
  const moved = workspace ? MOVED_TO_SETTINGS[workspace] : undefined;
  const asksSettings = workspace === PAGE.settings || !!moved;
  const place = useRef<string | null>(null);
  // True while the value remembered from the last run is the one that asks.
  const stale = useRef(asksSettings);
  if (!asksSettings) place.current = workspace;
  useLayoutEffect(() => {
    if (!asksSettings) {
      stale.current = false;
      return;
    }
    if (!stale.current) showSettings(moved);
    setWorkspace(place.current);
  }, [asksSettings, moved, setWorkspace]);
  const current = useShownWorkspace();
  // Nothing was ever picked (or an old or shelved page was): Agents is home, unless there is no
  // workspace yet. Then the one next step is to add one.
  const unpicked = workspace === null || LEGACY_HOME.includes(workspace);
  const welcome = !!state && workspaces.length === 0 && (unpicked || !isPage(workspace));
  const page = welcome ? "welcome" : unpicked || asksSettings || workspace === PAGE.add ? HOME : isPage(workspace) ? (workspace as string) : (current?.id ?? "welcome");
  // The page on screen: the one asked for as soon as its first screen is whole (workspace/stage.ts).
  const layouts = state?.layouts;
  const shownLayout = current && page === current.id ? layouts?.[current.id] : undefined;
  const { on, next } = useStage(state ? { page, tab: shownLayout && activeTab(shownLayout)?.id } : null, (p) => !p.tab || !!layouts?.[p.page]?.tabs.some((t) => t.id === p.tab));
  // Its files are one click away: the list is there by then.
  useFolderReady(workspaces.find((w) => w.id === on?.page)?.path);
  const settingsOpen = useSettingsRoute((r) => r.open);
  const selected = page === "welcome" ? "" : page;

  // ── the sidebar ──
  const side = useSidebarState();
  // The sidebar's slide and window resizes: no scrollbar flashes in the content meanwhile (R12).
  const pageBox = useRef<HTMLDivElement>(null);
  const win = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    document.documentElement.dataset.shell = "desktop";
    return () => void (document.documentElement.dataset.shell === "desktop" && delete document.documentElement.dataset.shell);
  }, []);
  // What the page stands beside: nothing, in a narrow window (there the sidebar comes over it).
  const noColumn = side.over || side.collapsed;
  useSidebarSlide(win, noColumn, !side.over);
  useSidebarOver(win, side);
  useSettling(pageBox, noColumn, 800);
  // Toasts land where nothing is to press (the sidebar's empty foot first).
  useToastPlace();
  const addWorkspaceFlow = useAddWorkspace();
  const addWorkspace = useCallback(async () => {
    const id = await addWorkspaceFlow();
    if (id) setWorkspace(id);
  }, [addWorkspaceFlow, setWorkspace]);
  const go = useCallback(
    (id: string) => {
      setWorkspace(id);
      side.picked();
    },
    [setWorkspace, side],
  );
  const openSettings = useCallback(
    (section?: string) => {
      showSettings(section);
      side.picked();
    },
    [side],
  );

  // ── who wants you ──
  const onAgents = page === PAGE.agents;
  const [seenFailures, setSeenFailures] = useState<ReadonlySet<string>>(() => new Set());
  // A failure that was on screen (its pane, or the Agents page) has been looked at: it keeps its
  // red mark where it lives, but it does not call you back from elsewhere.
  useEffect(() => {
    const visible = current ? visibleSessions(state?.layouts[current.id]) : null;
    const keys = Object.values(state?.sessions ?? {})
      .filter((s) => s.status === "error" && (onAgents || visible?.has(s.id)))
      .map(failureKey);
    setSeenFailures((old) => (keys.every((k) => old.has(k)) ? old : new Set([...old, ...keys])));
  }, [state?.sessions, state?.layouts, current, onAgents]);
  const wants = useMemo(() => attention(state, current?.id, { inFront: onAgents, seenFailures }), [state, current?.id, onAgents, seenFailures]);
  const walk = useRef<string[]>([]);
  const openAgent = useCallback(
    (sid: string) => {
      if (openAgentOnDesktop(client, setWorkspace, sid)) side.picked();
    },
    [client, setWorkspace, side],
  );
  const here = current && focusedAgent(state?.layouts[current.id]);
  const openNext = () => {
    const s = nextWanting(wants.walk, here, walk.current);
    if (!s) return;
    walk.current = wants.walk.map((x) => x.id);
    openAgent(s.id);
  };

  // ── palette and keys ──
  const [palette, setPalette] = useState(false);
  useTypedToPane(!!next);
  useKeysAfter(palette);
  // What was typed on the sidebar's search field starts the palette's.
  const [words, setWords] = useState("");
  const search = useCallback((typed: string) => (setWords(typed), setPalette(true)), []);
  useWindowKeys({
    palette: () => (palette ? setPalette(false) : search("")),
    settings: () => openSettings(),
    sidebar: side.toggle,
    next: openNext,
    row: (n) => {
      const id = [...pages.map((p) => p.id as string), ...workspaces.map((w) => w.id)][n];
      if (id) go(id);
    },
  });

  // ── the toolbar's places ──
  const [lead, setLead] = useState<HTMLElement | null>(null);
  const [toolbar, setToolbar] = useState<HTMLElement | null>(null);
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [frames, setFrames] = useState<string[]>([]);
  const enter = useCallback((id: string) => setFrames((f) => [...f.filter((x) => x !== id), id]), []);
  const leave = useCallback((id: string) => setFrames((f) => f.filter((x) => x !== id)), []);
  const host = useMemo<FrameHost>(() => ({ lead, actions, top: frames.at(-1) ?? null, enter, leave }), [lead, actions, frames, enter, leave]);
  const staged = workspaces.find((w) => w.id === on?.page);
  // A page that frames itself (Neural draws its own header; a workspace fills the toolbar) has no title here.
  const ownTitle = frames.length > 0 || on?.page === PAGE.neural || !!staged;
  const fallbackTitle = pageOf(on?.page ?? "")?.label ?? "";

  // Before the tools, in the bar's free space: what stands at the window's edge stands still when it comes or goes.
  const note = noColumn && <NeedsYouCapsule needs={wants.needs} failed={wants.failed} onOpen={openNext} />;
  const body = !state ? (
    // Out of reach since the start: the banner says so, the page what will stand here.
    disconnected && (
      <Page title="Agents">
        <div className="na-board__empty">
          <EmptyState illustration="agents" title="Your agents will be here" description={`As soon as ${platform.kind === "desktop" ? "NeuralAgent's background service" : "your computer"} answers. This keeps trying by itself.`} />
        </div>
      </Page>
    )
  ) : !on ? null : on.page === "welcome" ? (
    <Page title="Welcome">
      <div className="na-board__empty na-welcome">
        <EmptyState
          illustration="agents"
          title="Start with a project"
          description={
            disconnected
              ? `You can add one once ${platform.kind === "desktop" ? "NeuralAgent's background service" : "your computer"} answers again.`
              : "Choose its folder. Agents you start there run side by side, and keep running when you close the window."
          }
          actions={
            // Out of reach, adding cannot work (the banner above says why).
            !disconnected && (
              <Button leadingIcon={<FolderBadgePlusIcon />} onClick={() => void addWorkspace()}>
                Choose a folder…
              </Button>
            )
          }
        />
      </div>
    </Page>
  ) : on.page === PAGE.neural ? (
    <div className="na-desk__own">
      <NeuralPage onSettings={() => openSettings()} />
    </div>
  ) : on.page === PAGE.agents ? (
    <AgentsDashboard />
  ) : on.page === PAGE.history ? (
    <HistoryPage />
  ) : on.page === PAGE.usage ? (
    <UsagePage />
  ) : null;

  const markOf = (w: Workspace) => {
    const mark = rowMark(Object.values(state?.sessions ?? {}).filter((s) => s.workspace_id === w.id), w.id === current?.id);
    return mark && AGENT_STATUS_LABEL[mark];
  };

  return (
    <PageFrameContext.Provider value={DesktopPageFrame}>
      <FrameHostContext.Provider value={host}>
        <ShellSlotsProvider toolbar={toolbar}>
          {/* Reduced motion reaches every motion component of the pages, not only CSS. */}
          <MotionConfig reducedMotion="user">
            {/* (`off`: the controls on the paper are flat; what floats out of the window has its own scope.) */}
            <div ref={win} className="na-window" data-fg-glass="off" data-fg-step-back="off">
            <AppShell
              className="na-desk"
              style={OLD_SPACING}
              // macOS draws the window buttons over the top-left corner (desktop.css leaves them room).
              data-lights={platform.trafficLights || undefined}
              toolbarStyle="floating"
              // Never the library's drawer: a narrow window has its own sidebar over the page (sidebarState.ts).
              breakpoint="sm"
              data-side={side.over ? (side.collapsed ? "away" : "over") : undefined}
              sidebarWidth={SIDEBAR_WIDTH}
              sidebarCollapsed={noColumn}
              onSidebarCollapsedChange={side.toggle}
              sidebarHeader={<SidebarHead onSearch={search} />}
              sidebar={<SidebarNav pages={pages} workspaces={workspaces} value={selected} shown={current?.id} counts={wants} onChange={go} onAgent={openAgent} onAdd={disconnected ? undefined : () => void addWorkspace()} />}
              sidebarFooter={<SidebarFoot settingsOpen={settingsOpen} onSettings={() => openSettings()} />}
              header={
                <>
                  <SidebarToggle plain label={side.collapsed ? "Show sidebar" : "Hide sidebar"} />
                  <div ref={setLead} className="na-bar__lead">
                    {!ownTitle && fallbackTitle && <TitleText title={fallbackTitle} />}
                  </div>
                  {/* The workspace's tabs and actions land here; on a page it is the window's drag space. */}
                  <div ref={setToolbar} className="na-bar__slot" data-tauri-drag-region />
                  {!current && note}
                  <div ref={setActions} className="na-bar__actions" />
                </>
              }
            >
              {disconnected && (
                <div className="na-desk__banner">
                  <ConnectionLost local={platform.kind === "desktop"} />
                </div>
              )}
              {/* Out of reach, pages offer nothing that needs the computer (New agent, Add workspace). */}
              <OfflineContext.Provider value={disconnected}>
                <div ref={pageBox} className="na-desk__page">
                  {/* Workspaces stay mounted like tabs (R19): the one on screen, the ones visited last and the next one. */}
                  <HeadNote.Provider value={current ? note : null}>{state && <KeptWorkspaces on={on} next={next} workspaces={workspaces} />}</HeadNote.Provider>
                  {body}
                </div>
              </OfflineContext.Provider>
            </AppShell>
            </div>
            <Palette
              open={palette}
              onOpenChange={setPalette}
              words={words}
              onWords={setWords}
              pages={pages}
              workspaces={workspaces}
              markOf={markOf}
              shown={current}
              // (It can be open over Settings, which goes with the page that is left.)
              onAgent={(sid) => (closeSettings(), openAgent(sid))}
              onNext={wants.walk.some((s) => s.id !== here) ? () => (closeSettings(), openNext()) : undefined}
              onGo={(id) => (closeSettings(), go(id))}
              onSettings={openSettings}
              onAddWorkspace={() => (closeSettings(), void addWorkspace())}
              sidebarShown={!side.collapsed}
              onToggleSidebar={side.toggle}
            />
            <SettingsDialog />
            {coreOn && <CoreDialog />}
            {shared}
            <ZoomControl />
          </MotionConfig>
        </ShellSlotsProvider>
      </FrameHostContext.Provider>
    </PageFrameContext.Provider>
  );
}

/**
 * The computer does not answer (this one's background service, or the one you connect to): one
 * calm line and "Try again", in the phone's words. Not orange: orange says an agent needs you.
 */
function ConnectionLost({ local }: { local: boolean }) {
  const client = useClient();
  const { title } = useConnectionWords();
  return (
    <Banner
      size="sm"
      variant="material"
      tone="neutral"
      layout="inline"
      icon={false}
      title={local ? "Can't reach NeuralAgent's background service" : title}
      actions={
        <Button size="sm" variant="soft" leadingIcon={<ArrowClockwiseIcon />} onClick={() => client.poke()}>
          Try again
        </Button>
      }
    />
  );
}
