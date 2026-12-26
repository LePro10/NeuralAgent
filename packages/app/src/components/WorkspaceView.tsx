// The workspace (D96, the heart of the desktop app): its bar in the window toolbar (tabs and the
// few actions used all the time, workspace/WorkspaceBar.tsx) and the wall of panes of the tab in
// front (PaneTree.tsx → Pane.tsx), 1 to 16 agents side by side. Data and edits live in
// workspace/useWorkspace.ts; the layout tree in lib/layout.ts. Phones never mount this: they show
// one agent per screen (components/phone).
//
// Keys (workspace/keys.ts), in the capture phase so they win over a focused terminal:
//   ⌘N new agent · ⌘T new tab · ⌘W close pane · ⌘D split right · ⌘\ split down · ⌘↩ zoom
//   ⌘1…9 pane · ⌘[ ⌘] tabs
import { inOrder } from "@neuralagent/ui";
import { Button, EmptyState, PlusIcon, getTabPanelProps } from "fluid-goo";
import { Dialog } from "./Dialog";
import type { Session, Tab } from "@neuralagent/protocol";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { inUse, numbered, panes } from "../lib/layout";
import { HeadSlot, InToolbar } from "../lib/shellSlots";
import { useSettling } from "./desktop/settling";
import { byStart, visibleSessions } from "./desktop/attention";
import { useAgentChoices, useLastAgent } from "./EmptyPane";
import { PaneTree, type TreeCtx } from "./PaneTree";
import { isAppShortcut } from "./TerminalView";
import { NewTabDialog } from "./workspace/NewTab";
import { DragGhost } from "./workspace/PaneDrag";
import { RenameTabDialog } from "./workspace/RenameTab";
import { closeMenus, focusField, layerWithKeys, walkingTabs } from "../lib/keyboard";
import { useDaemon } from "../lib/store";
import { takeRequest, useWorkspaceRequest } from "./workspace/requests";
import { useSeen } from "./workspace/useSeen";
import { agentShowsChat, useClaudeChat } from "./workspace/ClaudeViewSwitch";
import { twinNumbers } from "./workspace/twins";
import { overWebgl } from "./workspace/webglBudget";
import { WallFlag, WallShownContext } from "./workspace/wallShown";
import { isWhole } from "./workspace/stage";
import { sessionsOf, useWorkspace, type Ask } from "./workspace/useWorkspace";
import { TAB_PREFIX, WorkspaceBar } from "./workspace/WorkspaceBar";

/** How long a wall that came back keeps its transitions off (workspace.css `[data-back]`). */
const BACK_MS = 250;

/**
 * One workspace. `front`: it is the one on screen (a kept workspace behind it stays mounted,
 * unseen, without its bar, keys or dialogs: workspace/KeptWorkspaces.tsx). `onTab`: the tab that is on
 * the stage, while the one just picked is built behind it (workspace/stage.ts); `leaving`: this place
 * is still seen but no longer the one that was asked for: it takes no more keys or clicks. `keep`: the
 * tabs kept mounted besides (workspace/keptTabs.ts decides across workspaces); `shared`: other tabs are
 * mounted too, so every terminal fits the WebGL budget.
 */
