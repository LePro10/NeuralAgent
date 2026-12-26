// Remote client for phones and browsers: the account at the relay, pairing, the relay
// connection, and an end-to-end sealed transport to a computer that `DaemonClient` uses like
// the local WebSocket. Shared by the web remote (/app) and the Android app.
import { b64, clientStart, exportPublic, fingerprint, generateStaticKey, importPrivateRaw, unb64, type Session } from "@neuralagent/crypto";
import { drainedBy, SEND_STALL, type Transport } from "@neuralagent/protocol";
import { exclusive } from "./exclusive.ts";

// ───────────── storage ─────────────

/** Small string storage (localStorage on the web, memory in tests). All tabs of a browser share it. */
export interface Store {
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<void>;
}

/** Keeps this device's X25519 key; on the web a non-extractable key in IndexedDB. */
export interface KeyStore {
  /** A new key in the form this store can keep (default: non-extractable). */
  generate?(): Promise<CryptoKeyPair>;
  load(): Promise<CryptoKeyPair | null>;
  save(key: CryptoKeyPair): Promise<void>;
  clear(): Promise<void>;
}

export function memoryStore(): Store {
  const m = new Map<string, string>();
  return {
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => void (v === null ? m.delete(k) : m.set(k, v)),
  };
}

export function localStore(prefix = "na-remote:"): Store {
  return {
    get: async (k) => localStorage.getItem(prefix + k),
    set: async (k, v) => (v === null ? localStorage.removeItem(prefix + k) : localStorage.setItem(prefix + k, v)),
  };
}

export function memoryKeyStore(): KeyStore {
  let key: CryptoKeyPair | null = null;
  return { load: async () => key, save: async (k) => void (key = k), clear: async () => void (key = null) };
}

/**
 * The browser's key store. IndexedDB keeps CryptoKey objects as they are, so the private key
 * never becomes bytes. Some browsers can't store them (WebKit in some modes stores nothing):
 * then the private key is kept as bytes in `fallback`, which is no worse than the token next to it.
 */
export function webKeyStore(fallback: Store, name = "neuralagent-remote"): KeyStore {
  const db = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => r.result.createObjectStore("keys");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  const tx = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest): Promise<T> => {
    const d = await db();
    return new Promise<T>((resolve, reject) => {
      const r = f(d.transaction("keys", mode).objectStore("keys"));
      r.onsuccess = () => resolve(r.result as T);
      r.onerror = () => reject(r.error);
    });
  };
  const idbGet = () => tx<CryptoKeyPair | undefined>("readonly", (s) => s.get("device")).catch(() => undefined);
  let idbWorks: Promise<boolean> | null = null;
  const probe = () =>
    (idbWorks ??= (async () => {
      try {
        if ((await idbGet())?.privateKey) return true;
        const k = await generateStaticKey();
        await tx("readwrite", (s) => s.put(k, "probe"));
        const back = await tx<CryptoKeyPair | undefined>("readonly", (s) => s.get("probe"));
        await tx("readwrite", (s) => s.delete("probe"));
        return !!back?.privateKey;
      } catch {
        return false;
      }
    })());
  return {
    generate: async () => generateStaticKey(!(await probe())),
    load: async () => {
      const k = await idbGet();
      if (k?.privateKey) return k;
      const d = await fallback.get("key");
      return d ? importPrivateRaw(unb64(d)) : null;
    },
    save: async (k) => {
      if (await probe()) return void (await tx("readwrite", (s) => s.put(k, "device")));
      const jwk = await crypto.subtle.exportKey("jwk", k.privateKey);
      await fallback.set("key", jwk.d!);
    },
    clear: async () => {
      await tx("readwrite", (s) => s.delete("device")).catch(() => {});
      await fallback.set("key", null);
    },
  };
}

// ───────────── account ─────────────

export type AccountStatus = "pending" | "approved" | "denied" | "blocked";

export interface RelayUser {
  id: string;
  email: string;
  name: string;
  avatar?: string | null;
  status: AccountStatus;
  is_admin: boolean;
  remote: boolean;
}

