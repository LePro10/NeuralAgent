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
import { useEffect, useMemo, useRef } from "react";
import { order as orderOf, panes } from "../lib/layout";
import { InToolbar } from "../lib/shellSlots";
import { visibleSessions } from "./desktop/attention";
import { useAgentChoices } from "./EmptyPane";
import { PaneTree, type TreeCtx } from "./PaneTree";
import { isAppShortcut } from "./TerminalView";
import { DragGhost } from "./workspace/PaneDrag";
import { useSeen } from "./workspace/useSeen";
import { twinNumbers } from "./workspace/twins";
import { sessionsOf, useWorkspace, type Ask } from "./workspace/useWorkspace";
import { TAB_PREFIX, WorkspaceBar } from "./workspace/WorkspaceBar";

/** WebGL contexts are limited per page; above this many visible terminals they draw with the DOM renderer. */
const WEBGL_MAX = 12;

export function WorkspaceView({ workspaceId }: { workspaceId: string }) {
  const wall = useRef<HTMLDivElement>(null);
  const api = useWorkspace(workspaceId, wall);
  const { client, layout, tab, sessions, ops, actionsFor, onSizes } = api;

  // "Done" turns to "Ready" once a finished agent was on screen for a moment (D97).
  const inView = useMemo(() => visibleSessions(layout), [layout]);
  useSeen(client, sessions, inView);

  // Two agents with the same name: their headers number them (as a string first, so a status
  // change of an agent does not hand the wall a new context).
  const names = useMemo(() => {
    if (!tab) return "";
    const title = new Map(panes(tab.root).map((p) => [p.id, p.content.kind === "terminal" ? sessions?.[p.content.session]?.title : undefined]));
    return JSON.stringify([...twinNumbers(orderOf(tab), (id) => title.get(id))]);
  }, [tab, sessions]);
  const ctx = useMemo<TreeCtx | null>(() => {
    if (!tab) return null;
    const terminals = tab.zoomed ? 1 : sessionsOf(tab).length;
    const twins = new Map<string, number>(JSON.parse(names || "[]"));
    return { workspaceId, focused: tab.focused, zoomed: tab.zoomed, webgl: terminals <= WEBGL_MAX, order: orderOf(tab), twins, actions: actionsFor, onSizes };
  }, [tab, workspaceId, actionsFor, onSizes, names]);

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (!tab || !ctx || !isAppShortcut(e)) return;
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
    const nth = digit ? ctx.order[Number(digit[1]) - 1] : undefined;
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
      {layout && tab && ctx ? (
        <div ref={wall} className="na-ws__wall" {...getTabPanelProps(TAB_PREFIX, tab.id)} tabIndex={-1}>
          <PaneTree key={tab.id} node={tab.root} ctx={ctx} />
        </div>
      ) : (
        <NoPanes workspaceId={workspaceId} onStart={(p) => void ops.startAgent(p)} />
      )}
      <DragGhost />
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
