// Whether the desktop sidebar is on screen. Two cases:
//  - a roomy window: the person's own choice, remembered on this device;
//  - a narrow window (under NARROW px): the sidebar tucks away by itself so the page keeps its
//    room. The toggle brings it back; picking a destination tucks it away again.
import { useCallback, useEffect, useState } from "react";

/** Below this window width the sidebar starts hidden. (The phone shell takes over under 900 px.) */
export const NARROW = 1100;
const KEY = "neuralagent.desktop.sidebar";

const read = (): boolean => {
  try {
    return localStorage.getItem(KEY) === "hidden";
  } catch {
    return false;
  }
};

function useNarrow(): boolean {
  const query = `(max-width: ${NARROW - 1}px)`;
  const [narrow, setNarrow] = useState(() => typeof matchMedia === "function" && matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setNarrow(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return narrow;
}

export interface SidebarState {
  collapsed: boolean;
  narrow: boolean;
  setCollapsed: (collapsed: boolean) => void;
  toggle: () => void;
  /** A destination was picked: a narrow window gives the room back to the page. */
  picked: () => void;
}

export function useSidebarState(): SidebarState {
  const narrow = useNarrow();
  const [hidden, setHidden] = useState(read);
  const [peek, setPeek] = useState(false);
  // Each time the window turns narrow the sidebar starts tucked away.
  useEffect(() => {
    if (!narrow) setPeek(false);
  }, [narrow]);
  const collapsed = narrow ? !peek : hidden;
  const setCollapsed = useCallback(
    (next: boolean) => {
      if (narrow) return setPeek(!next);
      setHidden(next);
      try {
        localStorage.setItem(KEY, next ? "hidden" : "shown");
      } catch {
        // private mode: the choice lasts for this run
      }
    },
    [narrow],
  );
  const toggle = useCallback(() => setCollapsed(!collapsed), [setCollapsed, collapsed]);
  const picked = useCallback(() => {
    if (narrow) setPeek(false);
  }, [narrow]);
  return { collapsed, narrow, setCollapsed, toggle, picked };
}
