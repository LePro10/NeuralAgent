// After an app update the background service of the old version keeps running, because the agents
// live in it. This decides when the new one takes over: by itself once nothing runs any more, or
// when the user says so (the sidebar's "Finish the update"): now, or as soon as nothing works.
// Agents carry on afterwards in their conversations (the service resumes them). Nothing that
// would be cut off is ever cut off unasked: `switchCost` says what that is.
import type { Session } from "@neuralagent/protocol";
import type { ServiceSwitch, ServiceSwitchApi } from "./platform.ts";

/** What a switch would cut off, by title. Agents that rest are not in here: they just carry on. */
export interface SwitchCost {
  /** In the middle of an answer, or waiting for one from you: that step ends. */
  working: string[];
  /** Commands running in terminals, installs: they stop. */
  commands: string[];
  /** No conversation to go back to: they start fresh. */
  fresh: string[];
}

/**
 * `honest`: this service knows whether a terminal runs a command. An older one only sees output:
 * then every open terminal may be running something.
 */
export function switchCost(sessions: Session[], honest: boolean): SwitchCost {
  const cost: SwitchCost = { working: [], commands: [], fresh: [] };
  for (const s of sessions) {
    if (!s.alive) continue;
    const busy = s.status === "working" || s.status === "waiting";
    if (s.profile_id.startsWith("install:")) cost.commands.push(s.title);
    else if (s.profile_id === "shell") {
      if (busy || !honest) cost.commands.push(s.title);
    } else if (busy) cost.working.push(s.title);
    else if (!s.engine_session) cost.fresh.push(s.title);
  }
  return cost;
}

export const costsNothing = (c: SwitchCost) => c.working.length + c.commands.length + c.fresh.length === 0;

const names = (l: string[]) => (l.length <= 3 ? l.map((t) => `“${t}”`).join(", ").replace(/, (“[^“]*”)$/, " and $1") : `${l.length}`);

/** The lines of the question before a switch; empty when nothing is cut off. */
export function costLines(c: SwitchCost): string[] {
  const out: string[] = [];
  if (c.working.length) out.push(c.working.length <= 3 ? `${names(c.working)} ${c.working.length === 1 ? "is" : "are"} in the middle of something: that step stops, the conversation stays.` : `${c.working.length} agents are in the middle of something: that step stops, the conversations stay.`);
  if (c.commands.length) out.push(c.commands.length <= 3 ? `Commands running in ${names(c.commands)} stop.` : `Commands running in ${c.commands.length} terminals stop.`);
  if (c.fresh.length) out.push(c.fresh.length <= 3 ? `${names(c.fresh)} ${c.fresh.length === 1 ? "starts" : "start"} a new conversation.` : `${c.fresh.length} agents start a new conversation.`);
  return out;
}

interface Source {
  state: { sessions: Record<string, Session> } | null;
  has(feature: string): boolean;
  subscribe(cb: () => void): () => void;
}

/** The switch of the computer's own app (apps/desktop/src/main.tsx). */
export function serviceSwitch(o: {
  client: Source;
  /** This app's version. */
  app: Promise<string>;
  /** Replaces the service with this app's; resolves with its version. Running agents are resumed. */
  upgrade: () => Promise<string>;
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
  const look = () => {
    const st = o.client.state;
    const behind = !!app && !!s.version && s.version !== app;
    if (!st) return;
    const alive = Object.values(st.sessions).filter((x) => x.alive);
    if (!s.switching) set({ waiting: behind && alive.length > 0, ...(behind ? {} : { scheduled: false }) });
    if (s.switching || s.error || !behind) return;
    const cost = switchCost(alive, o.client.has("typed_once"));
    // On the user's word it only waits for what works; terminals of an older service may be idle,
    // but only the user can know.
    if (!alive.length || (s.scheduled && !cost.working.length && !cost.commands.length)) run();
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
