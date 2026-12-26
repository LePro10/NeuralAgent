// Inside the Android app, which loads this page from the relay: FCM push, sign-in in a Custom
// Tab (Google refuses sign-in inside a WebView), status for the widget and the quick tile.
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { registerPlugin, SystemBars, SystemBarsStyle, type PluginListenerHandle } from "@capacitor/core";
import { canGoBackInPage } from "@neuralagent/app";
import { openLayerCount } from "@neuralagent/ui";

interface NeuralAgentPlugin {
  pushState(): Promise<{ available: boolean; permission: "granted" | "denied" | "prompt" }>;
  pushToken(): Promise<{ token: string }>;
  /** APKs before this reject. */
  openNotificationSettings(): Promise<void>;
  dropToken(): Promise<void>;
  setStatus(o: { computer: string; running: number; working: number; waiting: number }): Promise<void>;
  setNames(o: { json: string }): Promise<void>;
  /** Home-screen widgets (remote/widgets.ts); APKs before the widget redesign reject. */
  setSnapshot(o: { json: string }): Promise<void>;
  pinWidget(): Promise<{ ok: boolean }>;
  readClipboardImage(): Promise<{ type?: string; data?: string }>;
  copyText(o: { text: string }): Promise<void>;
  shareFile(o: { name: string; type: string; data: string }): Promise<void>;
  callActive(o: { on: boolean; route?: string }): Promise<{ output?: string }>;
  callRoute(o: { route: string }): Promise<{ output: string }>;
  /** APKs before the call hold reject: the caller treats that as "not resumed". */
  callResume(): Promise<{ resumed: boolean }>;
  /** APKs before this reject; Android 11 and older say `available: false`. */
  screenCorner(): Promise<{ available: boolean; radius: number }>;
  launchTheme(o: { appearance: string }): Promise<void>;
  addListener(event: "dial", cb: (o: { start: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: "callHold", cb: (o: { held: boolean; phone: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: "open", cb: (o: { host: string | null; sid: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: "paste", cb: (o: { type: string; data: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: "token", cb: (o: { token: string }) => void): Promise<PluginListenerHandle>;
}

export const plugin = registerPlugin<NeuralAgentPlugin>("NeuralAgent");

/** Where the relay sends the browser back to after sign-in; the app catches this link. */
export const REDIRECT = "neuralagent://auth";

export const signIn = (url: string) => Browser.open({ url, presentationStyle: "popover" });

/** The installed APK's version. The page itself always comes fresh from the relay. */
export const apkVersion = () => App.getInfo().then((i) => i.version);

/** Outside the app, so Android downloads the file and offers to install it. */
export const openOutside = (url: string) => Browser.open({ url });

// Links that open the app: the sign-in return and pairing QR codes. Both continue in this page.
function opened(url: string) {
  const u = new URL(url);
  if (u.protocol === "neuralagent:") {
    void Browser.close().catch(() => {});
    location.replace(`/app/${u.search}`);
  } else if (u.pathname.startsWith("/app/pair")) {
    location.replace(`/app/pair${u.hash}`);
  }
}
void App.addListener("appUrlOpen", (e) => opened(e.url));
void App.getLaunchUrl().then((l) => {
  if (l?.url && !location.search && !location.pathname.startsWith("/app/pair")) opened(l.url);
});

/** The app went to the background (false) or came back (true); returns a function that stops listening. */
export const onActive = (cb: (active: boolean) => void) => {
  const h = App.addListener("appStateChange", (s) => cb(s.isActive));
  return () => void h.then((x) => x.remove());
};

const toFile = (o: { type?: string; data?: string }): File | null => {
  if (!o.data || !o.type) return null;
  const bin = atob(o.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], `clipboard.${o.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png"}`, { type: o.type });
};

/** The image on the Android clipboard (the WebView cannot read it itself). */
export const clipboardImage = () => plugin.readClipboardImage().then(toFile);

/** Text onto the Android clipboard (the WebView may refuse navigator.clipboard). */
export const copyText = (text: string) => plugin.copyText({ text });

/** Files (D67): a file from the computer handed to another app. APKs before it reject; the caller then downloads. */
export async function shareFile(f: { name: string; type: string; data: Blob }) {
  const url = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error("could not read the file"));
    r.readAsDataURL(f.data);
  });
  await plugin.shareFile({ name: f.name, type: f.type, data: url.slice(url.indexOf(",") + 1) });
}

/** Images the keyboard inserts straight into the page; the composer and the terminal pick them up. */
void plugin.addListener("paste", (o) => {
  const f = toFile(o);
  if (f) window.dispatchEvent(new CustomEvent("na-paste-image", { detail: f }));
});

/**
 * The next start's splash in the app's own appearance (System, Light or Dark), so it matches the
 * launch screen the page paints (Android 13+; older APKs lack the method and ignore it).
 */
function syncLaunchTheme() {
  let sent = "";
  const send = () => {
    let a = "system";
    try {
      a = JSON.parse(localStorage.getItem("neuralagent.theme") ?? "{}").state?.appearance ?? "system";
    } catch {}
    if (a === sent) return;
    sent = a;
    void plugin.launchTheme({ appearance: a }).catch(() => {});
  };
  send();
  new MutationObserver(send).observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });
}
syncLaunchTheme();

// The app's own feel: no page overscroll or text selection outside fields (base.css), and the
// OS on <html> for the few things that differ (iOS edge swipe-back stays off on Android).
document.documentElement.classList.add("native-app");
document.documentElement.dataset.os = "android";

// Android back: closes the open sheet or goes back a page (both are browser history entries,
// lib/phoneRoute.ts); at the Agents root it leaves the app in the background (the agents and
// their notifications keep going), as a home screen app does.
void App.addListener("backButton", () => {
  // The router stamps navIdx on history.state; without it (host picker, sign-in, offline) no page
  // history exists, so only open layers (sheets, dialogs) count.
  const routed = typeof (history.state as { navIdx?: unknown } | null)?.navIdx === "number";
  if (routed ? canGoBackInPage() : openLayerCount() > 0) history.back();
  else void App.minimizeApp();
});

/**
 * Status and navigation bar icons that read on the app's ground: dark icons on the light theme,
 * light ones on the dark (edge-to-edge draws the page under both bars).
 */
function syncSystemBars() {
  let sent = "";
  const send = () => {
    const light = document.documentElement.dataset.appearance === "light";
    const style = light ? SystemBarsStyle.Light : SystemBarsStyle.Dark;
    if (style === sent) return;
    sent = style;
    void SystemBars.setStyle({ style }).catch(() => {});
  };
  send();
  new MutationObserver(send).observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] });
}
syncSystemBars();

/**
 * The screen's real corner radius for the phone's edge light (`data-na-corner` on <html>, read by
 * `components/phone/screenCorners.ts`). Insets arrive after the first frame, so ask again briefly.
 */
function reportCorner(tries = 5) {
  plugin
    .screenCorner()
    .then((c) => {
      if (!c.available) {
        if (tries > 1) setTimeout(() => reportCorner(tries - 1), 600);
        return;
      }
      document.documentElement.dataset.naCorner = String(c.radius);
      window.dispatchEvent(new Event("na-native-corner"));
    })
    .catch(() => {}); // an APK without the call: the app uses Fluid Goo's guess
}
reportCorner();
