// What the next click will need is ready before it comes (D114), so the first time is like the tenth:
//   - the workspace the pointer rests on in the sidebar is built behind the one on screen;
//   - once the window has been at rest for a moment, the first workspaces of the list are, one by one.
// They wait like the ones visited last, in the same budget (keptTabs.ts), after them.
import { useEffect, useState } from "react";
import { create } from "zustand";
import { launch } from "../../lib/launch";

/** The pointer has to rest on a row this long: crossing the list builds nothing. */
const REST_MS = 90;
/** The start's own work is done by then; and the pause between two workspaces. */
const IDLE_MS = 700;

export const useAimed = create<{ id: string | null }>(() => ({ id: null }));

let timer: ReturnType<typeof setTimeout> | undefined;
/** The pointer is on this workspace's row (null: on none). */
export function aim(id: string | null): void {
  clearTimeout(timer);
  if (id && id !== useAimed.getState().id) timer = setTimeout(() => useAimed.setState({ id }), REST_MS);
}

/** How many workspaces of the list may be made ready by now: grows one by one while the window rests. */
export function useIdleCount(max: number): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= max) return;
    let t: ReturnType<typeof setTimeout>;
    const later = () => {
      t = setTimeout(() => (launch.phase === "gone" && document.visibilityState === "visible" ? setN(n + 1) : later()), IDLE_MS);
    };
    later();
    // Somebody clicks or types: that goes first.
    const wait = () => (clearTimeout(t), later());
    window.addEventListener("pointerdown", wait, true);
    window.addEventListener("keydown", wait, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", wait, true);
      window.removeEventListener("keydown", wait, true);
    };
  }, [n, max]);
  return n;
}
