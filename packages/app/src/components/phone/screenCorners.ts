// The phone's screen-edge light follows the real screen corners (R18). The radius comes from, in
// this order: the owner's own value (Settings → Appearance → Screen corners, saved under Fluid
// Goo's key so the library sees it too), the Android app's real corner (`WindowInsets`, passed in
// by `apps/web/src/remote/native.ts` as `data-na-corner` on <html>), and Fluid Goo's guess
// (iPhone table by screen size, Android 30). A plain browser tab has no screen corners around
// the page, so Auto is square there; an own value applies everywhere.
import "./screenCorners.css";
import { isStandalone, screenRadiusNow } from "fluid-goo";
import { useSyncExternalStore } from "react";

const KEY = "fg-screen-radius";
const EVENT = "na-screen-corners";
export const MAX_CORNER = 70;

const html = () => document.documentElement;
const finite = (v: number) => (Number.isFinite(v) ? v : null);

/** The radius the owner chose, or null for Auto. */
export function ownCorner(): number | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw === null ? null : finite(parseFloat(raw));
  } catch {
    return null;
  }
}

/** The Android app's measured corner (CSS px), when this APK reports it. */
const nativeCorner = () => finite(parseFloat(html().dataset.naCorner ?? ""));

const inApp = () =>
  nativeCorner() !== null || !!(window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() || /; wv\)/.test(navigator.userAgent);

/** Fluid Goo's own guess without the saved value (a saved value would win inside the library). */
function guess(): number | null {
  let held: string | null = null;
  try {
    held = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
  } catch {
    /* storage blocked: there is no saved value to hide */
  }
  try {
    return screenRadiusNow();
  } finally {
    try {
      if (held !== null) localStorage.setItem(KEY, held);
    } catch {
      /* ignore */
    }
  }
}

/** What Auto means on this device: the measured corner, else the library's guess; null = none known. */
export const autoCorner = () => nativeCorner() ?? guess();

/** Auto in a plain browser tab: the page does not touch the screen corners there. */
export const autoApplies = () => inApp() || isStandalone();

/** The radius the edge light really uses. */
export function effectiveCorner(): number {
  const own = ownCorner();
  if (own !== null) return own;
  return autoApplies() ? (autoCorner() ?? 0) : 0;
}

let applied = "";

/** Writes `--na-screen-radius` (read by `screenCorners.css`) and nudges the light to re-measure. */
export function applyCorner() {
  const px = `${effectiveCorner()}px`;
  if (px === applied) return;
  const first = applied === "";
  applied = px;
  html().style.setProperty("--na-screen-radius", px);
  window.dispatchEvent(new Event(EVENT));
  if (first) return;
  // The light measures its host only when the host's size changes: a 0.05 px wobble (layout units are 1/64 px) is enough.
  for (const shell of document.querySelectorAll<HTMLElement>(".fg-mobile-shell--page")) {
    shell.style.setProperty("padding-right", "0.05px");
    requestAnimationFrame(() => requestAnimationFrame(() => shell.style.removeProperty("padding-right")));
  }
}

/** Own value in px, or null for Auto. */
export function setOwnCorner(px: number | null) {
  try {
    if (px === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(Math.round(Math.min(MAX_CORNER, Math.max(0, px)))));
  } catch {
    /* storage blocked: the value lasts until the page closes */
    html().style.setProperty("--fg-screen-radius", px === null ? "" : `${px}px`);
  }
  // Fluid Goo listens to this and refreshes its own `--fg-screen-radius`.
  window.dispatchEvent(new Event(KEY));
  applyCorner();
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** Keeps the light's radius current: mount once in the phone app (also reacts to the native value arriving late). */
export function startScreenCorners() {
  applyCorner();
  const again = () => applyCorner();
  window.addEventListener("na-native-corner", again);
  window.addEventListener("orientationchange", again);
  return () => {
    window.removeEventListener("na-native-corner", again);
    window.removeEventListener("orientationchange", again);
  };
}

const snapshot = () => `${ownCorner() ?? ""}|${effectiveCorner()}|${autoCorner() ?? ""}`;

/** For Settings: the own value (null = Auto), what Auto is here, and what is drawn. */
export function useScreenCorners() {
  const s = useSyncExternalStore(subscribe, snapshot, () => "||");
  const [own, effective, auto] = s.split("|");
  return {
    own: own === "" ? null : Number(own),
    effective: Number(effective),
    auto: auto === "" ? null : Number(auto),
    autoApplies: autoApplies(),
  };
}
