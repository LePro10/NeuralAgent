// Who wants you, and what a navigation row says about it (D96). Pure, so it is unit-tested;
// the sidebar and the toolbar's "needs you" capsule only render it.
//
// One rule decides "wants you" everywhere: `sectionOf` in lib/inbox.ts (waiting for an answer,
// or failed). "Needs you" (orange) never includes a failure (red): one word, one number, everywhere.
// The Agents row counts who waits for you; the capsule counts the ones you cannot see.
import type { AgentStatus, DaemonClient, Session, Workspace, WorkspaceLayout } from "@neuralagent/protocol";
import { buildInbox } from "../../lib/inbox.ts";
import { activeTab, inUse, panes } from "../../lib/layout.ts";
import { twinNumbers } from "../workspace/twins.ts";

type State = NonNullable<DaemonClient["state"]>;

/** Prefix of an agent's row value in the sidebar (a workspace's row is its bare id). */
export const AGENT_ROW = "agent:";

/** The one mark a workspace row carries: its most urgent state, in the library's vocabulary. */
export type RowMark = "needs" | "failed" | "working" | "done";

/**
 * Needs you > failed > working > done. `open`: the workspace is on screen, so a finished agent
 * has been looked at and says nothing ("done" only while not looked at).
 */
export function rowMark(sessions: Session[], open: boolean): RowMark | undefined {
  const has = (...list: AgentStatus[]) => sessions.some((s) => list.includes(s.status) && (s.alive || s.status === "error"));
  if (has("waiting")) return "needs";
  if (has("error")) return "failed";
  // (An agent that starts up does not work yet: its ring would come and go before the first message.)
  if (has("working")) return "working";
  if (!open && sessions.some((s) => s.status === "done")) return "done";
  return undefined;
}

/** What a message about an agent is about: its row in the sidebar, else its workspace's, else the capsule. */
export function rowOnScreen(session: string, workspace: string | undefined): Element | null {
  const rows = [...document.querySelectorAll(".na-side__nav [data-value]")].filter((e) => !e.closest("[inert]") && e.getClientRects().length > 0);
  const row = (value: string) => rows.find((e) => e.getAttribute("data-value") === value);
  return row(AGENT_ROW + session) ?? (workspace ? row(workspace) : undefined) ?? document.querySelector(".na-needs");
}

