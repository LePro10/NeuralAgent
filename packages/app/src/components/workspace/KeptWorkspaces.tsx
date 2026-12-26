// The workspaces of the window (R19): the one on the stage, the one being built behind it (stage.ts), the
// ones visited last and the ones a click may ask for next (warm.ts), kept mounted like kept tabs
// (keptTabs.ts decides which tabs of which workspaces, within one budget of agents, tabs and
// workspaces). Switching to a mounted workspace shows it exactly as it was: no chat or terminal is
// built again, no light pours in again, nothing in it moves. Rendered in the sidebar's order, so a
// switch never moves a workspace in the DOM (that would reload a preview or a terminal canvas). While
// a page (Agents, Usage…) is on screen they all wait behind it.
import type { Workspace, WorkspaceLayout } from "@neuralagent/protocol";
import { useDeferredValue, useMemo, useRef } from "react";
import { activeTab, panes } from "../../lib/layout";
import { useClient, useDaemon } from "../../lib/store";
import { WorkspaceView } from "../WorkspaceView";
import { agentShowsChat, useClaudeChat } from "./ClaudeViewSwitch";
import { keptViews, visit, type View } from "./keptTabs";
import type { Place } from "./stageRule";
import { sessionsOf } from "./useWorkspace";
import { useAimed, useIdleCount } from "./warm";
import { WEBGL_MAX } from "./webglBudget";

/** At most this many tabs mounted in the whole window, in at most this many workspaces (and the one the pointer rests on). */
const KEEP_TABS = 6;
const KEEP_WORKSPACES = 3;

const viewOf = (p: Place | null): View | null => (p?.tab ? { ws: p.page, tab: p.tab } : null);

export function KeptWorkspaces({ on, next, workspaces }: { on: Place | null; next: Place | null; workspaces: readonly Workspace[] }) {
  const client = useClient();
  const layouts = useDaemon((c) => c.state?.layouts);
  const appChat = useClaudeChat();
  const recent = useRef<View[]>([]);
  const front = on && workspaces.some((w) => w.id === on.page) ? on.page : null;
  const asked = next ?? on;
  const [now, coming] = [on, asked].map((p) => p && `${p.page} ${p.tab}`);

  // Built between frames, in slices: nobody has asked for it yet.
  const aimed = useDeferredValue(useAimed((a) => a.id));
  const idle = useDeferredValue(useIdleCount(KEEP_WORKSPACES - 1));

  const kept = useMemo(() => {
    const layoutOf = (ws: string): WorkspaceLayout | undefined => layouts?.[ws];
    const shows = (ws: string): View | null => {
      const l = layoutOf(ws);
      const t = l && activeTab(l);
      return t ? { ws, tab: t.id } : null;
    };
    const info = (ws: string) => {
      const l = layoutOf(ws);
      const t = l && activeTab(l);
      return l && t ? { tabs: l.tabs.map((x) => x.id), active: t.id } : undefined;
    };
    const terminals = (v: View) => {
      const t = layoutOf(v.ws)?.tabs.find((x) => x.id === v.tab);
      return t ? sessionsOf(t).length : 0;
    };
    // A plain terminal takes the size of its pane as it mounts, also from the phone that has it in use:
    // only a hand on its way there may do that.
    const quiet = (ws: string) => {
      const l = layoutOf(ws);
      const t = l && activeTab(l);
      const st = client.state;
      return !!t && panes(t.root).every(({ content: c }) => {
        if (c.kind !== "terminal") return c.kind === "empty";
        const s = st?.sessions[c.session];
        return !!s && st?.profiles.find((p) => p.id === s.profile_id)?.engine === "claude" && agentShowsChat(s.id, appChat);
      });
    };
    recent.current = visit(recent.current, viewOf(on));
    const ready = [aimed, ...workspaces.map((w) => w.id).filter(quiet).slice(0, idle + 1)].flatMap((ws) => (ws ? (shows(ws) ?? []) : []));
    const views = keptViews(viewOf(asked), [...recent.current, ...ready], info, terminals, {
      terminals: WEBGL_MAX,
      tabs: KEEP_TABS,
      workspaces: KEEP_WORKSPACES + (aimed && !recent.current.some((v) => v.ws === aimed) ? 1 : 0),
    });
    // What is on the stage stays there, whatever the budget says, until the next place takes it.
    const stage = viewOf(on);
    if (stage && layoutOf(stage.ws)?.tabs.some((t) => t.id === stage.tab) && !views.some((v) => v.ws === stage.ws && v.tab === stage.tab)) views.push(stage);
    const byWs = new Map<string, string[]>();
    for (const v of views) byWs.set(v.ws, [...(byWs.get(v.ws) ?? []), v.tab]);
    return { byWs, shared: views.length > 1 };
    // `now` and `coming` are `on` and `asked` as values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, coming, layouts, aimed, idle, workspaces, client, appChat]);

  // A workspace the daemon has no layout for yet (a new one) is mounted anyway: it says so.
  const mounted = workspaces.filter((w) => w.id === front || kept.byWs.has(w.id));
  return (
    <>
      {mounted.map((w) => (
        <WorkspaceView key={w.id} workspaceId={w.id} front={w.id === front} onTab={w.id === front ? on?.tab : undefined} leaving={w.id === front && !!next} keep={kept.byWs.get(w.id)?.join(" ")} shared={kept.shared} />
      ))}
    </>
  );
}
