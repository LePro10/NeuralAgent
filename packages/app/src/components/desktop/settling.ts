// While the window's layout settles (the sidebar slides in or out, the window is resized, a tab, a
// split or a zoom changes the wall), the scrollers inside it change size and re-pin, and macOS
// flashes their overlay scrollbars: white bars over every chat and terminal for a moment (R12).
// `data-na-settling` on the root hides those bars meanwhile (desktop.css, workspace.css); at rest
// they are the platform's own again, so real scrolling always shows its bar.
import { useEffect, useLayoutEffect, type RefObject } from "react";

const ATTR = "data-na-settling";
let timer: ReturnType<typeof setTimeout> | undefined;

/** Hides the scrollers' bars for `ms` from now (a later call extends it). */
export function settle(ms = 450): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (!root.hasAttribute(ATTR)) root.setAttribute(ATTR, "");
  clearTimeout(timer);
  timer = setTimeout(() => root.removeAttribute(ATTR), ms);
}

/** Settles whenever `key` changes (before the frame that shows the change) and while `ref` changes size. */
export function useSettling(ref: RefObject<HTMLElement | null> | null, key?: unknown, ms?: number): void {
  useLayoutEffect(() => {
    if (key !== undefined) settle(ms);
  }, [key, ms]);
  useEffect(() => {
    const el = ref?.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let first = true;
    const ro = new ResizeObserver(() => {
      // The first call only reports the size the element already had.
      if (first) first = false;
      else settle(ms);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, ms]);
}
