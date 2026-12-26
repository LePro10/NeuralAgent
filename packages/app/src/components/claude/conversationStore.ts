/**
 * One live conversation, outside React: it follows the daemon as long as a chat is mounted, keeps
 * itself short (`bounded.ts`) and tells its views at most once per frame.
 *
 * A view that nobody can see (a tab or workspace kept behind the one in front, a hidden window)
 * pauses: the conversation goes on, the view draws nothing, and takes the current state when it is
 * looked at again. So twelve agents cost what the visible ones cost.
 */
import { applyCv, emptyConversation, fromAttach, prepend, type Conversation, type CvEvent, type CvHistoryResult, type DaemonClient } from "@neuralagent/protocol";
import { frameBatched } from "../../lib/frameBatch.ts";
import { isPast, MAX_MESSAGES, NO_PAST, trim, untrim, updatePast, type Floors, type Past } from "./bounded.ts";

export interface Live {
  conv: Conversation;
  past: Past;
  loadingOlder: boolean;
}

export const NOTHING: Live = { conv: emptyConversation(), past: NO_PAST, loadingOlder: false };

export class LiveConversation {
  private now: Live = NOTHING;
  private listeners = new Set<() => void>();
  private detach: (() => void) | null = null;
  private mounts = 0;
  /** What each view draws: its first message (`CvMessage.i`), and whether its reader is further up. */
  private views = new Map<object, { from: number; reading: boolean }>();
  private client: DaemonClient;
  private sid: string;
  private agent: string | undefined;
  private restarted: boolean;

  /** `before`: the same agent's conversation before its restart. It stays to be read until the new one speaks. */
  constructor(client: DaemonClient, sid: string, agent?: string, before?: LiveConversation) {
    if (before) this.now = { ...before.now, loadingOlder: false, conv: { ...before.now.conv, prompt: null } };
    this.restarted = !!before;
    this.client = client;
    this.sid = sid;
    this.agent = agent;
  }

  get = (): Live => this.now;
  get mounted() {
    return this.mounts > 0;
  }

  /** Told at most once per frame, however many messages came in it. */
  subscribe = frameBatched((f) => {
    this.listeners.add(f);
    return () => void this.listeners.delete(f);
  });

  private set(next: Live) {
    if (next === this.now) return;
    this.now = next;
    for (const f of this.listeners) f();
  }

  /** A chat is mounted: follow the daemon until the last one is gone. The state stays for the next mount. */
  mount(): () => void {
    this.mounts++;
    this.detach ??= this.client.attachCv(
      this.sid,
      {
        // The newest page again (first attach, reconnect, another transcript).
        reset: (r) => this.attached(fromAttach(r)),
        event: (ev) => this.event(ev),
      },
      this.agent ? { agent: this.agent } : undefined,
    );
    return () => {
      if (--this.mounts > 0) return;
      this.detach?.();
      this.detach = null;
    };
  }

  /**
   * The daemon answered an attach with its newest page. Where the page continues what is in memory (a
   * reconnect, a chat mounted again), the older messages stay in front of it: the reader's place and
   * the past are not lost. Otherwise (first attach, a long gap, another transcript) it starts anew.
   */
  private attached(page: Conversation) {
    const { conv: old, past } = this.now;
    // Started again, the CLI needs a moment to find its conversation: until then the page is empty.
    if (this.restarted && !page.messages.length && !page.meta.transcript) return this.set({ ...this.now, conv: { ...page, messages: old.messages, more: old.more, meta: { ...old.meta, ...page.meta } } });
    const first = page.messages[0];
    const at = first ? old.messages.findIndex((m) => m.i === first.i && m.id === first.id) : -1;
    if (at < 0 || old.meta.transcript !== page.meta.transcript) return this.set({ ...this.now, conv: page, past: NO_PAST });
    const conv = { ...page, messages: [...old.messages.slice(0, at), ...page.messages], more: at > 0 || past.prompts.length > 0 ? old.more : page.more };
    this.set({ ...this.now, ...trim(conv, past, this.floors()) });
  }

  private event(ev: CvEvent) {
    const { conv, past } = this.now;
    if (ev.k === "upsert" && isPast(conv, ev.message)) {
      const p = updatePast(past, ev.message);
      if (p !== past) this.set({ ...this.now, past: p });
      return;
    }
    const next = applyCv(conv, ev);
    if (next === conv) return;
    // `reset`: the transcript was replaced (`/clear`, a rewind): nothing of the old one counts any more.
    this.set({ ...this.now, ...(ev.k === "reset" ? { conv: next, past: NO_PAST } : trim(next, past, this.floors())) });
  }

  private floors(): Floors {
    const f = { read: Infinity, drawn: Infinity };
    for (const v of this.views.values()) {
      const k = v.reading ? "read" : "drawn";
      f[k] = Math.min(f[k], v.from);
    }
    return f;
  }
  /** `view` draws messages from `from` on (null: it is gone); `reading`: its reader is further up, not at the end. */
  keep(view: object, from: number | null, reading: boolean) {
    if (from === null) this.views.delete(view);
    else this.views.set(view, { from, reading });
  }

  loadOlder = async () => {
    const { conv, loadingOlder } = this.now;
    const first = conv.messages[0];
    if (!first || !conv.more || loadingOlder) return;
    // A view that follows the end fills its pane from what is in memory. A long run of steps is one line
    // there however much is loaded: asked for more and more, it would only be trimmed again.
    if (conv.messages.length >= MAX_MESSAGES && ![...this.views.values()].some((v) => v.reading)) return;
    this.set({ ...this.now, loadingOlder: true });
    let next: Live = this.now;
    try {
      const r = await this.client.req<CvHistoryResult>({ m: "cv_history", p: { sid: this.sid, before: first.i, ...(this.agent ? { agent: this.agent } : {}) } });
      // (Meanwhile cleared, rewound or trimmed at its front: this page does not join on any more.)
      const at = this.now.conv;
      const c = at.messages[0]?.i === first.i && at.meta.transcript === conv.meta.transcript ? prepend(at, r.messages, r.more) : null;
      next = c ? { ...this.now, conv: c, past: untrim(this.now.past, c.messages[0]) } : this.now;
    } catch {
      // try again on the next scroll
      next = this.now;
    }
    this.set({ ...next, loadingOlder: false });
  };
}

// ───────────── the conversations of this window ─────────────

/**
 * The conversations seen last, per computer (oldest first): a chat built again (a tab or workspace
 * mounted again, the phone opening an agent again) starts from what it showed instead of from
 * nothing, so its transcript, model and mode do not pop in once the daemon answers (R19).
 */
const seen = new WeakMap<DaemonClient, Map<string, LiveConversation>>();
const SEEN_MAX = 24;

export function conversationOf(client: DaemonClient, sid: string, startedAt: number, agent?: string): LiveConversation {
  let all = seen.get(client);
  if (!all) seen.set(client, (all = new Map()));
  const key = `${sid}|${startedAt}|${agent ?? ""}`;
  const before = [...all].filter(([k]) => k.startsWith(`${sid}|`) && k.endsWith(`|${agent ?? ""}`)).pop()?.[1];
  const have = all.get(key) ?? new LiveConversation(client, sid, agent, before);
  all.delete(key);
  all.set(key, have);
  for (const [k, c] of all) {
    if (all.size <= SEEN_MAX) break;
    if (!c.mounted && c !== have) all.delete(k);
  }
  return have;
}
