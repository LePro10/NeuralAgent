import { apply } from "./apply.ts";
import { inPlace, OwnLayouts } from "./ownLayouts.ts";
import type {
  ApiError,
  AttachResult,
  CallEvent,
  CvAction,
  CvAttachResult,
  CvEvent,
  CvTextResult,
  ClientInfo,
  Event,
  HostInfo,
  Request,
  ServerMsg,
  State,
  WorkspaceLayout,
} from "./gen/index.ts";

export const PROTOCOL_VERSION = 1;
/** Claude view event kinds this client handles beyond upsert/reset/meta/prompt (sent with `cv_attach`). */
export const CV_FEATURES = ["tasks"];

/** A message pipe to a daemon: the local WebSocket, or the relay with E2E sealing. */
export interface Transport {
  send(text: string): void;
  close(): void;
  /** Optional: this session stopped answering; the carrier (e.g. the relay socket) should check itself. */
  stale?(): void;
  /** Optional: bytes still waiting to go out (a big upload on a slow uplink delays every answer). */
  sending?(): number;
  /** The most bytes one message may have (default `MAX_MESSAGE`); a bigger one would end the connection. */
  limit?: number;
  onmessage: ((text: string) => void) | null;
  onclose: ((reason: string) => void) | null;
}

/** Opens a fresh transport (called again for every reconnect). */
export type Connect = () => Promise<Transport>;

export type ConnStatus = "connecting" | "open" | "offline";

/** Outgoing bytes above which call microphone frames are dropped (about a second of audio). */
const CALL_BACKLOG = 64 * 1024;

/** Heartbeat: a ping this often while open (and nothing else arrived meanwhile)… */
export const PING_EVERY = 10_000;
/** …and a connection that stays silent this long after a ping is dead. */
export const PING_TIMEOUT = 8_000;
/** After the app comes back (or the network changes) the check is quicker. */
export const WAKE_TIMEOUT = 3_000;
/** A connection still sending (an upload) is only dead when its outgoing data stops moving this long. */
export const SEND_STALL = 45_000;
/**
 * After a big send the network is busy with it for a while, even when `sending` reads 0 (OS and
 * runtime buffers): answers are not expected before it went out at this slow-uplink rate.
 */
export const SLOW_UPLINK = 100_000;
/** When a send of `bytes` (made now) should be out, given the previous estimate. */
export const drainedBy = (prev: number, bytes: number, now = Date.now()) => (bytes > 64_000 ? Math.max(prev, now) + (bytes / SLOW_UPLINK) * 1000 : prev);
/** Requests made while reconnecting wait this long for the connection before failing. */
export const REQUEST_WAIT = 20_000;
/** The computer orders terminal input and takes input sent twice only once (`Request.term_write`). */
const TYPED_ONCE = "typed_once";
/** Terminal input on its way at once; what is typed meanwhile goes together in the next message. */
const IN_FLIGHT = 32;

/** What the computer takes in one message over the local connection. */
export const MAX_MESSAGE = 16 << 20;
/** The most text one paste into a terminal may have, and the size of the pieces it travels in. */
export const MAX_TYPED = 8_000_000;
const TYPED_PIECE = 128_000;
/** After a terminal started anew, typing that goes on without a pause of this long was meant for the old one. */
export const RETYPE_PAUSE = 1_500;
/** Typed this shortly before the restart: probably still typing. */
const JUST_TYPED = 10_000;

/**
 * Why input did not reach a terminal: the computer was away for long, its service (and with it
 * the terminal) started anew in the middle of it, or it was too much.
 */
export type LostInput = "away" | "restarted" | "too_much";

export class RequestError extends Error {
  code: ApiError["code"];
  constructor(e: ApiError) {
    super(e.message);
    this.code = e.code;
  }
}

export interface TermSink {
  /** Clear the terminal and write `snapshot` (attach, reconnect, or fell behind). */
  reset(snapshot: string, cols: number, rows: number): void;
  data(bytes: Uint8Array): void;
}

/** A view of a Claude session's conversation. */
export interface CvSink {
  /** The conversation (attach, reconnect, or the transcript changed). */
  reset(res: CvAttachResult): void;
  event(ev: CvEvent): void;
}

