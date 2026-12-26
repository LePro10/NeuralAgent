// Several tabs of one browser share one sign-in: they stay signed in while they renew it in turn or at
// once, and a sign-in the relay ended stays ended. The relay here is a stand-in with the real one's rules.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { b64, exportPublic, fingerprint, generateStaticKey, unb64 } from "@neuralagent/crypto";
import { type KeyStore, memoryKeyStore, memoryStore, RelayLink, RemoteAccount, type Store } from "./index.ts";

const user = { id: "u", email: "a@b.c", name: "A", status: "approved" as const, is_admin: false, remote: true };
const host = { id: "mac", name: "Mac", pubkey: b64(await exportPublic(await generateStaticKey())) };
const hostFp = await fingerprint(unb64(host.pubkey));
const until = async (ok: () => boolean, what: string) => {
  for (const end = Date.now() + 5000; !ok(); await new Promise((r) => setTimeout(r, 5))) if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
};

/** Rotates refresh tokens like the relay: the one before the current one means theft and ends the device's sign-in. */
class FakeRelay {
  devices = new Map<string, { refresh: string; prev: string; pubkey: string }>();
  access = new Map<string, string>();
  stolen = 0;
  refreshes = 0;
  /** Requests that left the browser. */
  sent = 0;
  /** How long an answer takes. */
  delay = () => 1;
  private n = 0;

  add(pubkey: string, id = `d${++this.n}`) {
    this.devices.set(id, { refresh: "", prev: "", pubkey });
    return this.renew(id);
  }
  signOut(id: string) {
    this.devices.delete(id);
    for (const [t, d] of this.access) if (d === id) this.access.delete(t);
  }
  private renew(id: string) {
    const d = this.devices.get(id)!;
    [d.prev, d.refresh] = [d.refresh, `r${++this.n}`];
    const access = `a${++this.n}`;
    this.access.set(access, id);
    return { access, refresh: d.refresh, expires_in: 900, device_id: id, user };
  }
  refresh(token: string): [number, unknown] {
    this.refreshes++;
    for (const [id, d] of this.devices) {
      if (d.refresh === token) return [200, this.renew(id)];
      if (d.prev === token) {
        this.stolen++;
        this.signOut(id);
      }
    }
    return [401, { error: "sign in again" }];
  }
  answer(path: string, body: any, bearer?: string): [number, unknown] {
    if (path === "/api/auth/refresh") return this.refresh(body.refresh);
    if (path === "/api/pair/redeem") {
      const same = [...this.devices].find(([, d]) => d.pubkey === body.device.pubkey);
      if (same) this.signOut(same[0]);
      return [200, { tokens: this.add(body.device.pubkey, same?.[0]), host }];
    }
    const id = this.access.get(bearer ?? "");
    if (!id) return [401, { error: "sign in again" }];
    if (path === "/api/auth/logout") this.signOut(id);
    return [200, { ok: true }];
  }
}

/** Stands in for the browser's WebSocket; the test plays the relay. */
class FakeWs {
  static CONNECTING = 0;
  static OPEN = 1;
  static all: FakeWs[] = [];
  readyState = 0;
  sent: any[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (e: { data: string }) => void;
  constructor() {
    FakeWs.all.push(this);
  }
  send(t: string) {
    this.sent.push(JSON.parse(t));
  }
  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.();
  }
  ready(device: string) {
    this.readyState = 1;
    this.onopen?.();
    this.in({ t: "ready", device, user });
  }
  in(m: object) {
    this.onmessage?.({ data: JSON.stringify(m) });
  }
}

let relay: FakeRelay;
let store: Store;
let keys: KeyStore;
beforeEach(() => {
  relay = new FakeRelay();
  store = memoryStore();
  keys = memoryKeyStore();
  FakeWs.all = [];
  (globalThis as any).WebSocket = FakeWs;
  (globalThis as any).fetch = async (url: string, o: any) => {
    const wait = () => new Promise((r) => setTimeout(r, relay.delay()));
    relay.sent++;
    await wait();
    const [status, body] = relay.answer(new URL(url).pathname, JSON.parse(o.body ?? "null"), o.headers.authorization?.slice(7));
    await wait();
    return new Response(JSON.stringify(body), { status });
  };
});

