// Home-screen widgets (Android app): a compact snapshot of the agents, handed to the native side
// whenever it changes, so the widgets show the computer's agents with their names and projects.
// While the app is closed the computer's glance (relay FCM, crates/na-daemon/src/glance.rs)
// refreshes the statuses; names and projects stay what this page last handed over.
//
// The letters match the glance: status n needs you, e failed, w working, d done, i ready;
// engine c Claude, o Codex/OpenAI, g Gemini, p OpenCode, x other.
import type { State } from "@neuralagent/protocol";

export interface WidgetAgent {
  id: string;
  /** Title and project, shortened. */
  t: string;
  p: string;
  e: string;
  s: string;
  /** When the status began (s since the epoch). */
  since: number;
}

export interface WidgetLimit {
  e: string;
  w: string;
  pct: number;
  /** When the window resets (s since the epoch, 0 unknown). */
  resets: number;
}

export interface WidgetSnapshot {
  v: 1;
  host: string;
  computer: string;
  agents: WidgetAgent[];
  limits: WidgetLimit[];
}

const MAX_AGENTS = 12;
const RANK: Record<string, number> = { n: 0, e: 1, w: 2, d: 3, i: 4 };

const statusLetter = (s: string) =>
  s === "waiting" ? "n" : s === "error" ? "e" : s === "working" || s === "starting" ? "w" : s === "done" ? "d" : s === "idle" ? "i" : null;

const engineLetter = (e: string) =>
  e === "claude" ? "c" : e === "codex" || e === "openai" ? "o" : e === "gemini" ? "g" : e === "opencode" ? "p" : "x";

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** The agents the phone lists (alive, not a shell, not an installer), most relevant first. */
export function widgetSnapshot(st: State, host: { id: string; name: string }): WidgetSnapshot {
  const engine = (id: string) => st.profiles.find((p) => p.id === id)?.engine ?? "shell";
  const project = (id: string) => st.workspaces.find((w) => w.id === id)?.name ?? "";
  const agents: WidgetAgent[] = [];
  for (const s of Object.values(st.sessions)) {
    const e = engine(s.profile_id);
    const letter = statusLetter(s.status);
    if (!s.alive || e === "shell" || s.profile_id.startsWith("install:") || !letter) continue;
    agents.push({ id: s.id, t: short(s.title || "Agent", 60), p: short(project(s.workspace_id), 40), e: engineLetter(e), s: letter, since: Math.floor(s.status_since / 1000) });
  }
  agents.sort((a, b) => RANK[a.s]! - RANK[b.s]! || b.since - a.since || a.id.localeCompare(b.id));
  const limits = (st.limits ?? []).slice(0, 6).map((l) => ({
    e: engineLetter(l.engine),
    w: l.window,
    pct: Math.round(Math.min(100, Math.max(0, l.used_percent))),
    resets: Math.floor((l.resets_at ?? 0) / 1000),
  }));
  return { v: 1, host: host.id, computer: host.name, agents: agents.slice(0, MAX_AGENTS), limits };
}

/** "needs you, working, all" counts, for the quick tile and APKs without snapshots. */
export function widgetCounts(s: WidgetSnapshot) {
  return { running: s.agents.length, working: s.agents.filter((a) => a.s === "w").length, waiting: s.agents.filter((a) => a.s === "n").length };
}

/**
 * Sends the snapshot when it changed, at most every `gap` ms (the last change always arrives).
 * `send` rejects on APKs from before the widgets redesign; `fallback` then gets the counts.
 */
export function widgetSync(
  send: (json: string) => Promise<unknown>,
  fallback: (computer: string, c: ReturnType<typeof widgetCounts>) => Promise<unknown>,
  gap = 1500,
) {
  let last = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  let next: WidgetSnapshot | null = null;
  let legacy = false;
  const flush = () => {
    timer = null;
    if (!next) return;
    const s = next;
    next = null;
    if (legacy) return void fallback(s.computer, widgetCounts(s)).catch(() => {});
    send(JSON.stringify(s)).catch(() => {
      legacy = true;
      void fallback(s.computer, widgetCounts(s)).catch(() => {});
    });
  };
  return {
    update(s: WidgetSnapshot) {
      const key = JSON.stringify(s);
      if (key === last) return;
      last = key;
      next = s;
      timer ??= setTimeout(flush, gap);
    },
    stop() {
      if (timer) clearTimeout(timer);
    },
  };
}