export interface RelayDevice {
  id: string;
  name: string;
  platform: string;
  kind: "host" | "client";
  pubkey?: string | null;
  online: boolean;
  last_seen: number;
  created_at: number;
}

interface Saved {
  device_id: string;
  refresh: string;
  user: RelayUser;
  /** Computers whose key this device trusts (id → base64url key). */
  hosts: Record<string, string>;
}

interface Tokens {
  access: string;
  refresh: string;
  expires_in: number;
  device_id: string;
  user: RelayUser;
}

export class RemoteError extends Error {
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export interface AccountOptions {
  /** Relay origin, e.g. `https://agent.neuralhub.dev`. */
  relay: string;
  store: Store;
  keys: KeyStore;
  /** How this device shows up in the account's device list. */
  device: { name: string; platform: "web" | "android" | "ios"; version?: string; os?: string };
}

const randomB64 = (n: number) => b64(crypto.getRandomValues(new Uint8Array(n)));
const s256 = async (v: string) => b64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v))));

/**
 * This device's account at the relay. Every tab of a browser is the same device and shares what is in the
 * store: the store is the truth, `saved` this tab's last look at it. Refresh tokens rotate and the relay
 * takes an old one for a stolen one, so whoever uses or changes the stored sign-in does it `alone`, starting
 * from what is stored at that moment.
 */
export class RemoteAccount {
  readonly relay: string;
  /** Counts the sign-ins made in this tab: a connection from before one belongs to the former sign-in. */
  signIns = 0;
  private saved: Saved | null = null;
  /** `saved` as it was read or written. */
  private raw: string | null = null;
  private accessToken: { token: string; until: number } | null = null;
  private refreshing: Promise<string> | null = null;
  private key: CryptoKeyPair | null = null;
  private listeners = new Set<() => void>();

  private o: AccountOptions;

  private constructor(o: AccountOptions) {
    this.o = o;
    this.relay = o.relay.replace(/\/$/, "");
  }

  static async open(o: AccountOptions): Promise<RemoteAccount> {
    const a = new RemoteAccount(o);
    await a.sync();
    return a;
  }

  get signedIn() {
    return !!this.saved;
  }
  get user() {
    return this.saved?.user ?? null;
  }
  get deviceId() {
    return this.saved?.device_id ?? null;
  }
  trustedKey(host: string) {
    return this.saved?.hosts[host] ?? null;
  }

  onChange(l: () => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }

  private alone<T>(f: () => Promise<T>): Promise<T> {
    return exclusive("na-remote:account", f);
  }

  /** What is stored now; another tab may have renewed it, signed out or signed in. */
  private async sync(): Promise<Saved | null> {
    const raw = await this.o.store.get("account");
    if (raw !== this.raw) this.adopt(raw, raw ? (JSON.parse(raw) as Saved) : null);
    return this.saved;
  }

  private adopt(raw: string | null, saved: Saved | null) {
    if (saved?.device_id !== this.saved?.device_id) this.accessToken = null;
    this.raw = raw;
    this.saved = saved;
    for (const l of this.listeners) l();
  }

  /** Stores the next state; only `alone`. */
  private async write(next: Saved | null) {
    const raw = next ? JSON.stringify(next) : null;
    if (raw === this.raw) return;
    await this.o.store.set("account", raw);
    this.adopt(raw, next);
  }

  /** Changes a part of what is stored, whatever other tabs did to the rest. */
  private change(f: (now: Saved | null) => Saved | null) {
    return this.alone(async () => this.write(f(await this.sync())));
  }

  /** The key the computers check in every handshake; created on first use. */
  async deviceKey(): Promise<CryptoKeyPair> {
    return (this.key ??= await this.alone(async () => {
      let k = await this.o.keys.load();
      if (!k) {
        k = (await this.o.keys.generate?.()) ?? (await generateStaticKey());
        await this.o.keys.save(k);
      }
      return k;
    }));
  }

