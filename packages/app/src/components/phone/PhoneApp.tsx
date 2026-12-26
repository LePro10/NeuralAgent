// Phones (D96): Fluid Goo's MobileShell with two spaces, chosen by the phone router's route
// (lib/phoneRoute.ts, mirrored into the browser history: deep links, Android's and the browser's
// Back).
//
//  - Tabs: the TabBar (Agents · Neural · Projects · Settings) over one PaneStack. The tab's root
//    is the stack's root pane, the pages pushed in it are its panes (push from the trailing edge,
//    swipe back, one bar). Every tab keeps its screens (PaneStack rootKey): state and scroll
//    position stand while another tab is shown. The offsets kept here bring a page back after a
//    visit to an agent, which takes the tabs' shell off the screen.
//  - Agent: one agent, full screen, no tab bar. The shell's dock holds the composer (or the
//    terminal's keys), the shell's scroller is the conversation, and the shell wears the agent's
//    state as light (orange when it needs you, red when it failed).
//
// Opening an agent is a cut as well, not a push. Fluid Goo 0.19 binds the shell's dock to the
// stack's ROOT pane (MobileShell.tsx: `const talk = hasDock ? (rootPane ?? scroller) : null`;
// PaneStack.tsx: `shell.adoptScroller(top, live[0])`), so a pushed pane cannot be the docked
// conversation yet, and the tab bar cannot hide while a pane is pushed. The agent screen is
// written as "a bar, then content" and can become a pane the day the library allows it.
import { isArchived } from "../../lib/archive";
import { PageFrameContext, Surface, openLayerCount, useAiLight } from "@neuralagent/ui";
import { ArrowClockwiseIcon, MobileShell, PaneStack, TabBar, TabBarAccessoryButton, TabBarAccessoryContent, useMobileShell, type PaneStackEntry, type TabBarItem, type TabBarLinkProps } from "fluid-goo";
import { MotionConfig } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PHONE_TABS } from "../../lib/nav";
import { cachedAgent, rememberAgents } from "../../lib/openAgent";
import { phoneRouter, routeKey, usePhoneNav, type Route, type Tab } from "../../lib/phoneRoute";
import { takeSettingsSection, useSettingsRoute } from "../../lib/settingsRoute";
import { ShellSlotsProvider } from "../../lib/shellSlots";
import { sessionStateOf } from "../../lib/status";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { FilePage, FilesFolderPage } from "../files/PhoneFiles";
import { HistoryPage } from "../HistoryPage";
import { NeuralPage } from "../NeuralPage";
import { PhoneSettingsRoot, PhoneSettingsSection } from "../SettingsPage";
import { UsagePage } from "../UsagePage";
import { failureKey } from "../desktop/attention";
import type { Inbox } from "../../lib/inbox";
import { AgentScreen, type AgentBody } from "./AgentScreen";
import { AgentsInbox, useInbox } from "./AgentsInbox";
import { OfflineContext, useConnectionWords } from "./ConnectionBanner";
import { PhonePageFrame } from "./PhonePageFrame";
import { ProjectPage, ProjectsPage } from "./ProjectsPage";
import { startScreenCorners } from "./screenCorners";

/** Starts the router for as long as the phone layout is shown. */
function useRouter() {
  useEffect(() => {
    const r = phoneRouter(openLayerCount);
    r.start();
    const corners = startScreenCorners();
    return () => {
      r.stop();
      corners();
    };
  }, []);
}

/** Keeps the agent names this device knows (a notification opens before the state is there). */
function useNameCache() {
  const client = useClient();
  useEffect(() => {
    rememberAgents(client);
    const off = client.subscribe(() => rememberAgents(client));
    return () => void off();
  }, [client]);
}

/** Settings sections asked for from anywhere (`requestSettingsSection`) open as Settings pages. */
function useSectionRequests() {
  const want = useSettingsRoute((r) => r.section);
  useEffect(() => {
    if (!want) return;
    const id = takeSettingsSection();
    if (id) phoneRouter().go({ tab: "settings", stack: [{ k: "section", id }] });
  }, [want]);
}

/**
 * The shell lets the keyboard lie over the page (`virtualKeyboard.overlaysContent`), which the
 * library's own parts handle. Overlays of pages that are not rebuilt yet expect a page that
 * shrinks: their layer ends where the keyboard begins (`--na-kb`, see phone.css).
 */
