// "Done" means finished and not looked at yet (D97). A desktop pane that shows a finished agent
// counts as looked at once it was on screen in the window you are using for a moment: its tab is
// in front, the window is visible and has the focus, for SEEN_AFTER ms without a break. Then the
// workspace sends `session_seen` once, and the daemon turns the agent to idle ("Ready") for every
// device. Pure, so the timing is unit-tested; useSeen.ts wires it to the DOM and the daemon.

/** How long a finished agent has to be in view before it counts as seen. */
export const SEEN_AFTER = 1500;

export interface SeenSession {
  id: string;
  status: string;
  status_since: number;
}

/** One "done" moment of one agent: a later run that finishes again is a new one. */
export const seenKey = (s: Pick<SeenSession, "id" | "status_since">) => `${s.id}:${s.status_since}`;

/**
 * The finished agents that are being looked at right now: done, in view, in the window you use,
 * and not sent before.
 */
export function lookedAt(sessions: readonly SeenSession[], inView: ReadonlySet<string>, windowActive: boolean, sent: ReadonlySet<string>): SeenSession[] {
  if (!windowActive) return [];
  return sessions.filter((s) => s.status === "done" && inView.has(s.id) && !sent.has(seenKey(s)));
}

/** Since when each one has been looked at without a break: kept ones keep their start, new ones start `now`, the rest drop out. */
export function track(since: ReadonlyMap<string, number>, keys: readonly string[], now: number): Map<string, number> {
  return new Map(keys.map((k) => [k, since.get(k) ?? now]));
}

/** Which ones are due now, and how long until the next one is (null: nothing waits). */
export function due(since: ReadonlyMap<string, number>, now: number, after = SEEN_AFTER): { due: string[]; wait: number | null } {
  const out: string[] = [];
  let wait: number | null = null;
  for (const [k, t] of since) {
    const left = t + after - now;
    if (left <= 0) out.push(k);
    else wait = wait === null ? left : Math.min(wait, left);
  }
  return { due: out, wait };
}

/** The session id of a key. */
export const idOfKey = (key: string) => key.slice(0, key.lastIndexOf(":"));