/** A piece of terminal input until the computer has taken it. */
interface Typed {
  n: number;
  data: string;
  at: number;
  /** On its way over the current connection / was sent at least once. */
  sent: boolean;
  tried: boolean;
  done: { resolve: () => void; reject: (e: Error) => void }[];
}

interface Attached {
  sinks: Set<TermSink>;
  seq: number;
  pending?: Promise<void>;
}

/** `now`: the change was made here, by hand: whoever collects changes for the next frame does not make this one wait. */
type Listener = (now?: boolean) => void;

/**
 * Connection to one daemon. Keeps a synced copy of the state, reconnects with backoff and
 * resumes from the last event, and multiplexes terminal streams with sequence de-duplication.
 */
export class DaemonClient {
  state: State | null = null;
  host: HostInfo | null = null;
  status: ConnStatus = "connecting";
  private seq = 0;
  private t: Transport | null = null;
  private nextId = 1;
  /** Layouts changed here: shown at once, not when the daemon says them back. */
  private own = new OwnLayouts();
  /**
   * Set by the window: is somebody writing in it right now? An agent that is started from elsewhere (a phone, Neural)
   * is put in front on every screen; not under the hands of who writes, whose next words would go to it.
   */
  writing: (() => boolean) | null = null;
  /** The save under way, per workspace. */
  private saving = new Map<string, Promise<void>>();
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private listeners = new Set<Listener>();
  private eventListeners = new Set<(ev: Event) => void>();
  private callListeners = new Set<(ev: CallEvent) => void>();
  /** The desktop app answers `host_call`s from the daemon (remote clients asking the host's app). */
  private hostUi: ((op: string, args: unknown) => Promise<unknown>) | null = null;
  /** Fired each time the connection (re)opens and the daemon says hello: its version and host. */
  private helloListeners = new Set<(daemonVersion: string) => void>();
  /** Version of the daemon we are talking to. */
  daemonVersion = "";
  /** What the daemon understands beyond the base protocol (`HelloOk.features`; empty for old daemons). */
  features: readonly string[] = [];
  /** A call is on: started again after a reconnect (the conversation lives in the daemon). */
  private calling = false;
  private terms = new Map<string, Attached>();
  /** Terminal input by session, oldest first (see `type`). */
  private typed = new Map<string, Typed[]>();
  private typedN = 0;
  private readonly typist = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  private lostInputListeners = new Set<(why: LostInput) => void>();
  /** This start of the daemon (`HelloOk.run`); null before the first hello. */
  private run: string | null = null;
  /** By session: when something was typed last, and whether that left a line without its Enter. */
  private lines = new Map<string, { at: number; open: boolean }>();
  /** Terminals that started anew while somebody typed: nothing gets in before a pause. */
  private cut = new Map<string, { until: number; told: boolean }>();
  /** Keyed by `cvKey(sid, agent)`. */
  private cvs = new Map<string, { sinks: Set<CvSink>; gen: number; sid: string; agent?: string }>();
  private retry = 0;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Each connection attempt has a number; a stale attempt's transport is closed when it arrives. */
  private attempt = 0;
  private attemptAt = 0;
  /** The transport said hello: requests can go out. */
  private live = false;
  private waiters = new Set<(t: Transport | null) => void>();
  /** Heartbeat: when something last came in, and the deadline of an unanswered ping. */
  private lastIn = 0;
  private deadline = 0;
  private lastTick = 0;
  private lastOut = 0;
  private outMoved = 0;
  private drained = 0;
  private liveAt = 0;
  private beat: ReturnType<typeof setInterval> | undefined;

  private connect: Connect;
  private client: ClientInfo;

  constructor(connect: Connect, client: ClientInfo) {
    this.connect = connect;
    this.client = client;
    void this.open();
  }

  // ── subscription for UI frameworks (useSyncExternalStore) ──
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  onEvent(l: (ev: Event) => void) {
    this.eventListeners.add(l);
    return () => this.eventListeners.delete(l);
  }
  onCall(l: (ev: CallEvent) => void) {
    this.callListeners.add(l);
    return () => this.callListeners.delete(l);
  }

  onHello(l: (daemonVersion: string) => void) {
    this.helloListeners.add(l);
    return () => void this.helloListeners.delete(l);
  }