  private async newDevice() {
    return { ...this.o.device, kind: "client", pubkey: b64(await exportPublic(await this.deviceKey())) };
  }

  private async http(method: string, path: string, body?: unknown, bearer?: string): Promise<any> {
    const res = await fetch(this.relay + path, {
      method,
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).catch(() => {
      throw new RemoteError("The relay is not reachable. Check your connection.");
    });
    const v = await res.json().catch(() => null);
    if (!res.ok) throw new RemoteError(v?.error ?? `The relay answered ${res.status}`, res.status);
    return v;
  }

  /** Keeps new tokens (and a computer's key, when one was just checked); only `alone`. */
  private async took(t: Tokens, trusted: Record<string, string> = {}) {
    const hosts = { ...(await this.sync())?.hosts, ...trusted };
    await this.write({ device_id: t.device_id, refresh: t.refresh, user: t.user, hosts });
    this.accessToken = { token: t.access, until: Date.now() + (t.expires_in - 60) * 1000 };
  }

  /** `took` for a new sign-in; the relay ended the one before if it was this device's. */
  private async signedInWith(t: Tokens, trusted?: Record<string, string>) {
    this.signIns++;
    await this.took(t, trusted);
  }

  /** Step 1 of signing in: where to send the browser. `redirect` must be on the relay's list. */
  async signInUrl(provider: string, redirect: string, extra: Record<string, string> = {}): Promise<string> {
    const verifier = randomB64(32);
    const state = randomB64(18);
    await this.o.store.set("flow", JSON.stringify({ verifier, state, redirect }));
    const q = new URLSearchParams({ redirect_uri: redirect, state, code_challenge: await s256(verifier), code_challenge_method: "S256", ...extra });
    return `${this.relay}/auth/${provider}/start?${q}`;
  }

  /** Step 2: the browser came back with `?code&state` (or `?error`). */
  async finishSignIn(params: URLSearchParams, message?: string): Promise<RelayUser> {
    const flow = JSON.parse((await this.o.store.get("flow")) ?? "null") as { verifier: string; state: string; redirect: string } | null;
    await this.o.store.set("flow", null);
    if (params.get("error")) throw new RemoteError(`Sign-in failed: ${params.get("error")}`);
    if (!flow || params.get("state") !== flow.state) throw new RemoteError("This sign-in link expired. Please try again.");
    const device = await this.newDevice();
    return this.alone(async () => {
      const t: Tokens = await this.http("POST", "/api/auth/exchange", {
        code: params.get("code"),
        verifier: flow.verifier,
        redirect_uri: flow.redirect,
        message,
        device,
      });
      await this.signedInWith(t);
      return t.user;
    });
  }

  /**
   * Adds this device with a code from a computer's QR (`#c=…&h=…&f=…`). The computer's key
   * must match the fingerprint in the QR, so a relay that swapped keys is caught here.
   */
  async pair(code: string, hostId: string, fp: string): Promise<{ id: string; name: string }> {
    const bearer = await this.access().catch(() => undefined);
    const device = await this.newDevice();
    return this.alone(async () => {
      const r = await this.http("POST", "/api/pair/redeem", { code, device }, bearer);
      const t = r.tokens as Tokens;
      const host = r.host as { id: string; name: string; pubkey: string };
      if (host.id !== hostId || (await fingerprint(unb64(host.pubkey))) !== fp) {
        // Pairing replaced this device's sign-in: go on with the new one if it is the same account.
        if ((await this.sync())?.user.id === t.user.id) await this.signedInWith(t);
        throw new RemoteError("The computer's key does not match the code. Do not use this connection.");
      }
      await this.signedInWith(t, { [host.id]: host.pubkey });
      return { id: host.id, name: host.name };
    });
  }

  /** A valid access token; refreshes (once at a time) when needed. */
  async access(): Promise<string> {
    if (!(await this.sync())) throw new RemoteError("Not signed in", 401);
    return this.validAccess() ?? (this.refreshing ??= this.alone(() => this.refresh()).finally(() => (this.refreshing = null)));
  }

  private validAccess() {
    return this.accessToken && this.accessToken.until > Date.now() ? this.accessToken.token : null;
  }

  private async refresh(): Promise<string> {
    let s = await this.sync();
    while (s) {
      // Pairing in this tab may have brought a new one while this waited.
      const have = this.validAccess();
      if (have) return have;
      try {
        const t: Tokens = await this.http("POST", "/api/auth/refresh", {
          refresh: s.refresh,
          // Shown to the admin next to this device, for support.
          version: this.o.device.version,
          os: this.o.device.os,
        });
        await this.took(t);
        return t.access;
      } catch (e) {
        if (!(e instanceof RemoteError) || e.status !== 401) throw e;
        // Refused. A tab that does not wait for its turn (an older version of this page) may have
        // stored another token meanwhile: that one counts. Otherwise the sign-in is over.
        const used: string = s.refresh;
        s = await this.sync();
        if (s && s.refresh !== used) continue;
        await this.write(null);
        throw e;
      }
    }
    throw new RemoteError("Not signed in", 401);
  }

  /** Forget the access token (the relay restarted or said "sign in again"). */
  dropAccess() {
    this.accessToken = null;
  }

  async setUser(user: RelayUser) {
    await this.change((now) => (now?.user.id === user.id ? { ...now, user } : now));
  }

  /** Trust a computer's key the first time it is seen (sign-in without QR). */
  async trust(host: string, key: string) {
    if (this.trustedKey(host)) return;
    await this.change((now) => (now && !now.hosts[host] ? { ...now, hosts: { ...now.hosts, [host]: key } } : now));
  }

  async api(method: string, path: string, body?: unknown): Promise<any> {
    try {
      return await this.http(method, path, body, await this.access());
    } catch (e) {
      if (!(e instanceof RemoteError) || e.status !== 401 || !this.saved) throw e;
      this.dropAccess();
      return this.http(method, path, body, await this.access());
    }
  }

  async signOut() {
    await this.api("POST", "/api/auth/logout").catch(() => {});
    await this.forget();
  }

  /** Local sign-out (the relay already dropped this device); with `device` only if it is still that one. */
  async forget(device?: string) {
    await this.change((now) => (device && now?.device_id !== device ? now : null));
  }
}

// ───────────── relay connection ─────────────

export type LinkStatus = "signed_out" | "connecting" | "online" | "offline" | "waiting" | "blocked";

interface Envelope {
  k: "hs1" | "hs2" | "d" | "bye";
  sid: string;
  [k: string]: unknown;
}

/** Relay heartbeat: a ping after this much silence (the relay answers `pong`)… */
export const RELAY_PING_EVERY = 15_000;
/** …and a socket silent this long after a ping is dead. */
export const RELAY_PING_TIMEOUT = 8_000;
/** After the app comes back (or the network changes) the check is quicker. */
export const RELAY_WAKE_TIMEOUT = 3_000;
/** A computer that does not finish the handshake in this time is not answering. */
export const HANDSHAKE_TIMEOUT = 10_000;

interface Pending {
  host: string;
  onEnv: (e: Envelope) => void;
  onGone: (why: string) => void;
}

/**
 * The one WebSocket to the relay. Keeps itself connected while signed in, tracks the account's
 * devices, and carries sealed sessions to computers (`transport`).
 */
export class RelayLink {
  status: LinkStatus = "connecting";
  devices: RelayDevice[] = [];
  error: string | null = null;
  private ws: WebSocket | null = null;
  private sessions = new Map<string, Pending>();
  private listeners = new Set<() => void>();
  private backoff = 1000;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private opening = false;
  private visible = true;
  /**
   * Another tab of this browser took the connection over; wait until this one is looked at. Kept as the
   * sign-in (`account.signIns`) it happened to: a new one in this tab connects again.
   */
  private elsewhere: number | null = null;
  /** Resolves while the socket is up and the account may route; sessions wait for it. */
  private ready: Promise<void> | null = null;
  private isReady = false;
  private markReady: () => void = () => {};
  /** Heartbeat: last frame in, deadline of an unanswered ping, whether this relay answers pings. */
  private lastIn = 0;
  private deadline = 0;
  private pongs = false;
  private lastTick = 0;
  private lastOut = 0;
  private outMoved = 0;
  private drained = 0;
  private beat: ReturnType<typeof setInterval> | undefined;

