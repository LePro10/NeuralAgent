// The desktop's Agents page: the phone's inbox (lib/inbox.ts) laid out for a big screen. Same
// sections and words; "Finished" keeps only what finished and was not looked at yet, the rest
// (ready, ended) goes to a quiet "Other agents" that folds when it is long. A project filter narrows
// everything except "Needs you" and "Failed": with the page open nothing else calls you (the toolbar's capsule
// stays away), so a filter must never hide an agent that waits for you.
// Pure, so it is unit-tested (board.test.ts); the page only renders it.
import type { Workspace } from "@neuralagent/protocol";
import type { Inbox, InboxItem } from "../../lib/inbox.ts";
import { sortWorkspaces } from "../desktop/attention.ts";

export interface Board {
  /** Waiting for your answer: in every project. */
  needs: InboxItem[];
  /** Stopped with an error: in every project. Never counted as "needs you". */
  failed: InboxItem[];
  working: InboxItem[];
  /** Done and not looked at yet (looking at it turns it to "Ready"). */
  finished: InboxItem[];
  /** The quiet rest: ready and ended agents, newest first. */
  others: InboxItem[];
}

const finished = (i: InboxItem) => i.s.alive && i.s.status === "done";

export function boardOf(inbox: Inbox, project?: string): Board {
  const mine = (i: InboxItem) => !project || i.s.workspace_id === project;
  return {
    needs: inbox.needs.filter((i) => i.s.status !== "error"),
    failed: inbox.needs.filter((i) => i.s.status === "error"),
    working: inbox.working.filter(mine),
    finished: inbox.done.filter((i) => mine(i) && finished(i)),
    others: inbox.done.filter((i) => mine(i) && !finished(i)),
  };
}

export interface ProjectChoice {
  id: string;
  name: string;
  /** Agents in it. */
  agents: number;
}

/** The projects that have agents, in the sidebar's order (pinned first). */
export function projectsOf(inbox: Inbox, workspaces: Workspace[] | undefined): ProjectChoice[] {
  const count = new Map<string, number>();
  for (const i of [...inbox.needs, ...inbox.working, ...inbox.done]) count.set(i.s.workspace_id, (count.get(i.s.workspace_id) ?? 0) + 1);
  return sortWorkspaces(workspaces)
    .filter((w) => count.has(w.id))
    .map((w) => ({ id: w.id, name: w.name, agents: count.get(w.id)! }));
}

/** The filter only while its project still has agents (else: all projects). */
export const shownProject = (filter: string | undefined, projects: ProjectChoice[]): string | undefined =>
  filter && projects.some((p) => p.id === filter) ? filter : undefined;

/**
 * A long quiet list folds: the first `keep` rows and "Show N more". Short lists never fold (hiding
 * one or two rows behind a button saves nothing).
 */
export function fold<T>(items: T[], open: boolean, over = 8, keep = 5): { shown: T[]; more: number } {
  if (open || items.length <= over) return { shown: items, more: 0 };
  return { shown: items.slice(0, keep), more: items.length - keep };
}

/**
 * While the mouse rests on the rows that ask, none of them leaves or changes place: an answered one
 * says so where it stands, a new one comes at the end. The next agent's Allow never slides to where
 * the last one was pressed.
 */
export const holdPlaces = (shown: readonly string[], now: readonly string[]): string[] => [...shown, ...now.filter((id) => !shown.includes(id))];