  /** Fired when something typed into a terminal did not reach it. */
  onLostInput(l: (why: LostInput) => void) {
    this.lostInputListeners.add(l);
    return () => void this.lostInputListeners.delete(l);
  }

  /** Desktop app: act as the host's UI for remote clients (see `Request` `host_ui`). */
  serveHost(handler: ((op: string, args: unknown) => Promise<unknown>) | null) {
    this.hostUi = handler;
    this.t?.send(JSON.stringify({ t: "host_ui_register", on: !!handler }));
  }

  /** The daemon understands `feature` (see `na_protocol::DAEMON_FEATURES`). Ask before sending
   * newer messages: over the relay an older daemon drops the connection on one it cannot read. */
  has(feature: string) {
    return this.features.includes(feature);
  }

  // ── calls with Neural: microphone audio in, speech out (PCM16 base64) ──
  /** Sent once the connection is live (again after every reconnect). */
  callStart() {
    this.calling = true;
    if (this.live) this.t?.send(JSON.stringify({ t: "call_start" }));
  }
  /** A call is likely soon: the daemon loads its speech models now. No-op on older daemons. */
  callWarm() {
    if (this.live && this.has("call_warm")) this.t?.send(JSON.stringify({ t: "call_warm" }));
  }
  /** One microphone frame. Dropped while the uplink is backed up: a late frame is worth less in a
   * call than a lost one (the caller's words would arrive seconds late). */
  callAudio(d: string) {
    if (!this.calling || !this.live || !this.t) return;
    if ((this.t.sending?.() ?? 0) > CALL_BACKLOG) return;
    this.t.send(JSON.stringify({ t: "call_audio", d }));
  }
  callEnd() {
    this.calling = false;
    this.t?.send(JSON.stringify({ t: "call_end" }));
  }

  private notify(now?: boolean) {
    for (const l of this.listeners) l(now);
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    clearInterval(this.beat);
    this.t?.close();
    this.live = false;
    this.wakeWaiters();
    for (const sid of [...this.typed.keys()]) this.dropTyped(sid, new Error("offline"));
  }

  /**
   * The app came back to the foreground, or the network changed: reconnect right away if the
   * connection is down, or check quickly that an open one still answers (a socket can die
   * silently while the phone sleeps, and timers were frozen meanwhile).
   */
  poke() {
    if (this.closed) return;
    if (this.status === "offline") {
      clearTimeout(this.timer);
      this.retry = 0;
      void this.open();
    } else if (this.t && this.live) {
      this.ping(WAKE_TIMEOUT);
    } else if (Date.now() - this.attemptAt > WAKE_TIMEOUT) {
      // An attempt that hangs (e.g. on a dead relay socket): start a fresh one.
      this.retry = 0;
      void this.open();
    }
  }

  private ping(timeout: number) {
    const t = this.t;
    if (!t || !this.live) return;
    const until = Date.now() + timeout;
    if (!this.deadline || until < this.deadline) this.deadline = until;
    t.send(JSON.stringify({ t: "ping", at: Date.now() }));
    // Judge right at the deadline, not on the next tick.
    setTimeout(this.tick, timeout + 50);
  }

