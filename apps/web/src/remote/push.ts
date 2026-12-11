// Web Push for the web remote: the service worker, the subscription the relay pushes to, and
// "open this agent" requests from notification taps.
import type { NotifyScope, PushState } from "@neuralagent/app";
import { account, ios, native } from "./session";

const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export type { PushState };

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

let worker: Promise<ServiceWorkerRegistration | null> = Promise.resolve(null);

// The Android app pushes through FCM; remember whether this install asked for it.
const FCM = "na-remote:fcm";
const fcmOn = {
  get: () => {
    try {
      return localStorage.getItem(FCM) === "1";
    } catch {
      return false;
    }
  },
  set: (v: boolean) => {
    try {
      if (v) localStorage.setItem(FCM, "1");
      else localStorage.removeItem(FCM);
    } catch {}
  },
};

/** Registers the service worker (or the app's tap listener); safe to call once at start. */
export function startWorker() {
  if (native) {
    void native.plugin.addListener("open", (o) => request(o.host, o.sid));
    void native.plugin.addListener("token", (o) => void (fcmOn.get() && account.api("PUT", "/api/me/push", { fcm: o.token }).catch(() => {})));
    return;
  }
  if (!("serviceWorker" in navigator)) return;
  worker = navigator.serviceWorker.register("/app/sw.js", { scope: "/app/" }).catch((e) => {
    console.warn(`remote: service worker: ${(e as Error).message}`);
    return null;
  });
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data?.t === "open" && typeof e.data.sid === "string") request(e.data.host, e.data.sid);
  });
}

export async function pushState(): Promise<PushState> {
  if (native) {
    const s = await native.plugin.pushState();
    if (!s.available) return "unsupported";
    if (s.permission === "denied") return "denied";
    return s.permission === "granted" && fcmOn.get() ? "on" : "off";
  }
  // iPhone and iPad only offer Web Push to an app added to the Home Screen.
  if (ios && !standalone) return "install";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await worker;
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

const toKey = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function target(sub: PushSubscription) {
  const k = sub.toJSON().keys ?? {};
  return { web: { endpoint: sub.endpoint, p256dh: k.p256dh, auth: k.auth } };
}

/** Asks for permission (call from a tap) and registers this browser with the relay. */
export async function enablePush(): Promise<PushState> {
  if (native) {
    const { token } = await native.plugin.pushToken();
    await account.api("PUT", "/api/me/push", { fcm: token });
    fcmOn.set(true);
    return "on";
  }
  if ((await Notification.requestPermission()) !== "granted") return pushState();
  const reg = await worker;
  if (!reg) throw new Error("This browser could not start the notification service.");
  const { vapid } = await fetch("/api/config").then((r) => r.json());
  if (!vapid) throw new Error("The relay does not offer notifications.");
  let sub = await reg.pushManager.getSubscription();
  // A subscription made for another relay key is useless: start over.
  const key = sub?.options.applicationServerKey;
  if (sub && key && btoa(String.fromCharCode(...new Uint8Array(key))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") !== vapid) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(vapid) });
  await account.api("PUT", "/api/me/push", target(sub));
  return "on";
}

export async function disablePush(): Promise<PushState> {
  if (native) {
    await account.api("PUT", "/api/me/push", null);
    fcmOn.set(false);
    await native.plugin.dropToken();
    return pushState();
  }
  const sub = await (await worker)?.pushManager.getSubscription();
  await account.api("PUT", "/api/me/push", null);
  await sub?.unsubscribe();
  return pushState();
}

/** Push services rotate endpoints: tell the relay the current one on every start. */
export async function syncPush() {
  if (!account.signedIn || (await pushState()) !== "on") return;
  if (native) {
    const { token } = await native.plugin.pushToken();
    await account.api("PUT", "/api/me/push", { fcm: token }).catch(() => {});
    return;
  }
  const sub = await (await worker)?.pushManager.getSubscription();
  if (sub) await account.api("PUT", "/api/me/push", target(sub)).catch(() => {});
}

// ───────────── open this agent ─────────────

type Open = { host: string | null; sid: string };
let pending: Open | null = null;
const listeners = new Set<(o: Open) => void>();

function request(host: string | null, sid: string) {
  pending = { host, sid };
  for (const l of listeners) l(pending);
}

/** `/app/?host=…&sid=…` from a notification that opened a new window. */
export function takeLaunchRequest(): Open | null {
  const q = new URLSearchParams(location.search);
  const sid = q.get("sid");
  if (!sid) return null;
  history.replaceState(null, "", "/app/");
  pending = { host: q.get("host"), sid };
  return pending;
}

/** The next "open this agent" request, also one that came before the listener. */
export function onOpenRequest(cb: (o: Open) => void): () => void {
  listeners.add(cb);
  if (pending) cb(pending);
  return () => void listeners.delete(cb);
}

/** The request was handled. */
export function doneOpening(sid: string) {
  if (pending?.sid === sid) pending = null;
}

/** Agent names for notifications; stays on this device, the push itself has no names. */
export function rememberNames(json: string) {
  if (native) return void native.plugin.setNames({ json }).catch(() => {});
  if (!("caches" in window)) return;
  void caches
    .open("na-remote")
    .then((c) => c.put("/app/__names", new Response(json, { headers: { "content-type": "application/json" } })))
    .catch(() => {});
}

/** Pushes without a sound when this device's alerts have sound off (the service worker reads it). */
export function setPushSilent(silent: boolean) {
  if (native || !("caches" in window)) return;
  void caches
    .open("na-remote")
    .then((c) => c.put("/app/__alerts", new Response(JSON.stringify({ silent }), { headers: { "content-type": "application/json" } })))
    .catch(() => {});
}

/** Which agents wake this device (R24): kept on the relay, which decides every push with it. */
export async function getNotifyScope(): Promise<NotifyScope> {
  const me = await account.api("GET", "/api/me");
  return me.notify === "all" || me.notify === "none" ? me.notify : "mine";
}

export async function setNotifyScope(scope: NotifyScope): Promise<NotifyScope> {
  const r = await account.api("PUT", "/api/me/notify", { scope });
  return r.notify ?? scope;
}
