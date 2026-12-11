// The workspace (D96, the heart of the desktop app): its bar in the window toolbar (tabs and the
// few actions used all the time, workspace/WorkspaceBar.tsx) and the wall of panes of the tab in
// front (PaneTree.tsx → Pane.tsx), 1 to 16 agents side by side. Data and edits live in
// workspace/useWorkspace.ts; the layout tree in lib/layout.ts. Phones never mount this: they show
// one agent per screen (components/phone).
//
// Keys (workspace/keys.ts), in the capture phase so they win over a focused terminal:
//   ⌘N new agent · ⌘T new tab · ⌘W close pane · ⌘D split right · ⌘\ split down · ⌘↩ zoom
//   ⌘1…9 pane · ⌘[ ⌘] tabs
import { Button, Dialog, EmptyState, PlusIcon, PromptDialog, getTabPanelProps } from "fluid-goo";
import type { LayoutNode, Session, Tab } from "@neuralagent/protocol";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { order as orderOf, panes } from "../lib/layout";
import { InToolbar } from "../lib/shellSlots";
import { useSettling } from "./desktop/settling";
import { visibleSessions } from "./desktop/attention";
import { useAgentChoices } from "./EmptyPane";
import { PaneTree, type TreeCtx } from "./PaneTree";
import { isAppShortcut } from "./TerminalView";
import { keptTabs, visit } from "./workspace/keptTabs";
import { NewTabDialog } from "./workspace/NewTab";
import { DragGhost } from "./workspace/PaneDrag";
import { useSeen } from "./workspace/useSeen";
import { twinNumbers } from "./workspace/twins";
import { sessionsOf, useWorkspace, type Ask } from "./workspace/useWorkspace";
import { TAB_PREFIX, WorkspaceBar } from "./workspace/WorkspaceBar";

/** WebGL contexts are limited per page; above this many mounted terminals they draw with the DOM renderer. */
const WEBGL_MAX = 12;
/** Tabs kept mounted (the one in front included), so switching back to one shows it at once. */
const KEEP_TABS = 4;

export function WorkspaceView({ workspaceId }: { workspaceId: string }) {
  const wall = useRef<HTMLDivElement>(null);
  const api = useWorkspace(workspaceId, wall);
  const { client, layout, tab, sessions, ops, actionsFor, onSizes } = api;

  // "Done" turns to "Ready" once a finished agent was on screen for a moment (D97).
  const inView = useMemo(() => visibleSessions(layout), [layout]);
  useSeen(client, sessions, inView);

  // The tabs visited last stay mounted behind the one in front (R3): switching back to one shows
  // it as it was, without building its chats and terminals again (that cost 150-300 ms frames).
  // Newest first, as many as fit WEBGL_MAX terminals together, at most KEEP_TABS.
  const recent = useRef<string[]>([]);
  const kept = useMemo(() => {
    if (!layout || !tab) return [];
    const ids = layout.tabs.map((t) => t.id);
    recent.current = visit(recent.current, tab.id, ids);
    const byId = new Map(layout.tabs.map((t) => [t.id, t]));
    const keep = keptTabs(ids, tab.id, recent.current, (id) => (byId.get(id) ? sessionsOf(byId.get(id)!).length : 0), WEBGL_MAX, KEEP_TABS);
    return layout.tabs.filter((t) => keep.includes(t.id));
  }, [layout, tab]);
  // One tab alone may have more terminals than WebGL allows (a zoomed tab shows one).
  const webglFor = (t: Tab) => kept.length > 1 || (t.zoomed ? 1 : sessionsOf(t).length) <= WEBGL_MAX;
  const order = useMemo(() => (tab ? orderOf(tab) : []), [tab]);
  // A tab switch, a split, a zoom or new sizes resize the panes' scrollers: no scrollbar flashes (R12).
  useSettling(null, tab ? `${tab.id}|${tab.zoomed ?? ""}|${shapeOf(tab.root)}` : "");

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (!tab || !isAppShortcut(e)) return;
    const a = actionsFor(tab.focused);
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
    const f = digit ? (nth ? () => actionsFor(nth).focus() : null) : run[e.code];
    if (!f) return;
    e.preventDefault();
    e.stopPropagation();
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
    <div className="na-ws">
      <InToolbar>
        <WorkspaceBar workspaceId={workspaceId} api={api} />
      </InToolbar>
      {layout && tab ? (
        <div className="na-ws__walls">
          {kept.map((t) => (
            <TabWall
              key={t.id}
              tab={t}
              front={t.id === tab.id}
              wall={t.id === tab.id ? wall : undefined}
              workspaceId={workspaceId}
              sessions={sessions}
              webgl={webglFor(t)}
              actionsFor={actionsFor}
              onSizes={onSizes}
            />
          ))}
        </div>
      ) : (
        <NoPanes workspaceId={workspaceId} onStart={(p) => void ops.startAgent(p)} />
      )}
      <DragGhost />
      <NewTabDialog open={api.ask?.kind === "new-tab"} workspaceId={workspaceId} onClose={close} onStart={(s) => void ops.openTab(s)} />
      <Dialog
        open={api.ask?.kind === "close-pane" || api.ask?.kind === "close-tab"}
        onOpenChange={(o) => !o && close()}
        size="sm"
        title={asked?.kind === "close-tab" ? `Close ${asked.tab.title}?` : asked?.kind === "close-pane" ? `Stop ${asked.title}?` : ""}
        description={
          asked?.kind === "close-tab"
            ? `${asked.live === 1 ? "1 running agent stops" : `${asked.live} running agents stop`}.`
            : "The agent stops and its pane closes."
        }
        actions={[{ label: "Cancel" }, { label: "Stop and close", variant: "destructive", onClick: api.answer }]}
      />
      <PromptDialog
        open={api.ask?.kind === "rename-tab"}
        onOpenChange={(o) => !o && close()}
        title="Rename the tab"
        label="Name"
        defaultValue={asked?.kind === "rename-tab" ? asked.tab.title : ""}
        selectOnOpen
        confirmLabel="Rename"
        onSubmit={(name) => {
          if (asked?.kind === "rename-tab" && name !== asked.tab.title) return ops.setTabTitle(asked.tab.id, name);
        }}
      />
    </div>
  );
}