/** Pinned first, then the order the person gave them. */
export const sortWorkspaces = (list: Workspace[] | undefined): Workspace[] => [...(list ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order);

/** One agent's row under its workspace: what it is called, how it is, whether its pane has the keyboard. */
export interface AgentRow {
  id: string;
  title: string;
  profile: string;
  mark: RowMark | undefined;
  /** Its number when an earlier agent of the workspace has the same name (twins.ts). */
  nth?: number;
}

/** The order agents are numbered in: a new one gets the next number, and moving a pane changes none. */
export const byStart = <T extends Pick<Session, "started_at">>(list: T[]): T[] => [...list].sort((a, b) => a.started_at - b.started_at);

/**
 * The agents of a workspace in the order of their numbers (tab by tab, pane by pane: ⌘1 … ⌘9), then any without a pane.
 * `seen`: agents on screen; a finished one there has been looked at and says nothing.
 */
export function agentRows(layout: WorkspaceLayout | undefined, sessions: Session[], seen: ReadonlySet<string>): AgentRow[] {
  const order = new Map<string, number>();
  for (const t of layout?.tabs ?? []) for (const p of panes(t.root)) if (p.content.kind === "terminal") order.set(p.content.session, order.size);
  const at = (s: Session) => order.get(s.id) ?? Infinity;
  const rows = sessions
    .filter((s) => order.has(s.id) || s.alive)
    .sort((a, b) => (at(a) === at(b) ? a.started_at - b.started_at : at(a) - at(b)))
    .map((s) => ({ id: s.id, title: s.title, profile: s.profile_id, mark: rowMark([s], seen.has(s.id)) }));
  const nth = twinNumbers(byStart(sessions.filter((s) => rows.some((r) => r.id === s.id))).map((s) => s.id), (id) => rows.find((r) => r.id === id)?.title);
  return rows.map((r) => ({ ...r, nth: nth.get(r.id) }));
}

const NONE: ReadonlySet<string> = new Set();

/** Session id -> its number among the agents of its workspace with the same name (the second and later). */
export function agentNumbers(state: { sessions: Record<string, Session | undefined>; layouts: Record<string, WorkspaceLayout | undefined> } | null | undefined): Map<string, number> {
  const by = new Map<string, Session[]>();
  for (const s of Object.values(state?.sessions ?? {})) if (s) by.set(s.workspace_id, [...(by.get(s.workspace_id) ?? []), s]);
  const out = new Map<string, number>();
  for (const [w, list] of by) for (const r of agentRows(state?.layouts[w], list, NONE)) if (r.nth) out.set(r.id, r.nth);
  return out;
}

/** The agent whose pane has the keyboard in this workspace (the sidebar's selected row). */
export function focusedAgent(layout: WorkspaceLayout | undefined): string | undefined {
  const tab = layout && activeTab(layout);
  const pane = tab && panes(tab.root).find((p) => p.id === inUse(tab));
  return pane?.content.kind === "terminal" ? pane.content.session : undefined;
}

/** Sessions whose pane is on screen: the front tab of the shown workspace (a zoomed pane hides its neighbours). */
export function visibleSessions(layout: WorkspaceLayout | undefined): Set<string> {
  const tab = layout && activeTab(layout);
  if (!tab) return new Set();
  const shown = panes(tab.root).filter((p) => !tab.zoomed || p.id === tab.zoomed);
  return new Set(shown.flatMap((p) => (p.content.kind === "terminal" ? [p.content.session] : [])));
}

/** A failure counts once: the same failure (same agent, same moment) is not raised again after it was seen. */
export const failureKey = (s: Session) => `${s.id}:${s.status_since}`;

export interface Attention {
  /** Every agent that waits for you, and every failure not looked at yet, on screen or not (the Agents row). */
  waiting: number;
  broken: number;
  /** Agents that want you (waiting or failed), most urgent first: who waits longest, then failures. */
  all: Session[];
  /** The ones ⌘J goes through: all, less the failures already looked at. */
  walk: Session[];
  /** The ones you cannot see right now; the capsule shows while this is not empty. */
  away: Session[];
  needs: number;
  failed: number;
}

/**
 * `shown`: the workspace on screen (undefined on a page). `inFront`: the Agents page is open, which
 * lists every agent that wants you, so nothing is "away". `seenFailures`: failures already looked at.
 */
export function attention(state: State | null | undefined, shown: string | undefined, opts: { inFront?: boolean; seenFailures?: ReadonlySet<string> } = {}): Attention {
  const wants = buildInbox(state?.sessions, state?.profiles).needs.map((i) => i.s);
  const all = [...wants.filter((s) => s.status !== "error"), ...wants.filter((s) => s.status === "error")];
  const visible = shown ? visibleSessions(state?.layouts[shown]) : new Set<string>();
  const walk = all.filter((s) => !(s.status === "error" && opts.seenFailures?.has(failureKey(s))));
  const away = opts.inFront ? [] : walk.filter((s) => !visible.has(s.id));
  const waiting = all.filter((s) => s.status !== "error").length;
  const broken = walk.length - waiting;
  return { waiting, broken, all, walk, away, needs: away.filter((s) => s.status !== "error").length, failed: away.filter((s) => s.status === "error").length };
}

/**
 * The agent ⌘J and the capsule go to: of all who want you (`all`, most urgent first) the one after the agent one is
 * with (`here`), from the end back to the start; from anywhere else the most urgent. `before`: who wanted you at the
 * last jump, so an agent that was answered meanwhile still says where in the list one was.
 */
export function nextWanting(all: Session[], here: string | undefined, before: readonly string[] = []): Session | undefined {
  const ids = here && all.some((s) => s.id === here) ? all.map((s) => s.id) : before;
  const after = here && ids.includes(here) ? ids.slice(ids.indexOf(here) + 1) : [];
  return after.flatMap((id) => all.find((s) => s.id === id) ?? [])[0] ?? all.find((s) => s.id !== here);
}

/** "2 need you", "1 failed", "1 needs you · 2 failed". */
export function attentionLabel(needs: number, failed: number): string {
  const n = needs > 0 ? `${needs} ${needs === 1 ? "needs" : "need"} you` : "";
  const f = failed > 0 ? `${failed} failed` : "";
  return [n, f].filter(Boolean).join(" · ");
}

/**
 * A workspace moved one step up or down among its neighbours of the same kind (pinned or not):
 * the `workspace_update` patches that make the order so. Empty when it is already at the end.
 */
export function moveWorkspace(sorted: Workspace[], id: string, by: -1 | 1): { id: string; order: number }[] {
  const at = sorted.findIndex((w) => w.id === id);
  const other = sorted[at + by];
  if (at < 0 || !other || other.pinned !== sorted[at]!.pinned) return [];
  const next = [...sorted];
  [next[at], next[at + by]] = [next[at + by]!, next[at]!];
  return next.flatMap((w, order) => (w.order === order ? [] : [{ id: w.id, order }]));
}

export const canMove = (sorted: Workspace[], id: string, by: -1 | 1): boolean => {
  const at = sorted.findIndex((w) => w.id === id);
  return at >= 0 && !!sorted[at + by] && sorted[at + by]!.pinned === sorted[at]!.pinned;
};