function useKeyboardVar() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.shell = "phone";
    return () => void (root.dataset.shell === "phone" && delete root.dataset.shell);
  }, []);
  useEffect(() => {
    const vk = (navigator as Navigator & { virtualKeyboard?: EventTarget & { boundingRect: DOMRect } }).virtualKeyboard;
    if (!vk) return;
    const root = document.documentElement;
    const on = () => root.style.setProperty("--na-kb", `${Math.round(vk.boundingRect.height)}px`);
    on();
    vk.addEventListener("geometrychange", on);
    return () => {
      vk.removeEventListener("geometrychange", on);
      root.style.removeProperty("--na-kb");
    };
  }, []);
}

/**
 * The terminal's font, fetched while the phone shows a list: the first terminal agent opened then
 * draws at once instead of waiting for it (TerminalView opens only once the font is in).
 */
function useTerminalFont() {
  useEffect(() => {
    const t = window.setTimeout(() => {
      for (const f of ['13px "IBM Plex Mono"', 'bold 13px "IBM Plex Mono"']) void document.fonts?.load(f).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(t);
  }, []);
}

// ───────────── scroll memory ─────────────
// Every page keeps its place: a visit to an agent and a come back where they were left.

const scrollers = new Map<string, HTMLElement>();
const offsets = new Map<string, number>();
const paneKey = (tab: Tab, i: number, r: Route) => `${tab}/${i}:${routeKey(r)}`;
const rootKey = (tab: Tab) => `${tab}/root`;

function useScrollMemory() {
  useEffect(
    () =>
      // Runs when the route changes, before React has taken the old pages off the screen.
      usePhoneNav.subscribe((s) => {
        scrollers.forEach((el, key) => offsets.set(key, el.scrollTop));
        const live = new Set<string>();
        for (const t of Object.keys(s.stacks) as Tab[]) {
          live.add(rootKey(t));
          s.stacks[t].forEach((r, i) => live.add(paneKey(t, i, r)));
        }
        for (const key of offsets.keys()) if (!live.has(key)) offsets.delete(key);
      }),
    [],
  );
}

/** Inside a pane: remembers its scroller under `id` and puts it back where it was. No element of its own. */
function PaneScope({ id, children }: { id: string; children: ReactNode }) {
  const scroller = useMobileShell()?.scroller ?? null;
  useLayoutEffect(() => {
    if (!scroller) return;
    scrollers.set(id, scroller);
    const y = offsets.get(id);
    if (y) scroller.scrollTop = y;
    return () => {
      if (scrollers.get(id) === scroller) scrollers.delete(id);
    };
  }, [id, scroller]);
  return <>{children}</>;
}

/**
 * What the Agents tab's badge counts. A failure has been looked at once the list (the Agents tab's
 * root) or its own screen showed it, as on the desktop (DesktopApp).
 */
function useBadge(inbox: Inbox, listShown: boolean, sid: string | null) {
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const failed = useMemo(() => inbox.needs.filter((i) => i.s.status === "error").map((i) => i.s), [inbox]);
  useEffect(() => {
    const keys = failed.filter((s) => listShown || s.id === sid).map(failureKey);
    setSeen((old) => (keys.every((k) => old.has(k)) ? old : new Set([...old, ...keys])));
  }, [failed, listShown, sid]);
  return { waiting: inbox.needs.length - failed.length, broken: failed.filter((s) => !seen.has(failureKey(s))).length };
}

// ───────────── the app ─────────────

const TAB_IDS = PHONE_TABS.map((t) => t.id);

export function PhoneApp({ disconnected, children }: { disconnected: boolean; children: ReactNode }) {
  useRouter();
  useNameCache();
  useSectionRequests();
  useKeyboardVar();
  useScrollMemory();
  useTerminalFont();
  const lights = usePlatform().trafficLights;
  const tab = usePhoneNav((s) => s.tab);
  const stack = usePhoneNav((s) => s.stack);
  const inbox = useInbox();
  const layer = useRef<HTMLDivElement>(null);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  const [body, setBody] = useState<AgentBody>("flow");

  const top = stack.at(-1);
  // A shelved page (lib/archive.ts) that a link or the last visit still names: Agents stands in.
  const shelved = (tab === "neural" && isArchived("neural")) || stack.some((r) => (r.k === "history" && isArchived("history")));
  useEffect(() => {
    if (shelved) phoneRouter().go({ tab: "agents", stack: [] });
  }, [shelved]);
  const sid = top?.k === "agent" ? top.sid : null;
  const session = useDaemon((c) => (sid ? c.state?.sessions[sid] : undefined));
  // Another agent waits for you while this one is open: Back says so.
  const others = sid ? inbox.needs.some((i) => i.id !== sid && i.s.status !== "error") : false;
  const { waiting, broken } = useBadge(inbox, tab === "agents" && stack.length === 0, sid);

  // The page under the top one names Back.
  const under = useDaemon((c) => {
    const r = stack.at(-2);
    if (!r) return PHONE_TABS.find((t) => t.id === tab)!.label;
    return liveTitle(c.state, r) ?? titleOf(r);
  });
  const pages = useMemo(() => stack.filter((r) => r.k !== "agent"), [stack]);
  // Each page's name until its own bar is there (a string, so the state's other changes do not re-render the shell).
  const titles = useDaemon((c) => pages.map((r) => liveTitle(c.state, r) ?? titleOf(r)).join("\n"));
  const panes: PaneStackEntry[] = useMemo(() => {
    const names = titles.split("\n");
    return pages.map((r, i) => {
      const key = paneKey(tab, i, r);
      return {
        key,
        title: names[i],
        element: (
          <PaneScope id={key}>
            <RoutePage route={r} />
          </PaneScope>
        ),
      };
    });
  }, [pages, tab, titles]);

  const items: TabBarItem<Tab>[] = PHONE_TABS.map(({ id, label, Icon }) => ({
    value: id,
    label,
    icon: <Icon />,
    href: `#/${id}`,
    // The sidebar's rule: orange, how many wait; with nobody waiting, red, the failures not looked at.
    badge: id === "agents" ? waiting || broken || undefined : undefined,
    badgeTone: waiting ? "warning" : "danger",
  }));

  // The AI light as chosen in Settings → Appearance, place by place (design.ts; default: all on):
  // the island = the run bar, the composer, the screen edge = a pane's edge.
  const light = useAiLight();
  // On an agent's screen one light leads. While it works that is the prompt field, while it wants
  // you (orange, red) the screen's edge; the island above only says the status. With the leading
  // place off in Settings, the other one keeps its light as chosen.
  const wants = session?.status === "waiting" || session?.status === "error";
  const edge = light.window !== "off";
  const agentLight = useMemo(
    () => ({
      ...light,
      window: edge && light.composer ? ("alerts" as const) : light.window,
      composer: light.composer && !(wants && edge),
      runBar: light.runBar === "hidden" ? light.runBar : edge || light.composer ? ("plain" as const) : light.runBar,
    }),
    [light, wants, edge],
  );

  // Back in the bar and the swipe: the page leaves at once, the history follows.
  const onPanes = (next: PaneStackEntry[]) => {
    if (next.length >= pages.length) return;
    if (next.length === 0 && pages.length > 1) phoneRouter().go({ tab, stack: [] });
    else phoneRouter().pop();
  };

  return (
    <div className="na-phone-root" data-mode="phone" data-lights={lights || undefined}>
      <OfflineContext.Provider value={disconnected}>
        <MotionConfig reducedMotion="user">
          <Surface portal={layer} mode="phone">
            <PageFrameContext.Provider value={PhonePageFrame}>
              {sid ? (
                <MobileShell
                  mode="page"
                  className="na-phone"
                  data-space="agent"
                  data-body={body}
                  light={agentLight}
                  status={session ? sessionStateOf(session.status, session.alive) : undefined}
                  dock={<div ref={setDock} className="na-dock" />}
                >
                  <ShellSlotsProvider dock={dock}>
                    <AgentScreen key={sid} sid={sid} backLabel={under} backMark={others} disconnected={disconnected} onBody={setBody} />
                  </ShellSlotsProvider>
                </MobileShell>
              ) : (
                <MobileShell
                  mode="page"
                  className="na-phone"
                  data-space="tabs"
                  light={light}
                  tabBar={
                    <TabBar
                      data-tour="tabs"
                      aria-label="Sections"
                      items={items}
                      value={tab}
                      onValueChange={(t) => phoneRouter().tab(t)}
                      renderLink={tabLink}
                      bottomAccessoryLabel="Connection"
                      bottomAccessory={disconnected ? <ConnectionAccessory /> : undefined}
                    />
                  }
                >
                  <PaneStack rootKey={tab} rootIndex={TAB_IDS.indexOf(tab)} panes={panes} onPanesChange={onPanes}>
                    <PaneScope id={rootKey(tab)}>
                      <TabRoot tab={tab} />
                    </PaneScope>
                  </PaneStack>
                </MobileShell>
              )}
              {/* Sheets and screens both shells share, and the overlays of pages that are not rebuilt yet. */}
              <div ref={layer} className="na-phone-layer">
                {children}
              </div>
            </PageFrameContext.Provider>
          </Surface>
        </MotionConfig>
      </OfflineContext.Provider>
    </div>
  );
}

/**
 * A tab as a link (`#/agents`): the library only reports a tab that changes, and the shown tab
 * tapped again must be heard too (back to the tab's root, then to the top of the page).
 */
function tabLink(l: TabBarLinkProps) {
  const id = l.href.replace(/^#\//, "") as Tab;
  return (
    <a
      href={l.href}
      className={l.className}
      aria-current={l["aria-current"]}
      aria-label={l["aria-label"]}
      tabIndex={l.tabIndex}
      draggable={false}
      onClick={(e) => {
        const again = l["aria-current"] === "page";
        l.onClick(e);
        // The library swallows the browser's second click of one press.
        const repeat = e.defaultPrevented;
        // The router writes the history itself.
        e.preventDefault();
        if (again && !repeat && TAB_IDS.includes(id)) phoneRouter().tab(id);
      }}
    >
      {l.children}
    </a>
  );
}

/** Over the tab bar while the computer is out of reach: why, and Retry. */
function ConnectionAccessory() {
  const client = useClient();
  const { title, detail } = useConnectionWords();
  return <TabBarAccessoryContent title={title} subtitle={detail} actions={<TabBarAccessoryButton aria-label="Try again" icon={<ArrowClockwiseIcon />} onClick={() => client.poke()} />} />;
}

type DaemonState = NonNullable<ReturnType<typeof useClient>["state"]>;

/** A page's title from the computer's state (a project's name). */
function liveTitle(state: DaemonState | null | undefined, r: Route): string | undefined {
  if (r.k === "project") return state?.workspaces.find((w) => w.id === r.id)?.name;
  if (r.k === "agent") return state?.sessions[r.sid]?.title;
  return undefined;
}

/** A page's title before its own bar is there, and Back's words for it. */
function titleOf(r: Route): string {
  switch (r.k) {
    case "agent":
      return cachedAgent(r.sid)?.title ?? "Agent";
    case "project":
      return "Project";
    case "history":
      return r.project ? "Past conversations" : "History";
    case "usage":
      return "Usage";
    case "section":
      return "Settings";
    case "files":
      return r.path ? (r.path.split("/").pop() ?? "Files") : "Files";
    case "file":
      return r.path.split("/").pop() ?? "File";
  }
}

function TabRoot({ tab }: { tab: Tab }) {
  switch (tab) {
    case "agents":
      return <AgentsInbox />;
    case "neural":
      // Neural lays itself out (its own title, scroller and composer): it gets the whole pane.
      return (
        <div className="na-phone__fill">
          <NeuralPage onSettings={() => phoneRouter().go({ tab: "settings", stack: [{ k: "section", id: "neural" }] })} />
        </div>
      );
    case "projects":
      return <ProjectsPage />;
    case "settings":
      return <PhoneSettingsRoot />;
  }
}

function RoutePage({ route }: { route: Route }) {
  switch (route.k) {
    case "agent":
      return null;
    case "project":
      return <ProjectPage id={route.id} />;
    case "history":
      return <HistoryPage project={route.project} />;
    case "usage":
      return <UsagePage />;
    case "section":
      return <PhoneSettingsSection id={route.id} detail={route.detail} />;
    case "files":
      return <FilesFolderPage ws={route.ws} path={route.path} />;
    case "file":
      return <FilePage ws={route.ws} path={route.path} />;
  }
}