  readonly account: RemoteAccount;

  constructor(account: RemoteAccount) {
    this.account = account;
    this.unready();
    account.onChange(() => {
      if (account.signedIn) return;
      if (this.ws) this.ws.close();
      else if (this.timer && !this.stopped) this.retry("");
    });
  }

  private get parked() {
    return this.elsewhere === this.account.signIns;
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  private changed() {
    for (const l of this.listeners) l();
  }
  private set(status: LinkStatus, error: string | null = null) {
    this.status = status;
    this.error = error;
    this.changed();
  }

  get hosts() {
    return this.devices.filter((d) => d.kind === "host");
  }

  /** Connects if not connected yet; safe to call again (e.g. right after signing in). */
  start() {
    this.stopped = false;
    if (this.opening || (this.ws && this.ws.readyState <= WebSocket.OPEN)) return;
    clearTimeout(this.timer);
    void this.connect();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    clearInterval(this.beat);
    this.ws?.close();
  }

  /**
   * The app came back to the foreground or the network changed: reconnect now if the socket is
   * down (no waiting out the backoff), or check quickly that an open one still answers.
   */
  wake() {
    if (this.stopped || !this.account.signedIn || this.parked) return;
    const ws = this.ws;
    if (ws && ws.readyState === WebSocket.OPEN) {
      if (this.pongs) this.ping(RELAY_WAKE_TIMEOUT);
      return;
    }
    if (this.opening || ws?.readyState === WebSocket.CONNECTING) return;
    clearTimeout(this.timer);
    this.backoff = 250;
    void this.connect();
  }

  private ping(timeout: number) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    const until = Date.now() + timeout;
    if (!this.deadline || until < this.deadline) this.deadline = until;
    this.ws.send(JSON.stringify({ t: "ping" }));
    // Judge right at the deadline, not on the next tick.
    setTimeout(this.tick, timeout + 50);
  }

