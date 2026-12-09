// Which agent a new pane offers first (the launcher in an empty pane and the toolbar's "New agent"
// use the same list). Pure, so it is unit-tested.

interface ProfileLike {
  id: string;
}
interface SessionLike {
  profile_id: string;
  workspace_id: string;
  started_at: number;
}

/** The profile of the agent started last: in this workspace, else anywhere. */
export function lastUsedProfile(sessions: Record<string, SessionLike | undefined> | undefined, workspaceId: string): string | undefined {
  let here: SessionLike | undefined;
  let any: SessionLike | undefined;
  for (const s of Object.values(sessions ?? {})) {
    if (!s) continue;
    if (!any || s.started_at > any.started_at) any = s;
    if (s.workspace_id === workspaceId && (!here || s.started_at > here.started_at)) here = s;
  }
  return (here ?? any)?.profile_id;
}

/** The startable agents with the last used one first (the obvious default); the rest keep their order. */
export function orderAgents<P extends ProfileLike>(list: readonly P[], last: string | undefined): P[] {
  const i = last ? list.findIndex((p) => p.id === last) : -1;
  return i <= 0 ? [...list] : [list[i]!, ...list.slice(0, i), ...list.slice(i + 1)];
}
