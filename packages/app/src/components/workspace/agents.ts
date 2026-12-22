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

const TERMINAL = "shell";

/** The profile of what was started last in this workspace, else of the last agent anywhere (not of a terminal). */
export function lastUsedProfile(sessions: Record<string, SessionLike | undefined> | undefined, workspaceId: string): string | undefined {
  let here: SessionLike | undefined;
  let any: SessionLike | undefined;
  for (const s of Object.values(sessions ?? {})) {
    if (!s) continue;
    if (s.profile_id !== TERMINAL && (!any || s.started_at > any.started_at)) any = s;
    if (s.workspace_id === workspaceId && (!here || s.started_at > here.started_at)) here = s;
  }
  return (here ?? any)?.profile_id;
}

/**
 * What a new pane offers, the obvious choice first: what was used last, then the default agent
 * (Settings → Agents), the others in their order, the terminal last.
 */
export function orderAgents<P extends ProfileLike>(list: readonly P[], last?: string, def?: string): P[] {
  const rank = (p: P) => (p.id === last ? 0 : p.id === def ? 1 : p.id === TERMINAL ? 3 : 2);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

interface ChoiceLike extends ProfileLike {
  name: string;
  engine: string;
  command: string;
  args: readonly string[];
  env?: Record<string, string>;
}

const sameRun = (a: ChoiceLike, b: ChoiceLike) =>
  a.name === b.name && a.engine === b.engine && a.command === b.command && a.args.join("\u0000") === b.args.join("\u0000") && JSON.stringify(a.env ?? {}) === JSON.stringify(b.env ?? {});

/** One entry per agent that would run the same way: a profile identical to an earlier one (name, engine, command, arguments, environment) is left out. */
export function dedupeAgents<P extends ChoiceLike>(list: readonly P[]): P[] {
  return list.filter((p, i) => !list.slice(0, i).some((q) => sameRun(p, q)));
}

const base = (cmd: string) => cmd.split(/[\\/]/).pop() || cmd;

/**
 * A second line for agents that share a name, saying what differs: the command they run, else its
 * arguments, else the profile id. Agents with a name of their own get none.
 */
export function choiceDetails<P extends ChoiceLike>(list: readonly P[]): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  const byName = new Map<string, P[]>();
  for (const p of list) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
  for (const group of byName.values()) {
    if (group.length < 2) continue;
    const commands = new Set(group.map((p) => base(p.command)));
    const args = new Set(group.map((p) => p.args.join(" ")));
    for (const p of group) {
      const line = commands.size > 1 ? [base(p.command), ...p.args].join(" ") : args.size > 1 ? p.args.join(" ") || "no arguments" : p.id;
      out[p.id] = line.length > 40 ? `${line.slice(0, 39)}…` : line;
    }
  }
  return out;
}