  private tick = () => {
    const now = Date.now();
    const slept = this.lastTick && now - this.lastTick > RELAY_PING_EVERY * 2;
    this.lastTick = now;
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    // Background: timers are throttled, no verdicts; coming back calls `wake`.
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      this.deadline = 0;
      return;
    }
    // An upload still draining on a slow uplink: the pong waits behind it. Wait while it moves.
    const out = ws.bufferedAmount ?? 0;
    if (!out || out < this.lastOut) this.outMoved = now;
    this.lastOut = out;
    // Only a relay that answers pings can be judged by them (older relays ignore them).
    if (this.pongs && this.deadline && now > this.deadline) {
      const busy = (out > 0 && now - this.outMoved < SEND_STALL) || now < this.drained;
      if (busy) this.deadline = now + 1000;
      else return this.dead(ws);
    }
    if (slept) this.ping(RELAY_WAKE_TIMEOUT);
    else if (!this.deadline && now - this.lastIn >= RELAY_PING_EVERY) this.ping(RELAY_PING_TIMEOUT);
  };

  /** The socket stopped answering: drop it now (a dead socket's own close can take minutes). */
  private dead(ws: WebSocket) {
    ws.onclose = null;
    ws.onmessage = null;
    try {
      ws.close();
    } catch {}
    if (this.ws === ws) this.ws = null;
    this.backoff = 250;
    this.retry("The relay stopped answering", 0);
  }

  private unready() {
    if (this.ready && !this.isReady) return;
    this.isReady = false;
    this.ready = new Promise((r) => {
      this.markReady = () => {
        this.isReady = true;
        r();
      };
    });
  }