/**
 * The wall of one tab. Behind the tab in front it stays mounted, unseen and unfocusable
 * (workspace.css `.na-ws__wall[data-behind]`), with no pane focused (no terminal takes the keys).
 */
function TabWall({ tab, front, wall, workspaceId, sessions, webgl, actionsFor, onSizes }: {
  tab: Tab;
  front: boolean;
  wall: RefObject<HTMLDivElement | null> | undefined;
  workspaceId: string;
  sessions: Record<string, Session | undefined> | undefined;
  webgl: boolean;
  actionsFor: TreeCtx["actions"];
  onSizes: TreeCtx["onSizes"];
}) {
  // Two agents with the same name: their headers number them (as a string first, so a status
  // change of an agent does not hand the wall a new context).
  const names = useMemo(() => {
    const title = new Map(panes(tab.root).map((p) => [p.id, p.content.kind === "terminal" ? sessions?.[p.content.session]?.title : undefined]));
    return JSON.stringify([...twinNumbers(orderOf(tab), (id) => title.get(id))]);
  }, [tab, sessions]);
  const ctx = useMemo<TreeCtx>(() => {
    const twins = new Map<string, number>(JSON.parse(names || "[]"));
    return { workspaceId, focused: front ? tab.focused : "", zoomed: tab.zoomed, webgl, order: orderOf(tab), twins, actions: actionsFor, onSizes };
  }, [tab, front, workspaceId, webgl, actionsFor, onSizes, names]);
  return (
    <div ref={wall} className="na-ws__wall" data-behind={!front || undefined} inert={!front} {...getTabPanelProps(TAB_PREFIX, tab.id)} tabIndex={-1}>
      <PaneTree node={tab.root} ctx={ctx} />
    </div>
  );
}

/** The tree's panes and split sizes, without their content: what changes the panes' boxes. */
function shapeOf(n: LayoutNode): string {
  return n.type === "pane" ? n.id : `${n.dir}(${n.sizes.map((x) => x.toFixed(3)).join(",")}:${n.children.map(shapeOf).join(",")})`;
}

/** Before the daemon has a layout for this workspace: one way on. */
function NoPanes({ workspaceId, onStart }: { workspaceId: string; onStart: (p: ReturnType<typeof useAgentChoices>[number]) => void }) {
  const agents = useAgentChoices(workspaceId);
  const first = agents[0];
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