const tab = () => RemoteAccount.open({ relay: "http://relay.test", store, keys, device: { name: "t", platform: "web" } });
const signedIn = async () => {
  const t = relay.add(b64(await exportPublic(await (await tab()).deviceKey())));
  await store.set("account", JSON.stringify({ device_id: t.device_id, refresh: t.refresh, user, hosts: {} }));
};
const stored = async () => JSON.parse((await store.get("account")) ?? "null");
const renew = (a: RemoteAccount) => (a.dropAccess(), a.access());

test("two tabs renew in turn and stay signed in", async () => {
  await signedIn();
  const [a, b] = [await tab(), await tab()];
  for (let i = 0; i < 5; i++) {
    await renew(a);
    await renew(b);
  }
  assert.equal(relay.stolen, 0, "no old token reached the relay");
  assert.ok(a.signedIn && b.signedIn);
  assert.equal((await stored()).refresh, [...relay.devices.values()][0]!.refresh, "the browser keeps the current token");
});

test("many tabs renew at the same moment on a slow, uneven network", async () => {
  await signedIn();
  relay.delay = () => Math.random() * 20;
  const tabs = await Promise.all(Array.from({ length: 6 }, tab));
  for (let i = 0; i < 3; i++) await Promise.all(tabs.map(renew));
  assert.equal(relay.stolen, 0);
  assert.ok(tabs.every((t) => t.signedIn));
});

test("without Web Locks the tab still starts from the stored token", async (t) => {
  t.mock.getter(globalThis, "navigator", () => ({}) as Navigator);
  await signedIn();
  const [a, b] = [await tab(), await tab()];
  await renew(a);
  await Promise.all([renew(b), renew(a), b.setUser({ ...user, name: "x" })]);
  assert.equal(relay.stolen, 0);
  assert.ok(a.signedIn && b.signedIn);
});

test("a tab with an older version of this page that signs in meanwhile is not signed out by a refusal", async () => {
  await signedIn();
  const a = await tab();
  const old = (await stored()).device_id;
  relay.delay = () => 20;
  const renewing = renew(a);
  await until(() => relay.sent === 1, "the request to leave");
  // The old page takes no turns: it replaced the sign-in and stored its own while this one waits for the relay.
  relay.signOut(old);
  const t = relay.add("k", old);
  await store.set("account", JSON.stringify({ device_id: old, refresh: t.refresh, user, hosts: {} }));
  await renewing;
  assert.ok(a.signedIn);
  assert.equal(relay.refreshes, 2);
});

test("news about the account does not bring an old token back", async () => {
  await signedIn();
  const [a, b] = [await tab(), await tab()];
  await renew(a);
  // The other tab's connection says "ready" while it still holds the token from its start.
  await b.setUser({ ...user, name: "New name" });
  assert.equal(b.user?.name, "New name");
  await renew(a);
  await b.trust("mac", "k");
  await renew(await tab());
  assert.equal(relay.stolen, 0);
  const s = await stored();
  assert.deepEqual([s.user.name, s.hosts], ["A", { mac: "k" }], "the relay's own answer has the last word on the user, the computer's key stays");
});

test("news about an account this browser has left does not touch the new one", async () => {
  await signedIn();
  const a = await tab();
  await a.setUser({ ...user, id: "someone-else", name: "Other" });
  assert.equal((await stored()).user.id, "u");
});

test("each tab keeps the computers the other one trusts, and never swaps a key", async () => {
  await signedIn();
  const [a, b] = [await tab(), await tab()];
  await a.trust("mac", "k1");
  await b.trust("pc", "k2");
  await b.trust("mac", "other");
  assert.deepEqual((await stored()).hosts, { mac: "k1", pc: "k2" });
  assert.equal(b.trustedKey("mac"), "k1");
});

test("a copied token still ends the sign-in, in every tab", async () => {
  await signedIn();
  const [a, b] = [await tab(), await tab()];
  const copy = (await stored()).refresh;
  await renew(a);
  relay.refresh(copy);
  assert.equal(relay.stolen, 1);
  relay.refreshes = 0;
  await assert.rejects(renew(a), { status: 401 });
  await assert.rejects(renew(b), { status: 401 });
  assert.equal(relay.refreshes, 1, "one try, no second one");
  assert.ok(!a.signedIn && !b.signedIn);
  assert.equal(await stored(), null);
});

test("signing out in one tab signs the other one out", async () => {
  await signedIn();
  const [a, b] = [await tab(), await tab()];
  await b.access();
  await a.signOut();
  await assert.rejects(b.access(), { status: 401 });
  assert.ok(!b.signedIn);
});