export const WorkspaceView = memo(function WorkspaceView({ workspaceId, front = true, onTab, leaving = false, keep = "", shared = false }: {
  workspaceId: string;
  front?: boolean;
  onTab?: string;
  leaving?: boolean;
  /** Tab ids, space-separated (a string, so the memo holds). */
  keep?: string;
  shared?: boolean;
}) {
  const wall = useRef<HTMLDivElement>(null);
  const api = useWorkspace(workspaceId, wall);
  const { client, layout, tab, sessions, ops, actionsFor, onSizes } = api;
  const staged = layout?.tabs.some((t) => t.id === onTab) ? onTab : tab?.id;

  // "Done" turns to "Ready" once a finished agent was on screen for a moment (D97); a workspace
  // kept behind the one in front is not on screen.
  const inView = useMemo(() => (front ? visibleSessions(layout) : new Set<string>()), [layout, front]);
  useSeen(client, sessions, inView);

  // The tabs visited last stay mounted behind the one in front (R3): switching back to one shows
  // it as it was, without building its chats and terminals again (that cost 150-300 ms frames).
  // In the strip's order, so a switch never moves a wall in the DOM.
  const kept = useMemo(() => {
    const ids = new Set(keep.split(" "));
    return layout && tab ? layout.tabs.filter((t) => t.id === tab.id || ids.has(t.id)) : [];
  }, [layout, tab, keep]);
  // One tab alone may have more agents than WebGL allows (webglBudget.ts); as a string, so it holds.
  const profiles = useDaemon((c) => c.state?.profiles);
  const appChat = useClaudeChat();
  const plainFor = (t: Tab) => {
    if (shared || kept.length > 1) return "";
    const agents = panes(t.root).filter((p) => p.content.kind === "terminal");
    const isChat = (id: string) => {
      const c = agents.find((p) => p.id === id)!.content;
      const s = c.kind === "terminal" ? sessions?.[c.session] : undefined;
      return !!s && profiles?.find((p) => p.id === s.profile_id)?.engine === "claude" && agentShowsChat(s.id, appChat);
    };
    return overWebgl(agents.map((p) => p.id), isChat).join(" ");
  };
  const order = useMemo(() => (tab ? numbered(tab) : []), [tab]);
  // A tab switch shows other scrollers: no scrollbar flashes (R12; the wall's own changes: PaneTree.tsx).
  useSettling(null, tab?.id ?? "");

  // One agent has the workspace to itself (one pane in one tab): it needs no header row under the
  // toolbar, the toolbar is its header (WorkspaceBar.tsx, Pane.tsx). A preview and the files bring a
  // toolbar of their own and keep it. A zoomed pane keeps its header: it grows with the pane, so the
  // button that brings the wall back stays in the pane's corner, and nothing is built anew meanwhile.
  const alone = useMemo(() => {
    if (!layout || !tab || layout.tabs.length > 1) return null;
    const all = panes(tab.root);
    const one = all.length === 1 ? all[0] : undefined;
    return one && (one.content.kind === "terminal" || one.content.kind === "empty") ? one.id : null;
  }, [layout, tab]);
  const [titleSlot, setTitleSlot] = useState<HTMLElement | null>(null);
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null);
  const head = useMemo(() => ({ title: titleSlot, tools: toolsSlot }), [titleSlot, toolsSlot]);

  // The palette, or a link in a chat, asked for something here.
  const asks = useWorkspaceRequest((s) => s.request?.workspaceId === workspaceId);
  const ready = front && !!tab;
  useEffect(() => {
    const asked = asks && ready ? takeRequest(workspaceId) : null;
    if (!asked) return;
    if ("start" in asked) void ops.startAgent(asked.start);
    else if (asked.act === "files") ops.openFiles(asked.path ? { path: asked.path, file: asked.file } : undefined);
    else if (asked.act === "zoom") actionsFor(inUse(tab!)).zoom();
    else actionsFor(inUse(tab!)).split(asked.act === "split-right" ? "row" : "column");
    // `tab` only names the focused pane at the moment of asking.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asks, ready, workspaceId, ops]);

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (!front || !tab || !isAppShortcut(e) || layerWithKeys()) return;
    // Cmd+Enter belongs to the card that asks beside the cursor (it says so on its button): the pane stays as it is.
    if (e.code === "Enter" && document.querySelector('.na-ws:not([data-ws-behind]) [data-keyed="mac"]')) return;
    const a = actionsFor(inUse(tab));
    const run: Record<string, () => void> = {
      KeyN: ops.newAgentPane,
      KeyT: ops.addTab,
      KeyW: a.close,
      KeyD: () => a.split("row"),
      Backslash: () => a.split("column"),
      Enter: a.zoom,
      BracketLeft: () => ops.stepTab(-1),
      BracketRight: () => ops.stepTab(1),
    };
    const digit = /^Digit([1-9])$/.exec(e.code);
    const nth = digit ? order[Number(digit[1]) - 1] : undefined;
    // (It can be the one in use already while the keyboard is elsewhere, in the sidebar.)
    const f = digit ? (nth ? () => (actionsFor(nth).focus(), nth === inUse(tab) && focusField(document.querySelector(`[data-pane-id="${CSS.escape(nth)}"]`))) : null) : run[e.code];
    if (!f) return;
    e.preventDefault();
    e.stopPropagation();
    closeMenus();
    if (walkingTabs()) (document.activeElement as HTMLElement).blur();
    f();
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []);

  // The dialog keeps showing what it asked while it closes.
  const shown = useRef<Ask | null>(null);
  if (api.ask) shown.current = api.ask;
  const asked = shown.current;
  const close = () => api.setAsk(null);

  return (
    <div className="na-ws" data-ws-behind={!front || undefined} inert={!front || leaving}>
      {front && (
        <InToolbar>
          <WorkspaceBar workspaceId={workspaceId} api={api} lone={!!alone} setTitle={setTitleSlot} setTools={setToolsSlot} />
        </InToolbar>
      )}
      {layout && tab ? (
        <HeadSlot.Provider value={front ? head : null}>
        <div className="na-ws__walls">
          {kept.map((t) => (
            <TabWall
              key={t.id}
              tab={t}
              tabs={layout.tabs}
              front={front && t.id === staged}
              alone={t.id === tab.id ? alone : null}
              wall={t.id === tab.id ? wall : undefined}
              workspaceId={workspaceId}
              sessions={sessions}
              plain={plainFor(t)}
              actionsFor={actionsFor}
              onSizes={onSizes}
            />
          ))}
        </div>
        </HeadSlot.Provider>
      ) : (
        <NoPanes workspaceId={workspaceId} onStart={(p) => void ops.startAgent(p)} />
      )}
      {front && <DragGhost />}
      <NewTabDialog open={api.ask?.kind === "new-tab"} workspaceId={workspaceId} onClose={close} onStart={(s) => void ops.openTab(s)} />
      <Dialog
        open={api.ask?.kind === "close-pane" || api.ask?.kind === "close-tab"}
        onOpenChange={(o) => !o && close()}
        size="sm"
        title={asked?.kind === "close-tab" ? `Close ${asked.tab.title}?` : asked?.kind === "close-pane" ? `Stop ${asked.title}?` : ""}
        description={
          asked?.kind === "close-tab"
            ? `${asked.live === 1 ? "1 running agent stops" : `${asked.live} running agents stop`}.${sessionsOf(asked.tab).some((id) => api.sessions?.[id]?.worktree) ? " Work in an agent's own folder stays: Settings, Workspaces." : ""}`
            : "The agent stops and its pane closes."
        }
        // (The question goes at the press, then its pane does: `answer` waits for that by itself.)
        actions={inOrder({ label: "Stop and close", variant: "destructive", onClick: () => void api.answer() }, { label: "Cancel" })}
      />
      <RenameTabDialog
        open={api.ask?.kind === "rename-tab"}
        tab={asked?.kind === "rename-tab" ? asked.tab : null}
        onClose={close}
        onRename={(name) => asked?.kind === "rename-tab" && void ops.setTabTitle(asked.tab.id, name)}
      />
    </div>
  );
});

