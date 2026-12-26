// What you can do with one pane, in one place: the pane header's "…" menu. Closing a running
// agent asks first (the workspace's dialog, useWorkspace.ts), wherever the close comes from.
import { toast } from "@neuralagent/ui";
import type { PaneContent, Profile, Session } from "@neuralagent/protocol";
import {
  ArrowClockwiseIcon,
  ArrowTriangleBranchIcon,
  ArrowsCompressIcon,
  ArrowsExpandIcon,
  BubbleLeftIcon,
  DocTextIcon,
  GlobeIcon,
  PencilIcon,
  StopFillIcon,
  TerminalIcon,
  XmarkIcon,
  type MenuEntry,
} from "fluid-goo";
import type { DaemonClient } from "@neuralagent/protocol";
import { useDaemon } from "../../lib/store";
import { showTerminalText } from "../TerminalText";
import { setAgentChat, useAgentChat } from "./ClaudeViewSwitch";
import { shortcut } from "./keys";
import type { PaneActions } from "./useWorkspace";

/** The session shown in a pane, its profile, and whether it is shown as the Claude chat. */
export function usePaneSession(content: PaneContent | undefined) {
  const sid = content?.kind === "terminal" ? content.session : null;
  const session: Session | undefined = useDaemon((c) => (sid ? c.state?.sessions[sid] : undefined));
  const profile: Profile | undefined = useDaemon((c) => (session ? c.state?.profiles.find((p) => p.id === session.profile_id) : undefined));
  const chat = useAgentChat(sid);
  const isClaude = profile?.engine === "claude";
  return { sid, session, profile, isClaude, claudeView: isClaude && chat };
}

/** A short label for a pane: the agent's title, the preview's host, "Files" or "New agent". */
export function paneTitle(content: PaneContent | undefined, session: Session | undefined): string {
  if (session) return session.title;
  if (content?.kind === "browser") {
    try {
      return new URL(content.url).host || "Preview";
    } catch {
      return "Preview";
    }
  }
  if (content?.kind === "files") return "Files";
  return "New agent";
}

/** A window and its panes. (Four squares are the Agents page.) */
// fluid-goo gap: no symbols for a window's layout, only three columns.
const paneIcon = (lines: string) => () => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="4.5" width="18" height="15" rx="3.5" />
    <path d={lines} />
  </svg>
);
export const LayoutIcon = paneIcon("M12 4.5v15M12 12h9");
export const SplitRightIcon = paneIcon("M12 4.5v15");
export const SplitDownIcon = paneIcon("M3 12h18");
export const EvenIcon = paneIcon("M9 4.5v15M15 4.5v15");
/** So many panes, as they would stand (lib/layout.ts `gridOf`). */
export function GridIcon({ n }: { n: number }) {
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const gap = n > 9 ? 1.6 : 2;
  const h = (16 - gap * (rows - 1)) / rows;
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const row = Math.floor(i / cols);
        const inRow = Math.min(cols, n - row * cols);
        const w = (20 - gap * (inRow - 1)) / inRow;
        return <rect key={i} x={2 + (i % cols) * (w + gap)} y={4 + row * (h + gap)} width={w} height={h} rx={n > 4 ? 1 : 1.6} />;
      })}
    </svg>
  );
}

export function paneMenu({ client, session, sid, isClaude, claudeView, zoomed, actions, compact, shown, onRename, onChanges }: {
  client: DaemonClient;
  session: Session | undefined;
  sid: string | null;
  isClaude: boolean;
  claudeView: boolean;
  zoomed: boolean;
  actions: PaneActions;
  /** The header has no room for its own buttons: they are in here. */
  compact: boolean;
  /** What the header shows as buttons (the menu leaves those out, so it stays short enough never to scroll). */
  shown?: { split: boolean; zoom: boolean };
  onRename: () => void;
  onChanges: () => void;
}): MenuEntry[] {
  const fail = (e: Error) => toast.error(e.message);
  const items: MenuEntry[] = [];
  const group = (...entries: (MenuEntry | false | null | undefined | "")[]) => {
    const list = entries.filter((e): e is MenuEntry => !!e);
    if (!list.length) return;
    if (items.length) items.push({ separator: true });
    items.push(...list);
  };
  group(
    session && { label: "Rename", icon: <PencilIcon />, onSelect: onRename },
    compact && isClaude && sid && { label: claudeView ? "Show as terminal" : "Show as chat", icon: claudeView ? <TerminalIcon /> : <BubbleLeftIcon />, onSelect: () => setAgentChat(sid, !claudeView) },
    sid && !claudeView && { label: "Select and copy text", icon: <DocTextIcon />, onSelect: () => showTerminalText(sid) },
    session?.preview_url && { label: `Open ${session.preview_url.replace(/^https?:\/\//, "")}`, icon: <GlobeIcon />, onSelect: () => actions.preview(session.preview_url!) },
    session?.worktree && { label: `Review changes on ${session.worktree.branch}`, icon: <ArrowTriangleBranchIcon />, onSelect: onChanges },
  );
  group(
    session && { label: "Restart", icon: <ArrowClockwiseIcon />, onSelect: () => void client.req({ m: "session_restart", p: { id: session.id } }).catch(fail) },
    session?.alive && { label: "Stop", icon: <StopFillIcon />, onSelect: () => void client.req({ m: "session_stop", p: { id: session.id } }).catch(fail) },
  );
  group(
    !shown?.split && { label: "Split right", icon: <SplitRightIcon />, shortcut: shortcut("splitRight"), onSelect: () => actions.split("row") },
    !shown?.split && { label: "Split down", icon: <SplitDownIcon />, shortcut: shortcut("splitDown"), onSelect: () => actions.split("column") },
    !shown?.zoom && { label: zoomed ? "Restore size" : "Zoom", icon: zoomed ? <ArrowsCompressIcon /> : <ArrowsExpandIcon />, shortcut: shortcut("zoom"), onSelect: actions.zoom },
  );
  group({ label: session?.alive ? "Stop and close" : "Close", icon: <XmarkIcon />, danger: true, shortcut: shortcut("close"), onSelect: actions.close });
  return items;
}