test("tabs that need a device key at the same moment agree on one", async () => {
  const slow = memoryKeyStore();
  const wait = () => new Promise((r) => setTimeout(r, 5));
  keys = { ...slow, load: async () => (await wait(), slow.load()), save: async (k) => (await wait(), slow.save(k)) };
  const [a, b] = [await tab(), await tab()];
  const [ka, kb] = await Promise.all([a.deviceKey(), b.deviceKey()]);
  assert.equal(b64(await exportPublic(ka)), b64(await exportPublic(kb)));
});

test("pairing again keeps the tab and its neighbour signed in and connected", async () => {
  await signedIn();
  const [a, b] = [await tab(), await tab()];
  const link = new RelayLink(a);
  try {
    link.start();
    await until(() => FakeWs.all.length === 1, "the first connection");
    const device = a.deviceId!;
    FakeWs.all[0]!.ready(device);
    assert.equal(link.status, "online");
    await b.access();
    await a.pair("code", host.id, hostFp);
    // The relay ends the connection of the sign-in that was replaced; its word arrives late.
    FakeWs.all[0]!.in({ t: "revoked", reason: "signed in again elsewhere" });
    FakeWs.all[0]!.close();
    link.start();
    await until(() => FakeWs.all.length === 2, "a new connection right away");
    FakeWs.all[1]!.ready(device);
    assert.equal(link.status, "online");
    await b.api("GET", "/api/me");
    await renew(a);
    await renew(b);
    assert.equal(relay.stolen, 0);
    assert.equal(relay.devices.size, 1);
    assert.equal(a.trustedKey(host.id), host.pubkey);
  } finally {
    link.stop();
  }
});

test("the relay's word that came before the new sign-in was saved does not park the tab", async () => {
  await signedIn();
  const a = await tab();
  const link = new RelayLink(a);
  try {
    link.start();
    await until(() => FakeWs.all.length === 1, "the first connection");
    FakeWs.all[0]!.ready(a.deviceId!);
    const pairing = a.pair("code", host.id, hostFp);
    await until(() => relay.refreshes === 1 && relay.devices.size === 1, "the relay");
    FakeWs.all[0]!.in({ t: "revoked", reason: "signed in again elsewhere" });
    FakeWs.all[0]!.close();
    await pairing;
    link.start();
    await until(() => FakeWs.all.length === 2, "a new connection right away");
  } finally {
    link.stop();
  }
});

test("a goodbye to a former device leaves the new sign-in alone", async () => {
  await signedIn();
  const [a, b] = [await tab(), await tab()];
  const link = new RelayLink(b);
  try {
    link.start();
    await until(() => FakeWs.all.length === 1, "the connection");
    FakeWs.all[0]!.ready(b.deviceId!);
    relay.signOut(b.deviceId!);
    await a.pair("code", host.id, hostFp);
    FakeWs.all[0]!.in({ t: "revoked", reason: "signed out from another device" });
    FakeWs.all[0]!.close();
    await renew(b);
    assert.ok(b.signedIn && b.deviceId === a.deviceId);
    assert.ok(await stored());
  } finally {
    link.stop();
  }
});

test("a goodbye to this device ends the sign-in", async () => {
  await signedIn();
  const a = await tab();
  const link = new RelayLink(a);
  try {
    link.start();
    await until(() => FakeWs.all.length === 1, "the connection");
    FakeWs.all[0]!.ready(a.deviceId!);
    relay.signOut(a.deviceId!);
    FakeWs.all[0]!.in({ t: "revoked", reason: "signed out: this sign-in was used elsewhere" });
    FakeWs.all[0]!.close();
    await until(() => link.status === "signed_out", "signed out");
    assert.equal(await stored(), null);
  } finally {
    link.stop();
  }
});

test("a code whose computer does not match pins nothing and keeps the account signed in", async () => {
  await signedIn();
  const a = await tab();
  await assert.rejects(a.pair("code", host.id, "wrong"), /does not match/);
  await renew(a);
  assert.equal(relay.stolen, 0);
  assert.equal(a.trustedKey(host.id), null);
  // Not signed in: nothing of it is kept.
  await a.signOut();
  await assert.rejects(a.pair("code", host.id, "wrong"), /does not match/);
  assert.equal(await stored(), null);
});
