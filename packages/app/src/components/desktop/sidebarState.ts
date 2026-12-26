// Whether the desktop sidebar is on screen, and how. Two cases:
//  - a roomy window: a column beside the page, or not. The person's own choice, remembered on this device;
//  - a narrow window (under NARROW px): the page keeps the whole width and the sidebar comes over it, for as long
//    as it takes to pick something. The page under it never moves; a click beside it or Escape puts it away.
import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";

/** Below this window width the sidebar lies over the page. (A Mac window stays one: the phone's layout is for phones.) */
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
  /** Not on screen. */
  collapsed: boolean;
  /** A narrow window: it takes no room from the page, whether it is on screen or not. */
  over: boolean;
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
  const toggle = useCallback(() => {
    if (narrow) return setPeek(collapsed);
    setHidden(!collapsed);
    try {
      localStorage.setItem(KEY, collapsed ? "shown" : "hidden");
    } catch {
      // private mode: the choice lasts for this run
    }
  }, [narrow, collapsed]);
  const picked = useCallback(() => {
    if (narrow) setPeek(false);
  }, [narrow]);
  return { collapsed, over: narrow, toggle, picked };
}

/**
 * The sidebar over the page: a press beside it or Escape puts it away. AppShell knows it as collapsed and keeps it
 * out of reach (`inert`), so that is set here too, after AppShell's own effect. Give it the window's element.
 */
export function useSidebarOver(root: RefObject<HTMLElement | null>, { collapsed, over, picked }: SidebarState) {
  const open = over && !collapsed;
  useLayoutEffect(() => {
    const aside = root.current?.querySelector<HTMLElement>(".fg-shell__sidebar");
    if (!aside) return;
    // (Wide again while it lay over the page: AppShell has seen no change, and a hidden one could be reached with Tab.)
    if (!over) return void (aside.inert = collapsed);
    if (!open && aside.contains(document.activeElement)) root.current?.querySelector<HTMLElement>(".fg-shell__toggle")?.focus({ preventScroll: true });
    aside.inert = !open;
    if (!open) return;
    const press = (e: PointerEvent) => {
      const t = e.target as Element;
      // A menu or a dialog of one of its rows lies outside the window's element: that is still in it.
      if (root.current?.contains(t) && !aside.contains(t) && !t.closest(".fg-shell__toggle")) picked();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[aria-modal='true'], [role='menu']")) picked();
    };
    document.addEventListener("pointerdown", press, true);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", press, true);
      document.removeEventListener("keydown", key);
    };
  }, [root, open, over, collapsed, picked]);
}
