// The window's own keyboard shortcuts (the workspace has more: WorkspaceView handles its keys in
// the capture phase and stops them, so pane digits win while a workspace is open).
//
//   ⌘K        command palette          ⌘,   Settings
//   ⌘1 … ⌘9   the Nth row of the sidebar   ⌘B   hide / show the sidebar
//   ⌘J        the next agent that wants you (again: the one after it)
//
// On Windows and Linux the key is Ctrl. A focused terminal keeps plain Ctrl keys for the shell
// (Ctrl+B is tmux's prefix, Ctrl+K kills a line): there the shortcuts need Ctrl+Shift, the same
// rule as the workspace's keys (`isAppShortcut`).
//
// Letters typed while nothing has the keyboard (after a click on a row of the sidebar, on the toolbar,
// beside a dialog) go to the pane that is in front: its prompt bar or its terminal.
import { useEffect, useLayoutEffect, useRef } from "react";
import { focusField, holdKeys } from "../../lib/keyboard";
import { isAppShortcut } from "../TerminalView";

export interface WindowKeys {
  palette: () => void;
  settings: () => void;
  sidebar: () => void;
  /** The next agent that wants you. */
  next: () => void;
  /** N = 0 … 8. */
  row: (n: number) => void;
}

export function useWindowKeys(keys: WindowKeys) {
  const ref = useRef(keys);
  ref.current = keys;
  useEffect(() => {
    const mac = navigator.userAgent.includes("Mac");
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const inTerminal = e.target instanceof Element && !!e.target.closest(".xterm");
      const plain = !inTerminal && (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey;
      if (!plain && !isAppShortcut(e)) return;
      const digit = /^Digit([1-9])$/.exec(e.code);
      const run = digit ? () => ref.current.row(Number(digit[1]) - 1) : e.code === "KeyK" ? ref.current.palette : e.code === "Comma" ? ref.current.settings : e.code === "KeyB" ? ref.current.sidebar : e.code === "KeyJ" ? ref.current.next : null;
      if (!run) return;
      e.preventDefault();
      run();
    };
    // Bubble phase: whatever a page or pane handled first (and stopped) never arrives here.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

const FRONT_PANE = ".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind]) .na-pane[data-focused]";

/** `over`: the palette is open. As it goes, the pane in front takes the keyboard from it. */
export function useTypedToPane(over: boolean) {
  const was = useRef(over);
  useLayoutEffect(() => {
    holdKeys(over);
    return () => holdKeys(false);
  }, [over]);
  useEffect(() => {
    if (was.current && !over) requestAnimationFrame(() => (document.activeElement === document.body || document.activeElement?.closest(".fg-command")) && focusField(document.querySelector(FRONT_PANE)));
    was.current = over;
  }, [over]);
  // Moves the keyboard before the letter (or ⌘V) lands, so the first one is not lost.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target !== document.body || e.altKey) return;
      const paste = e.key.toLowerCase() === "v" && (e.metaKey || e.ctrlKey);
      if (paste || (e.key.length === 1 && !e.metaKey && !e.ctrlKey)) focusField(document.querySelector(FRONT_PANE));
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}