/**
 * The wall of one tab. Behind the tab in front it stays mounted, unseen and unfocusable
 * (workspace.css `.na-ws__wall[data-behind]`), exactly as it was: its focused pane stays the
 * focused one and only loses the keyboard (wallShown.ts), so nothing in it changes on a switch.
 */
function TabWall({ tab, tabs, front, alone, wall, workspaceId, sessions, plain, actionsFor, onSizes }: {
  tab: Tab;
  /** All tabs of the workspace: agents with one name are numbered through, as in the sidebar. */
  tabs: Tab[];
  front: boolean;
  /** The pane that has the workspace to itself. */
  alone: string | null;
  wall: RefObject<HTMLDivElement | null> | undefined;
  workspaceId: string;
  sessions: Record<string, Session | undefined> | undefined;
  /** The panes over the WebGL budget, space-separated. */
  plain: string;
  actionsFor: TreeCtx["actions"];
  onSizes: TreeCtx["onSizes"];
}) {
  // Two agents with the same name: their headers number them (as a string first, so a status
  // change of an agent does not hand the wall a new context).
  const names = useMemo(() => {
    const all = tabs.flatMap((t) => panes(t.root)).flatMap((p) => {
      const s = p.content.kind === "terminal" ? sessions?.[p.content.session] : undefined;
      return s ? [{ id: p.id, title: s.title, started_at: s.started_at }] : [];
    });
    return JSON.stringify([...twinNumbers(byStart(all).map((p) => p.id), (id) => all.find((p) => p.id === id)?.title)]);
  }, [tabs, sessions]);
  const ctx = useMemo<TreeCtx>(() => {
    const twins = new Map<string, number>(JSON.parse(names || "[]"));
    return { workspaceId, focused: inUse(tab), zoomed: tab.zoomed, alone, plain: new Set(plain.split(" ")), order: numbered(tab), twins, actions: actionsFor, onSizes };
  }, [tab, alone, workspaceId, plain, actionsFor, onSizes, names]);
  // Set before paint, so the pane that gets the keyboard has it in the frame the wall shows.
  const [shown] = useState(() => new WallFlag(front));
  const box = useRef<HTMLDivElement | null>(null);
  // Behind, it is laid out only until nothing is missing in it; then it rests as it is.
  const [rests, setRests] = useState(false);
  useEffect(() => {
    if (front || rests) return;
    const end = performance.now() + 6000;
    let raf = requestAnimationFrame(function look() {
      if (isWhole(tab.id) || performance.now() > end) setRests(true);
      else raf = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(raf);
  }, [front, rests, tab.id]);
  const wasFront = useRef(front);
  useLayoutEffect(() => {
    shown.set(front);
    const back = front && !wasFront.current;
    wasFront.current = front;
    // Coming back: the focused field takes the keyboard again; its focus glow is simply there
    // (workspace.css `[data-back]`), it does not fade in as if just clicked.
    const el = box.current;
    if (!back || !el) return;
    el.setAttribute("data-back", "");
    const t = setTimeout(() => el.removeAttribute("data-back"), BACK_MS);
    return () => {
      clearTimeout(t);
      el.removeAttribute("data-back");
    };
  }, [shown, front]);
  const ref = (el: HTMLDivElement | null) => {
    box.current = el;
    if (wall) wall.current = el;
  };
  return (
    <div ref={ref} className="na-ws__wall" data-behind={front ? undefined : rests ? "rests" : ""} data-wall={tab.id} inert={!front} {...getTabPanelProps(TAB_PREFIX, tab.id)} tabIndex={-1}>
      <WallShownContext.Provider value={shown}>
        <PaneTree node={tab.root} ctx={ctx} />
      </WallShownContext.Provider>
    </div>
  );
}

/** Before the daemon has a layout for this workspace: one way on. */
function NoPanes({ workspaceId, onStart }: { workspaceId: string; onStart: (p: ReturnType<typeof useAgentChoices>[number]) => void }) {
  const agents = useAgentChoices();
  const last = useLastAgent(workspaceId);
  const first = agents.find((p) => p.id === last) ?? agents[0];
  return (
    <div className="na-ws__none">
      <EmptyState
        illustration="agents"
        title="No agents here yet"
        description="Agents you start in this workspace run side by side in panes."
        actions={
          first && (
            <Button leadingIcon={<PlusIcon />} onClick={() => onStart(first)}>
              Start {first.name}
            </Button>
          )
        }
      />
    </div>
  );
}
