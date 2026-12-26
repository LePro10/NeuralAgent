// The run island over an agent's screen on the phone (AgentScreen.tsx): what it says, and when it is there.
import type { Session } from "@neuralagent/protocol";
import type { RunState } from "fluid-goo";

type Run = Pick<Session, "status" | "alive">;

/** What there is to say about the run; null: nothing. */
export function runOf(s: Run | undefined): RunState | null {
  if (!s) return null;
  if (s.status === "error") return "error";
  if (!s.alive) return null;
  if (s.status === "waiting") return "paused";
  return s.status === "working" || s.status === "starting" ? "running" : null;
}

/**
 * A chat says it in its message field and its cards (`says`), so the island stays away while its agent lives.
 * Not when it has failed: the screen's edge is red only for a moment, and not at all with the light off. The
 * island stays, with the reason and Restart. `covered`: a layer of the chat has the bar.
 */
export const islandShown = (s: Run | undefined, { says, covered }: { says: boolean; covered: boolean }): boolean => {
  const run = runOf(s);
  return run !== null && !covered && (run === "error" || !(says && s?.alive));
};
