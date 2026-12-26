// The visitor's system and the latest release. No React in here: the plain pages use it as it is (client.ts); the hook for the
// pages React runs is useRelease.ts. One fetch per page load.

export interface Latest {
  version: string;
  pub_date: string;
  downloads: Record<string, string>;
}

export type Os = "mac" | "windows" | "linux" | "android" | "ios" | "other";

export function detectOs(): Os {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Mac/i.test(ua)) return "mac";
  if (/Win/i.test(ua)) return "windows";
  if (/Linux|X11/i.test(ua)) return "linux";
  return "other";
}

export const OS_LABEL: Record<Os, string> = { mac: "macOS", windows: "Windows", linux: "Linux", android: "Android", ios: "iPhone", other: "your computer" };
/** Key of the matching installer in `/api/releases/latest` → `downloads`. */
const KIND: Record<Os, string> = { mac: "mac", windows: "windows", linux: "linux", android: "android", ios: "", other: "" };

/** Phones and tablets: visitors who cannot install the desktop app. */
export const isMobileOs = (os: Os) => os === "android" || os === "ios";

export type ReleaseStatus = "loading" | "ok" | "offline";
export interface ReleaseState { latest: Latest | null; status: ReleaseStatus }

let state: ReleaseState = { latest: null, status: "loading" };
let started = false;
const listeners = new Set<(s: ReleaseState) => void>();

/** Hear about the latest release (at once when it is known). Returns the way out. */
export function release(cb: (s: ReleaseState) => void): () => void {
  listeners.add(cb);
  if (state.status !== "loading") cb(state);
  if (!started) {
    started = true;
    fetch("/api/releases/latest")
      .then((r) => (r.ok ? (r.json() as Promise<Latest>) : null))
      .then(
        (latest) => set(latest?.version ? { latest, status: "ok" } : { latest: null, status: "offline" }),
        () => set({ latest: null, status: "offline" }),
      );
  }
  return () => void listeners.delete(cb);
}
function set(s: ReleaseState) {
  state = s;
  listeners.forEach((l) => l(s));
}

export interface Cta { href: string; label: string }

/** The one button: the build for this computer (its page until the release is known). A phone cannot run it: it gets the page. */
export function cta(latest: Latest | null, os = detectOs()): Cta {
  if (isMobileOs(os)) return { href: "/download/", label: "Get it for your computer" };
  return { href: latest?.downloads[KIND[os]] ?? "/download/", label: os === "other" ? "Download" : `Download for ${OS_LABEL[os]}` };
}

/** "30 Oct 2026" from an ISO timestamp. */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
