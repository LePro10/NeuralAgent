// The sessions of one workspace, as one object that only changes when one of them does (R19,
// lane I): a workspace (and every wall of it, kept ones behind included) no longer re-renders for
// an agent of another workspace.
// The hook is `useWorkspaceSessions` in useWorkspace.ts.
import type { Session } from "@neuralagent/protocol";

export type Sessions = Record<string, Session | undefined>;

/** `all` narrowed to `workspaceId`; `last` again when nothing of it changed (pure, tested). */
export function pickSessions(all: Sessions | undefined, workspaceId: string, last: Sessions | undefined): Sessions | undefined {
  if (!all) return undefined;
  const next: Sessions = {};
  let n = 0;
  let same = !!last;
  for (const id in all) {
    const s = all[id];
    if (!s || s.workspace_id !== workspaceId) continue;
    next[id] = s;
    n++;
    if (same && last![id] !== s) same = false;
  }
  if (same && Object.keys(last!).length === n) return last;
  return next;
}