  private retry(why: string, delay = this.backoff) {
    clearInterval(this.beat);
    this.deadline = 0;
    // Sessions opened from now on wait for the next connection.
    this.unready();
    for (const [sid, s] of this.sessions) {
      this.sessions.delete(sid);
      s.onGone(why);
    }
    if (this.stopped) return;
    if (!this.account.signedIn) return this.set("signed_out");
    if (this.parked) return this.set("offline", "NeuralAgent is open in another tab or window.");
    if (this.status !== "waiting" && this.status !== "blocked") this.set("offline", why);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.connect(), delay);
    this.backoff = Math.min(this.backoff * 2, 30000);
  }

  private async connect() {
    if (this.stopped) return;
    if (!this.account.signedIn) return this.set("signed_out");
    if (this.status !== "waiting" && this.status !== "blocked") this.set("connecting");
    let token: string;
    this.opening = true;
    try {
      token = await this.account.access();
    } catch (e) {
      this.opening = false;
      if (!this.account.signedIn) return this.set("signed_out", (e as Error).message);
      if (e instanceof RemoteError && e.status === 403) return this.set("blocked");
      return this.retry((e as Error).message);
    }
    this.opening = false;
    if (this.stopped) return;
    const { signIns, deviceId } = this.account;
    const ws = new WebSocket(this.account.relay.replace(/^http/, "ws") + "/ws");
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: "auth", token }));
      if (!this.visible) ws.send(JSON.stringify({ t: "visible", v: false }));
      this.lastIn = this.lastTick = Date.now();
      this.deadline = 0;
      clearInterval(this.beat);
      this.beat = setInterval(this.tick, 2_000);
    };
    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      this.retry("Connection to the relay lost");
    };
    ws.onmessage = (e) => {
      this.lastIn = Date.now();
      this.deadline = 0;
      let m: any;
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      this.onFrame(m, signIns, deviceId);
    };
  }

  private onUser(user: RelayUser) {
    void this.account.setUser(user);
    if (user.status === "approved" && user.remote) {
      this.backoff = 250;
      this.set("online");
      this.markReady();
    } else if (user.status === "blocked" || user.status === "denied") {
      this.set("blocked", user.status === "denied" ? "This request was not approved." : "This account is blocked.");
    } else {
      this.set("waiting", user.status === "approved" ? "Remote access is switched off for this account." : null);
    }
  }

  /** A frame on the connection that was opened as this device, by this sign-in. */
  private onFrame(m: any, signIns: number, deviceId: string | null) {
    switch (m.t) {
      case "pong":
        this.pongs = true;
        break;
      case "ready":
      case "account":
        this.onUser(m.user as RelayUser);
        // Learn whether this relay answers pings (older ones do not).
        if (m.t === "ready" && !this.pongs) this.ping(RELAY_PING_TIMEOUT);
        break;
      case "presence": {
        this.devices = m.devices as RelayDevice[];
        for (const [sid, s] of this.sessions) {
          if (!this.devices.some((d) => d.id === s.host && d.online)) {
            this.sessions.delete(sid);
            s.onGone("The computer went offline");
          }
        }
        this.changed();
        break;
      }
      case "route": {
        let env: Envelope;
        try {
          env = JSON.parse(m.env);
        } catch {
          return;
        }
        const s = this.sessions.get(env.sid);
        if (s && s.host === m.from) s.onEnv(env);
        break;
      }
      case "undeliverable":
        for (const [sid, s] of this.sessions) {
          if (s.host === m.to) {
            this.sessions.delete(sid);
            s.onGone("The computer is not reachable");
          }
        }
        break;
      case "revoked": {
        const reason = String(m.reason ?? "");
        if (reason === "sign in again") this.account.dropAccess();
        else if (reason.includes("signed out") || reason.includes("deleted")) void this.account.forget(deviceId ?? undefined);
        else if (reason.includes("blocked")) this.set("blocked", "This account is blocked.");
        // Tabs share the device: do not fight over the one connection.
        else if (reason.includes("elsewhere")) {
          this.elsewhere = signIns;
          // It was the connection from before this tab signed in again: open the new one at once.
          if (!this.parked) this.backoff = 250;
        }
        break;
      }
    }
  }

  /** Whether the user is looking at this device. The relay only pushes to devices that are not. */
  setVisible(v: boolean) {
    if (this.visible === v) return;
    this.visible = v;
    if (v && this.parked) {
      this.elsewhere = null;
      this.backoff = 250;
      this.start();
    }
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "visible", v }));
  }

  /** False when the socket is not open: the envelope was not sent. */
  private route(to: string, env: Envelope): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    const text = JSON.stringify({ t: "route", to, env: JSON.stringify(env) });
    this.drained = drainedBy(this.drained, text.length);
    ws.send(text);
    return true;
  }

  /**
   * Opens a sealed session to a computer: `DaemonClient` gets it as its transport. The
   * computer's key is the one pinned at pairing (or, signed in without a QR, the one first
   * seen, then pinned); a different key is refused.
   */
  transport(hostId: string): () => Promise<Transport> {
    return async () => {
      let wait: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([this.ready!, new Promise((_, rej) => (wait = setTimeout(() => rej(new Error("Relay not connected")), 15000)))]).finally(() =>
        clearTimeout(wait),
      );
      const host = this.devices.find((d) => d.id === hostId);
      if (!host?.online || !host.pubkey) throw new Error("This computer is offline");
      await this.account.trust(hostId, host.pubkey);
      // Another tab may have pinned it first.
      const pinned = this.account.trustedKey(hostId);
      if (pinned && pinned !== host.pubkey) throw new Error("This computer's key changed. Pair it again with a QR code.");
      const hs = await clientStart(await this.account.deviceKey(), unb64(host.pubkey));
      const sid = randomB64(12);
      const dec = new TextDecoder();
      const enc = new TextEncoder();
      return new Promise<Transport>((resolve, reject) => {
        let session: Session | null = null;
        let closed = false;
        const t: Transport = {
          send: (text) => {
            if (closed || !session) return;
            void session.seal(enc.encode(text)).then((ct) => {
              // The relay socket went away under this session: end it now, not on a timeout.
              if (!closed && !this.route(hostId, { k: "d", sid, ct: b64(ct) })) gone("Connection to the relay lost");
            });
          },
          close: () => {
            if (closed) return;
            closed = true;
            this.sessions.delete(sid);
            this.route(hostId, { k: "bye", sid });
          },
          stale: () => this.wake(),
          sending: () => this.ws?.bufferedAmount ?? 0,
          // The relay takes 16 MiB; sealing and base64 add a good third.
          limit: 11 << 20,
          onmessage: null,
          onclose: null,
        };
        const timeout = setTimeout(() => gone("The computer did not answer"), HANDSHAKE_TIMEOUT);
        const gone = (why: string) => {
          clearTimeout(timeout);
          if (closed) return;
          closed = true;
          this.sessions.delete(sid);
          if (session) t.onclose?.(why);
          else reject(new Error(why));
        };
        this.sessions.set(sid, {
          host: hostId,
          onGone: gone,
          onEnv: (e) => {
            if (e.k === "hs2" && !session) {
              hs.finish(unb64(String(e.f))).then((s) => {
                clearTimeout(timeout);
                session = s;
                resolve(t);
              }, () => gone("Handshake failed"));
            } else if (e.k === "d" && session) {
              session.open(unb64(String(e.ct))).then(
                (pt) => !closed && t.onmessage?.(dec.decode(pt)),
                () => {
                  t.close();
                  gone("A message could not be decrypted");
                },
              );
            } else if (e.k === "bye") {
              gone("The computer closed the session");
            }
          },
        });
        if (!this.route(hostId, { k: "hs1", sid, e: b64(hs.e), c: b64(hs.c) })) gone("Relay not connected");
      });
    };
  }
}

/** Reads a pairing link's fragment (`/app/pair#c=…&h=…&f=…`). */
export function parsePairLink(hash: string): { code: string; host: string; fp: string } | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const code = q.get("c");
  const host = q.get("h");
  const fp = q.get("f");
  return code && host && fp ? { code, host, fp } : null;
}
