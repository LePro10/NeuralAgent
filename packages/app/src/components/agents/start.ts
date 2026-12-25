// One tap to start an agent (NewAgentMenu.tsx, StartRows.tsx): what was used last comes first.
// Pure, so it is unit-tested (start.test.ts).

export interface Last {
  project?: string;
  profile?: string;
  /** The last agent started in each project. */
  by?: Record<string, string>;
}

const KEY = "neuralagent.newAgent";

export function readLast(): Last {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Last;
  } catch {
    return {};
  }
}

export function writeLast(project: string, profile: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ project, profile, by: { ...readLast().by, [project]: profile } }));
  } catch {
    // private mode
  }
}

/**
 * For the short "Start an agent" rows only: the last one used first, then the agents, the plain
 * terminal last. Menus and launchers keep one fixed order (workspace/agents.ts `orderAgents`).
 */
export function lastFirst<T extends { id: string; engine: string }>(list: T[], last: string | undefined): T[] {
  const rank = (p: T) => (p.id === last ? 0 : p.engine === "shell" ? 2 : 1);
  return list.map((p, i) => [p, i] as const).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(([p]) => p);
}

/** The agent a one-tap start in `project` uses: the last one there, else the last anywhere. */
export function agentFor<T extends { id: string; engine: string }>(list: T[], project: string, last: Last): T | undefined {
  const by = last.by?.[project];
  return list.find((p) => p.id === by) ?? lastFirst(list, last.profile)[0];
}

/** The projects to offer a start in: the last used one, then by their agents' latest start, then as listed. */
export function recentProjects<W extends { id: string }>(workspaces: W[], sessions: { workspace_id: string; started_at: number }[], last: Last, n: number): W[] {
  const seen = new Map<string, number>();
  // By when agents were started, not by their status: a row must not move under the finger
  // while its agents work.
  for (const s of sessions) seen.set(s.workspace_id, Math.max(s.started_at, seen.get(s.workspace_id) ?? 0));
  const at = (w: W) => (w.id === last.project ? Infinity : (seen.get(w.id) ?? 0));
  return workspaces.map((w, i) => [w, i] as const).sort(([a, i], [b, j]) => at(b) - at(a) || i - j).slice(0, n).map(([w]) => w);
}
