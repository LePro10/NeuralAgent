// The workspaces of the window (R19): the one in front and the ones visited last, kept mounted
// behind it like kept tabs (keptTabs.ts decides which tabs of which workspaces, within one budget
// of agents, tabs and workspaces). Switching back to a kept workspace shows it exactly as it was:
// no chat or terminal is built again, no light pours in again, nothing in it moves. Rendered in
// the sidebar's order, so a switch never moves a workspace in the DOM (that would reload a preview
// or a terminal canvas). While a page (Agents, Usage…) is on screen they all wait behind it.
import type { Workspace, WorkspaceLayout } from "@neuralagent/protocol";
import { useMemo, useRef } from "react";
import { activeTab } from "../../lib/layout";
import { useDaemon } from "../../lib/store";
import { WorkspaceView } from "../WorkspaceView";
import { keptViews, visit, type View } from "./keptTabs";
import { sessionsOf } from "./useWorkspace";
import { WEBGL_MAX } from "./webglBudget";

/** At most this many tabs mounted in the whole window, in at most this many workspaces. */
const KEEP_TABS = 6;
const KEEP_WORKSPACES = 3;

export function KeptWorkspaces({ front, workspaces }: { front: string | null; workspaces: readonly Workspace[] }) {
  const layouts = useDaemon((c) => c.state?.layouts);
  const recent = useRef<View[]>([]);
  const kept = useMemo(() => {
    const layoutOf = (ws: string): WorkspaceLayout | undefined => layouts?.[ws];
    const shows = (ws: string | null): View | null => {
      const t = ws ? layoutOf(ws) && activeTab(layoutOf(ws)!) : undefined;
      return ws && t ? { ws, tab: t.id } : null;
    };
    const now = shows(front);
    recent.current = visit(recent.current, now);
    const info = (ws: string) => {
      const l = layoutOf(ws);
      const t = l && activeTab(l);
      return l && t ? { tabs: l.tabs.map((x) => x.id), active: t.id } : undefined;
    };
    const terminals = (v: View) => {
      const t = layoutOf(v.ws)?.tabs.find((x) => x.id === v.tab);
      return t ? sessionsOf(t).length : 0;
    };
    const views = keptViews(now, recent.current, info, terminals, { terminals: WEBGL_MAX, tabs: KEEP_TABS, workspaces: KEEP_WORKSPACES });
    const byWs = new Map<string, string[]>();
    for (const v of views) byWs.set(v.ws, [...(byWs.get(v.ws) ?? []), v.tab]);
    return { byWs, shared: views.length > 1 };
  }, [front, layouts]);

  // The front workspace before the daemon has its layout (a new one): mounted anyway, it says so.
  const mounted = workspaces.filter((w) => w.id === front || kept.byWs.has(w.id));
  return (
    <>
      {mounted.map((w) => (
        <WorkspaceView key={w.id} workspaceId={w.id} front={w.id === front} keep={kept.byWs.get(w.id)?.join(" ")} shared={kept.shared} />
      ))}
    </>
  );
}