  /** Runs every few seconds while a transport is up. */
  private tick = () => {
    const now = Date.now();
    // Timers were frozen (phone asleep, app in the background): check quickly.
    const slept = this.lastTick && now - this.lastTick > PING_EVERY * 2;
    this.lastTick = now;
    if (!this.t || !this.live) return;
    // A connection that held for a while: the next drop reconnects at once again.
    if (this.retry && now - this.liveAt > 10_000) this.retry = 0;
    // In the background the browser throttles timers: no verdicts then; coming back checks.
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      this.deadline = 0;
      return;
    }
    // Still pushing a big upload out: the answer is queued behind it. Wait while it moves.
    const out = this.t.sending?.() ?? 0;
    if (!out || out < this.lastOut) this.outMoved = now;
    this.lastOut = out;
    if (this.deadline && now > this.deadline) {
      const busy = (out > 0 && now - this.outMoved < SEND_STALL) || now < this.drained;
      if (busy) this.deadline = now + 1000;
      else return this.dead("no answer from the computer");
    }
    if (slept) this.ping(WAKE_TIMEOUT);
    else if (!this.deadline && now - this.lastIn >= PING_EVERY) this.ping(PING_TIMEOUT);
  };

  /** The transport stopped answering: drop it and reconnect now. */
  private dead(why: string) {
    const t = this.t;
    if (!t) return;
    console.warn(`daemon connection: ${why}`);
    t.stale?.();
    t.onmessage = null;
    t.onclose = null;
    t.close();
    this.lost(t);
    clearTimeout(this.timer);
    this.retry = 0;
    void this.open();
  }

  private lost(t: Transport) {
    if (this.t !== t) return;
    this.t = null;
    this.live = false;
    this.deadline = 0;
    clearInterval(this.beat);
    for (const [, p] of this.pending) p.reject(new Error("The connection to the computer was lost. Try again."));
    this.pending.clear();
    this.setStatus("offline");
  }

  /** The connection is live (or closed for good): waiting requests go out, in the order they were made. */
  private wakeWaiters() {
    const waiting = [...this.waiters];
    this.waiters.clear();
    for (const w of waiting) w(this.live ? this.t : null);
  }

  /** Runs `go` as soon as requests can go out: now, or when the connection is back (null after `ms`). */
  private whenLive(ms: number, go: (t: Transport | null) => void) {
    if (this.t && this.live) return go(this.t);
    if (this.closed) return go(null);
    const done = (t: Transport | null) => {
      clearTimeout(timer);
      go(t);
    };
    const timer = setTimeout(() => {
      this.waiters.delete(done);
      go(null);
    }, ms);
    this.waiters.add(done);
  }

  private setStatus(s: ConnStatus) {
    if (this.status !== s) {
      this.status = s;
      this.notify();
    }
  }

  private async open() {
    if (this.closed) return;
    clearTimeout(this.timer);
    const n = ++this.attempt;
    this.attemptAt = Date.now();
    if (this.t) {
      // A fresh attempt replaces a transport that never said hello.
      const old = this.t;
      old.onmessage = null;
      old.onclose = null;
      old.close();
      this.lost(old);
    }
    this.setStatus("connecting");
    let t: Transport;
    try {
      t = await this.connect();
    } catch {
      if (n === this.attempt) this.scheduleReconnect();
      return;
    }
    if (this.closed || n !== this.attempt) return t.close();
    this.t = t;
    this.lastIn = Date.now();
    this.deadline = 0;
    let helloDone = false;
    t.onmessage = (text) => {
      this.lastIn = Date.now();
      this.deadline = 0;
      let m: ServerMsg;
      try {
        m = JSON.parse(text);
      } catch {
        return;
      }
      if (!helloDone) {
        if (m.t !== "hello_ok") return;
        helloDone = true;
        this.live = true;
        this.liveAt = Date.now();
        this.host = m.host;
        this.daemonVersion = m.daemon_version;
        this.features = m.features ?? [];
        const same = this.startedAnew(m.run ?? "");
        if (this.hostUi) t.send(JSON.stringify({ t: "host_ui_register", on: true }));
        for (const l of this.helloListeners) l(m.daemon_version);
        // Resume where we were; the daemon answers with replayed events or a snapshot. One that started
        // anew counts its events anew: the old number would put them on top of a state that is not theirs.
        t.send(JSON.stringify(this.state && same ? { t: "sub", since: this.seq } : { t: "sub" }));
        if (this.calling) t.send(JSON.stringify({ t: "call_start" }));
        clearInterval(this.beat);
        this.lastTick = Date.now();
        this.beat = setInterval(this.tick, 2_000);
        this.wakeWaiters();
        this.flushTyped();
        return;
      }
      this.onMsg(m);
    };
    t.onclose = () => {
      if (this.t !== t) return;
      this.lost(t);
      this.scheduleReconnect();
    };
    t.send(JSON.stringify({ t: "hello", v: PROTOCOL_VERSION, client: this.client }));
  }

  private scheduleReconnect() {
    if (this.closed) return;
    this.setStatus("offline");
    clearTimeout(this.timer);
    // The first retry is immediate: most drops are a dead socket, not a down computer.
    const delay = this.retry === 0 ? 0 : Math.min(10_000, 250 * 2 ** this.retry) * (0.75 + Math.random() * 0.5);
    this.retry++;
    this.timer = setTimeout(() => void this.open(), delay);
  }

  private onMsg(m: ServerMsg) {
    switch (m.t) {
      case "snapshot":
        this.state = m.state;
        this.own.clear();
        this.seq = m.seq;
        this.setStatus("open");
        this.notify();
        this.reattachAll();
        break;
      case "ev":
        if (!this.state || m.seq <= this.seq) return;
        if (m.ev.e !== "layout_set") this.state = apply(this.state, m.ev);
        else if (this.own.heard(m.ev.workspace_id, m.ev.layout)) {
          const now = this.state.layouts[m.ev.workspace_id];
          this.state = apply(this.state, this.writing?.() ? { ...m.ev, layout: inPlace(m.ev.layout, now) } : m.ev);
        }
        this.seq = m.seq;
        if (this.status !== "open") {
          this.status = "open";
          this.reattachAll();
        }
        for (const l of this.eventListeners) l(m.ev);
        this.notify();
        break;
      case "pong":
        // `sub since` with nothing missed answers with nothing; a pong marks it live.
        if (this.state && this.status !== "open") {
          this.setStatus("open");
          this.reattachAll();
        }
        break;
      case "res": {
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.ok) p.resolve(m.r ?? null);
        else p.reject(new RequestError(m.err ?? { code: "internal", message: "request failed" }));
        break;
      }
      case "term": {
        const a = this.terms.get(m.sid);
        if (!a || a.pending) return;
        if (m.seq <= a.seq) return;
        a.seq = m.seq;
        const bytes = b64(m.d);
        for (const s of a.sinks) s.data(bytes);
        break;
      }
      case "term_reset": {
        const a = this.terms.get(m.sid);
        if (!a) return;
        a.seq = m.seq;
        for (const s of a.sinks) s.reset(m.snapshot, m.cols, m.rows);
        break;
      }
      case "cv": {
        const a = this.cvs.get(cvKey(m.sid, m.agent));
        if (!a) return;
        for (const s of a.sinks) s.event(m.ev);
        break;
      }
      case "call":
        for (const l of this.callListeners) l(m.ev);
        break;
      case "host_call": {
        const reply = (body: object) => this.t?.send(JSON.stringify({ t: "host_ui_reply", call: m.call, ...body }));
        if (!this.hostUi) return reply({ ok: false, error: "no host UI" });
        this.hostUi(m.op, m.args).then(
          (r) => reply({ ok: true, r: r ?? null }),
          (e) => reply({ ok: false, error: String(e instanceof Error ? e.message : e) }),
        );
        break;
      }
      case "hello_ok":
        break;
    }
  }

  /**
   * A request to the daemon. While the connection is coming back it waits for it (up to
   * `REQUEST_WAIT`) instead of failing at once, so a short reconnect does not break the UI.
   */
  req<T = unknown>(r: Request): Promise<T> {
    if (r.m === "layout_set" && this.state) return this.setLayout<T>(r.p.workspace_id, r.p.layout, r);
    return this.request<T>(r);
  }

  /** A layout is this window's own doing: it stands before the daemon has answered, so a second change builds on the first. */
  private setLayout<T>(workspace_id: string, layout: WorkspaceLayout, r: Request): Promise<T> {
    const show = (l: WorkspaceLayout) => {
      if (!this.state) return;
      this.state = apply(this.state, { e: "layout_set", workspace_id, layout: l });
      this.notify(true);
    };
    const took = this.own.changed(workspace_id, layout, this.state?.layouts[workspace_id]);
    show(layout);
    // One at a time for an older daemon: it works on the requests of a connection side by side, and
    // the older of two could be the last to be saved. (One that numbers input keeps their order itself.)
    const before = this.has(TYPED_ONCE) ? undefined : this.saving.get(workspace_id);
    const sent = before ? before.then(() => this.request<T>(r)) : this.request<T>(r);
    const over = sent.then(
      () => {},
      () => {},
    );
    this.saving.set(workspace_id, over);
    void over.then(() => this.saving.get(workspace_id) === over && this.saving.delete(workspace_id));
    return sent.catch((e: unknown) => {
      const back = took.refused();
      if (back) show(back);
      throw e;
    });
  }

  private request<T>(r: Request): Promise<T> {
    return new Promise<T>((resolve, reject) =>
      this.whenLive(REQUEST_WAIT, (t) => {
        if (t) this.send(t, r, resolve as (v: unknown) => void, reject);
        else reject(new Error(this.closed ? "offline" : "Not connected to the computer. Try again in a moment."));
      }),
    );
  }

  private send(t: Transport, r: Request, resolve: (v: unknown) => void, reject: (e: Error) => void) {
    const id = this.nextId++;
    this.pending.set(id, { resolve, reject });
    const text = JSON.stringify({ t: "req", id, req: r });
    const limit = t.limit ?? MAX_MESSAGE;
    if (text.length * 3 > limit && new TextEncoder().encode(text).length > limit) {
      this.pending.delete(id);
      return reject(new RequestError({ code: "bad_request", message: "That is too big to send at once." }));
    }
    this.drained = drainedBy(this.drained, text.length);
    t.send(text);
  }

  /** Streams a session's terminal into `sink` until the returned function is called. */
  attach(sid: string, sink: TermSink): () => void {
    let a = this.terms.get(sid);
    if (!a) {
      a = { sinks: new Set(), seq: 0 };
      this.terms.set(sid, a);
      a.sinks.add(sink);
      void this.doAttach(sid);
    } else {
      a.sinks.add(sink);
      // A second view of the same terminal needs its own snapshot.
      void this.doAttach(sid);
    }
    return () => {
      const cur = this.terms.get(sid);
      if (!cur) return;
      cur.sinks.delete(sink);
      if (cur.sinks.size === 0) {
        this.terms.delete(sid);
        this.req({ m: "term_detach", p: { sid } }).catch(() => {});
      }
    };
  }

  /** Re-attach after the session process restarted. */
  reattach(sid: string) {
    if (this.terms.has(sid)) void this.doAttach(sid);
  }

  private reattachAll() {
    for (const sid of this.terms.keys()) void this.doAttach(sid);
    for (const key of this.cvs.keys()) void this.doAttachCv(key);
  }

  /**
   * Streams a Claude session's conversation into `sink` until the returned function is called.
   * `opts.agent`: a subagent's own transcript (`CvTask.id`) instead of the main conversation.
   */
  attachCv(sid: string, sink: CvSink, opts?: { agent?: string }): () => void {
    const key = cvKey(sid, opts?.agent);
    let a = this.cvs.get(key);
    if (!a) {
      a = { sinks: new Set(), gen: 0, sid, agent: opts?.agent };
      this.cvs.set(key, a);
    }
    a.sinks.add(sink);
    void this.doAttachCv(key);
    return () => {
      const cur = this.cvs.get(key);
      if (!cur) return;
      cur.sinks.delete(sink);
      if (cur.sinks.size === 0) {
        this.cvs.delete(key);
        this.req({ m: "cv_detach", p: cur.agent ? { sid, agent: cur.agent } : { sid } }).catch(() => {});
      }
    };
  }

  /** Makes the CLI do something (mode, answer, background, rewind, …); the daemon types the keys. */
  cvAction(sid: string, action: CvAction): Promise<void> {
    return this.req<null>({ m: "cv_action", p: { sid, action } }).then(() => undefined);
  }

  /** The end of a background task's output (`CvTask.output_file`). */
  cvTaskOutput(sid: string, task: string, max?: number): Promise<CvTextResult> {
    return this.req<CvTextResult>({ m: "cv_task_output", p: max ? { sid, task, max } : { sid, task } });
  }

  /** A text file the conversation named (plan file, saved full output). */
  cvFile(sid: string, path: string): Promise<CvTextResult> {
    return this.req<CvTextResult>({ m: "cv_file", p: { sid, path } });
  }

  private async doAttachCv(key: string) {
    const a = this.cvs.get(key);
    if (!a) return;
    const gen = ++a.gen;
    try {
      // `features`: event kinds this client handles beyond the original four (the daemon holds them back otherwise).
      const p = a.agent ? { sid: a.sid, agent: a.agent, features: CV_FEATURES } : { sid: a.sid, features: CV_FEATURES };
      const r = await this.req<CvAttachResult>({ m: "cv_attach", p });
      if (this.cvs.get(key) !== a || a.gen !== gen) return;
      // Every view of it, not only the one that asked (the Agents page beside the pane): the daemon
      // starts one new stream here, and what the old one still had to say, a question maybe, is only
      // in this page.
      for (const s of a.sinks) s.reset(r);
    } catch {
      // retried on the next reconnect
    }
  }

  private async doAttach(sid: string) {
    const a = this.terms.get(sid);
    if (!a) return;
    const run = (async () => {
      try {
        const r = await this.req<AttachResult>({ m: "term_attach", p: { sid } });
        const cur = this.terms.get(sid);
        if (cur !== a) return;
        a.seq = r.seq;
        a.pending = undefined;
        for (const s of a.sinks) s.reset(r.snapshot, r.cols, r.rows);
      } catch {
        a.pending = undefined;
      }
    })();
    a.pending = run;
    await run;
  }

  /** Types into a terminal; see `type`. */
  write(sid: string, data: string) {
    this.type(sid, data).catch(() => {});
  }

  /**
   * Types into a terminal, resolved once the computer has it. Input arrives in the order it was
   * typed and exactly once: what was on its way when the connection dropped is sent again (the
   * computer knows it by its number), and what is typed meanwhile follows. After `REQUEST_WAIT`
   * without a connection all of it is dropped (`onLostInput`): half a line, or an Enter meant for
   * a question that is long gone, would be worse than nothing. For the same reason nothing typed
   * for a terminal that ended with its service goes into the new one (`startedAnew`).
   */
  type(sid: string, data: string): Promise<void> {
    if (!data) return Promise.resolve();
    if (this.closed) return Promise.reject(new Error("offline"));
    if (data.length > MAX_TYPED) {
      this.lostInput("too_much");
      return Promise.reject(new Error("That is too much text for a terminal."));
    }
    const at = Date.now();
    const cut = this.cut.get(sid);
    if (cut && at < cut.until) {
      cut.until = at + RETYPE_PAUSE;
      if (!cut.told) this.lostInput("restarted");
      cut.told = true;
      return Promise.reject(new Error("The terminal started anew. Type it again."));
    }
    this.cut.delete(sid);
    this.lines.set(sid, { at, open: leavesLineOpen(data) ?? this.lines.get(sid)?.open ?? false });
    return new Promise((resolve, reject) => {
      const q = this.typed.get(sid) ?? [];
      this.typed.set(sid, q);
      // A big paste goes in pieces: one message of it would hold up everything else, or be too big.
      for (let i = 0; i < data.length; ) {
        let end = Math.min(i + TYPED_PIECE, data.length);
        if (end < data.length && isHighSurrogate(data, end - 1)) end--;
        const last = end === data.length;
        q.push({ n: ++this.typedN, data: data.slice(i, end), at, sent: false, tried: false, done: [{ resolve: last ? resolve : () => {}, reject }] });
        i = end;
      }
      this.pump(sid);
    });
  }

  private lostInput(why: LostInput) {
    for (const l of this.lostInputListeners) l(why);
  }

  /**
   * Hello from a daemon: if it is not the one from before, its terminals are new ones, with an empty
   * line. The rest of a line that began in the old one would be a command of its own, so what waits
   * is dropped, and what follows too until the typing pauses. Returns whether it is surely the one from
   * before (an older one does not say).
   */
  private startedAnew(run: string): boolean {
    const before = this.run;
    this.run = run;
    if (before === null || before === run) return !!run;
    const now = Date.now();
    let lost = false;
    for (const sid of new Set([...this.lines.keys(), ...this.typed.keys()])) {
      const line = this.lines.get(sid);
      const told = !!line?.open || this.typed.has(sid);
      if (told || (line && now - line.at < JUST_TYPED)) this.cut.set(sid, { until: now + RETYPE_PAUSE, told });
      lost ||= told;
      this.dropTyped(sid, new Error("The terminal started anew. Type it again."));
    }
    this.lines.clear();
    if (lost) this.lostInput("restarted");
    return false;
  }

  /** The connection is back: input goes on where it stopped, or is dropped when it is too old. */
  private flushTyped() {
    let lost = false;
    for (const [sid, q] of [...this.typed]) {
      if (q[0] && Date.now() - q[0].at > REQUEST_WAIT) {
        lost = true;
        this.dropTyped(sid, new Error("Not connected to the computer. Type it again."));
      } else this.pump(sid);
    }
    if (lost) this.lostInput("away");
  }

  private dropTyped(sid: string, e: Error) {
    const q = this.typed.get(sid) ?? [];
    this.typed.delete(sid);
    for (const x of q) for (const d of x.done) d.reject(e);
  }

  /** Sends what may go now. An older computer mixes up input it gets at the same time: one message
   * after the other then, with everything typed meanwhile in the next one. */
  private pump(sid: string) {
    const q = this.typed.get(sid);
    if (!q || !this.t || !this.live) return;
    const numbered = this.has(TYPED_ONCE);
    const room = numbered ? IN_FLIGHT : 1;
    let away = q.filter((x) => x.sent).length;
    for (let i = away; i < q.length && away < room; i++, away++) {
      const x = q[i]!;
      // The last free place takes along what waits behind it. Enter stays on its own: agents take
      // text and Enter in one piece for a paste.
      if (away === room - 1 && !x.tried && x.data !== "\r") {
        let end = i + 1;
        while (end < q.length && !q[end]!.tried && q[end]!.data !== "\r" && x.data.length < 64_000) {
          const y = q[end++]!;
          x.data += y.data;
          x.n = y.n;
          x.done.push(...y.done);
        }
        q.splice(i + 1, end - i - 1);
      }
      x.sent = x.tried = true;
      const taken = (e?: Error) => {
        if (!q.includes(x)) return;
        q.splice(q.indexOf(x), 1);
        for (const d of x.done) if (e) d.reject(e); else d.resolve();
        if (!q.length && this.typed.get(sid) === q) this.typed.delete(sid);
        else this.pump(sid);
      };
      const failed = (e: Error) => {
        if (e instanceof RequestError) return taken(e);
        // The connection dropped before the answer. Without numbers nobody knows whether it
        // arrived, and the rest would be missing its start.
        if (numbered) x.sent = false;
        else this.dropTyped(sid, e);
      };
      this.send(this.t, { m: "term_write", p: numbered ? { sid, data: x.data, typist: this.typist, n: x.n } : { sid, data: x.data } }, () => taken(), failed);
      // The transport may have failed at once.
      if (!this.t || !this.live) return;
    }
  }
}

