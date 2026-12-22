// After an app update the background service of the old version keeps running, because the agents
// live in it. This decides when the new one takes over: by itself once nothing runs any more, or
// when the user says so (the sidebar's "Finish the update"): now, or as soon as nothing is busy.
// Agents carry on afterwards in their conversations (the service resumes them). Nothing that
// would be cut off is ever cut off unasked: `switchCost` says what that is.
import type { Session } from "@neuralagent/protocol";
import type { ServiceSwitch, ServiceSwitchApi } from "./platform.ts";

/** What a switch would cut off, by title. Agents that rest are not in here: they just carry on. */
export interface SwitchCost {
  /** In the middle of an answer, or waiting for one from you: that step ends. */
  working: string[];
  /** What runs in terminals ("vim in shop"), in front, in the background or stopped; installs. It ends. */
  commands: string[];
  /** No conversation to go back to: they start fresh. */
  fresh: string[];
}

const folder = (s: Session) => s.cwd.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || s.cwd;

export function switchCost(sessions: Session[]): SwitchCost {
  const cost: SwitchCost = { working: [], commands: [], fresh: [] };
  for (const s of sessions) {
    if (!s.alive) continue;
    const busy = s.status === "working" || s.status === "waiting";
    if (s.profile_id.startsWith("install:")) cost.commands.push(s.title);
    else if (s.profile_id === "shell") {
      // An older service (and one that reaches the terminal over SSH) cannot say: only the user knows then.
      if (!s.running) cost.commands.push(`a terminal in ${folder(s)}`);
      else cost.commands.push(...s.running.map((what) => `${what} in ${folder(s)}`));
    } else if (busy) cost.working.push(s.title);
    else if (!s.engine_session) cost.fresh.push(s.title);
  }
  return cost;
}

export const costsNothing = (c: SwitchCost) => c.working.length + c.commands.length + c.fresh.length === 0;

const list = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const names = (l: string[]) => list(l.map((t) => `“${t}”`));
/** What runs, every one of it: "2 × node in shop, vim in api". */
export function commandList(commands: string[]): string {
  const count = new Map<string, number>();
  for (const c of commands) count.set(c, (count.get(c) ?? 0) + 1);
  return list([...count].map(([c, n]) => (n > 1 ? `${n} × ${c}` : c)));
}

/** The lines of the question before a switch; empty when nothing is cut off. */
export function costLines(c: SwitchCost): string[] {
  const out: string[] = [];
  if (c.working.length) out.push(c.working.length <= 3 ? `${names(c.working)} ${c.working.length === 1 ? "is" : "are"} in the middle of something: that step stops, the conversation stays.` : `${c.working.length} agents are in the middle of something: that step stops, the conversations stay.`);
  if (c.commands.length) out.push(`Running in terminals: ${commandList(c.commands)}. ${c.commands.length === 1 ? "It stops, and anything not saved in it is lost." : "They stop, and anything not saved in them is lost."}`);
  if (c.fresh.length) out.push(c.fresh.length <= 3 ? `${names(c.fresh)} ${c.fresh.length === 1 ? "starts" : "start"} a new conversation.` : `${c.fresh.length} agents start a new conversation.`);
  return out;
}

/** What "When done" still waits for: "vim in shop and 2 more"; empty when it is about to switch. */
export function waitsFor(c: SwitchCost): string {
  const all = [...c.commands, ...c.working.map((t) => `“${t}”`)];
  return all.length > 2 ? `${all[0]} and ${all.length - 1} more` : list(all);
}

/** "When done" switches only after nothing ran for this long: not between two commands. */
const CALM_MS = 5_000;

interface Source {
  state: { sessions: Record<string, Session> } | null;
  subscribe(cb: () => void): () => void;
}

/** The switch of the computer's own app (apps/desktop/src/main.tsx). */
export function serviceSwitch(o: {
  client: Source;
  /** This app's version. */
  app: Promise<string>;
  /** Replaces the service with this app's; resolves with its version. Running agents are resumed. */
  upgrade: () => Promise<string>;
  calmMs?: number;
}): ServiceSwitchApi & { connected(version: string): void } {
  let s: ServiceSwitch = { version: "", waiting: false, scheduled: false, switching: false, error: null };
  let app = "";
  const subs = new Set<() => void>();
  const set = (p: Partial<ServiceSwitch>) => {
    if ((Object.keys(p) as (keyof ServiceSwitch)[]).every((k) => s[k] === p[k])) return;
    s = { ...s, ...p };
    subs.forEach((f) => f());
  };
  const run = () => {
    set({ switching: true, scheduled: false, error: null });
    o.upgrade().then(
      (version) => set({ version, switching: false, waiting: false }),
      // Not tried again by itself (it would loop): the UI shows the error with "Retry".
      (e) => set({ switching: false, error: e instanceof Error ? e.message : String(e) }),
    );
  };
  let calm: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    const st = o.client.state;
    const behind = !!app && !!s.version && s.version !== app;
    if (!st) return;
    const alive = Object.values(st.sessions).filter((x) => x.alive);
    if (!s.switching) set({ waiting: behind && alive.length > 0, ...(behind ? {} : { scheduled: false }) });
    const cost = switchCost(alive);
    // On the user's word it waits until nothing runs any more. A terminal that cannot say so holds it
    // up until it is closed.
    const rests = behind && s.scheduled && !s.switching && !s.error && !cost.working.length && !cost.commands.length;
    if (!rests) (clearTimeout(calm), (calm = undefined));
    if (s.switching || s.error || !behind) return;
    if (!alive.length) run();
    else if (rests) calm ??= setTimeout(() => ((calm = undefined), run()), o.calmMs ?? CALM_MS);
  };
  void o.app.then((v) => ((app = v), look()));
  o.client.subscribe(look);
  return {
    get: () => s,
    subscribe: (cb) => (subs.add(cb), () => void subs.delete(cb)),
    connected: (version) => (set({ version }), look()),
    retry: () => (set({ error: null }), look()),
    now: () => {
      if (!s.switching && !!app && s.version !== app) run();
    },
    whenIdle: (on) => (set({ scheduled: on, error: null }), look()),
  };
}
