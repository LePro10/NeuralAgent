// Cmd+Q on the Mac stops every agent (D93). Whether this window asks first, and what it says then
// (components/QuitDialog.tsx; the shell's half is apps/desktop/src-tauri/src/quit.rs).
import type { Profile, Session } from "@neuralagent/protocol";
import { create } from "zustand";

const KEY = "na:quit-asks";

function stored(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

/** Settings → System → "Ask before quitting". This app's own choice, so it lives here and not with the service. */
export const useQuitAsks = create<{ on: boolean }>()(() => ({ on: stored() }));

export function setQuitAsks(on: boolean) {
  useQuitAsks.setState({ on });
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {}
}

/** The agents that a quit would stop in the middle: they work, or wait for an answer. Not shells, not installs. */
export function stoppedByQuit(state: { sessions: Record<string, Session>; profiles: Pick<Profile, "id" | "engine">[] } | null): Session[] {
  if (!state) return [];
  const engine = (id: string) => state.profiles.find((p) => p.id === id)?.engine ?? "shell";
  return Object.values(state.sessions)
    .filter((s) => s.alive && (s.status === "working" || s.status === "waiting") && engine(s.profile_id) !== "shell" && !s.profile_id.startsWith("install:"))
    .sort((a, b) => Number(b.status === "waiting") - Number(a.status === "waiting") || a.started_at - b.started_at);
}

/** What happens without a question, or null when it has to be asked. Not connected yet: nobody knows what runs, so it goes on. */
export function quitAtOnce(state: object | null, agents: number, asks: boolean): "stop" | "keep" | null {
  if (!asks) return "stop";
  if (!state) return "keep";
  return agents ? null : "stop";
}

/** So many agents are named; one more than that is named too, instead of "and 1 more". */
const NAMED = 4;

export interface QuitQuestion {
  title: string;
  agents: { id: string; name: string; waits: boolean }[];
  more: number;
}

export function quitQuestion(agents: Pick<Session, "id" | "title" | "status">[]): QuitQuestion {
  const shown = agents.length <= NAMED + 1 ? agents : agents.slice(0, NAMED);
  return {
    title: `Quit and stop ${agents.length === 1 ? "1 agent" : `${agents.length} agents`}?`,
    agents: shown.map((s) => ({ id: s.id, name: s.title, waits: s.status === "waiting" })),
    more: agents.length - shown.length,
  };
}
