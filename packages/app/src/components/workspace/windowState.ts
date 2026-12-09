// Whether this window is on screen and in use: the AI light of a pane rests while the window is
// hidden, and a finished agent counts as seen only while you use the window (seen.ts). One set of
// listeners for every pane.
import { useSyncExternalStore } from "react";

export interface WindowState {
  /** The window (or tab) is on screen. */
  visible: boolean;
  /** It has the keyboard focus (focus inside a pane's iframe counts). */
  focused: boolean;
}

const browser = typeof document !== "undefined";
const read = (): WindowState => ({ visible: document.visibilityState === "visible", focused: document.hasFocus() });
let snap: WindowState = browser ? read() : { visible: true, focused: true };
const subs = new Set<() => void>();

function sync() {
  const next = read();
  if (next.visible === snap.visible && next.focused === snap.focused) return;
  snap = next;
  for (const f of subs) f();
}

// `blur` fires before the focus lands in an iframe: look again a moment later.
const later = () => setTimeout(sync, 0);
let wired = false;
function subscribe(f: () => void) {
  subs.add(f);
  if (!wired && browser) {
    wired = true;
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("blur", later);
    sync();
  }
  return () => void subs.delete(f);
}

export const windowState = () => snap;
export const useWindowState = (): WindowState => useSyncExternalStore(subscribe, windowState, windowState);