const isHighSurrogate = (s: string, i: number) => (s.charCodeAt(i) & 0xfc00) === 0xd800;

/** Whether a line without its Enter stands in the terminal after `data`; null: it says nothing about that. */
function leavesLineOpen(data: string): boolean | null {
  if (data.includes("\x1b[201~")) return true; // a paste: not sent off yet, whatever it ends with
  const text = data.replace(/\x1b(?:\[[0-9;?<]*[ -/]*[@-~]|O.|\][^\x07\x1b]*(?:\x07|\x1b\\)?)/g, "");
  if (!text) return null; // arrows, or the terminal answering a question
  return !/[\r\n\x03\x04\x15]$/.test(text); // Enter, Ctrl-C, Ctrl-D, Ctrl-U
}

/** Map key of a Claude view stream: the session, or one of its subagents. */
export const cvKey = (sid: string, agent?: string | null) => (agent ? `${sid}|${agent}` : sid);

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Local daemon over WebSocket. */
export function webSocketTransport(url: string): Promise<Transport> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const t: Transport = {
      send: (text) => ws.readyState === WebSocket.OPEN && ws.send(text),
      close: () => ws.close(),
      sending: () => ws.bufferedAmount,
      onmessage: null,
      onclose: null,
    };
    let opened = false;
    ws.onopen = () => {
      opened = true;
      resolve(t);
    };
    ws.onmessage = (e) => t.onmessage?.(typeof e.data === "string" ? e.data : "");
    ws.onclose = (e) => {
      if (!opened) reject(new Error(`websocket closed (${e.code})`));
      else t.onclose?.(e.reason || String(e.code));
    };
  });
}
