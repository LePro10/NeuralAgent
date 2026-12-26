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
// While something is open over the page, what is on top has the keyboard (lib/keyboard.ts) and only this works:
//   palette   ⌘K closes it, ⌘, goes on to Settings
//   Settings  ⌘, and ⌘W close it, ⌘K opens the palette over it (what is chosen there closes Settings)
//   others    (a question, a sheet, a picture) nothing: Escape, Return and Tab are theirs
//
// Letters typed while nothing has the keyboard (after a click on a row of the sidebar, on the toolbar,
// beside a dialog) go to the pane that is in front: its prompt bar or its terminal. When that pane is still being
// built, they wait for it.
import { useEffect, useRef } from "react";
import { closeMenus, fieldComing, focusFrontPane, frontField, keysFree, layerWithKeys, typeEarly, typedEarly } from "../../lib/keyboard";
import { closeSettings } from "../../lib/settingsRoute";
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

const OURS = /^(Digit[1-9]|Key[KBJ]|Comma)$/;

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
      const k = ref.current;
      const layer = layerWithKeys();
      if (layer) {
        // (Also a shortcut that does nothing here is ours: the window must not hear it.)
        if (OURS.test(e.code) || isAppShortcut(e)) e.preventDefault();
        if (layer === "palette" && (e.code === "KeyK" || e.code === "Comma")) k.palette();
        if (layer === "palette" && e.code === "Comma") k.settings();
        if (layer === "settings" && (e.code === "Comma" || e.code === "KeyW")) closeSettings();
        if (layer === "settings" && e.code === "KeyK") k.palette();
        return;
      }
      const digit = /^Digit([1-9])$/.exec(e.code);
      const run = digit ? () => k.row(Number(digit[1]) - 1) : e.code === "KeyK" ? k.palette : e.code === "Comma" ? k.settings : e.code === "KeyB" ? k.sidebar : e.code === "KeyJ" ? k.next : null;
      if (!run) return;
      e.preventDefault();
      closeMenus();
      run();
    };
    // Bubble phase: whatever a page or pane handled first (and stopped) never arrives here.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** Moves the keyboard before the letter (or ⌘V) lands, so the first one is not lost. `coming`: the place asked for is still being built. */
export function useTypedToPane(coming: boolean) {
  const now = useRef(coming);
  now.current = coming;
  useEffect(() => {
    // A press whose click is still to come: WebKit hands out keys and the mouse in two queues, so on a busy computer
    // the first letter can be here before the click that says where it belongs.
    let pressed = false;
    const press = () => (pressed = true);
    // (The click comes with the release, in the same turn.)
    const released = () => void setTimeout(() => (pressed = false));
    const wait = () => pressed || now.current;
    const onKey = (e: KeyboardEvent) => {
      const waiting = typedEarly();
      if (e.altKey || e.isComposing || !keysFree(e.target) || layerWithKeys()) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod) return void (e.key.toLowerCase() === "v" && focusFrontPane());
      const letter = e.key.length === 1 || (e.key === "Backspace" && waiting);
      if (!letter) return;
      if (!wait() && !waiting && frontField()) return;
      // Nothing that takes letters is in front, and nothing is on its way.
      if (!wait() && !waiting && e.target === document.body && !fieldComing()) return;
      e.preventDefault();
      typeEarly(e.key, wait);
    };
    const pointer = { pointerdown: press, pointerup: released, pointercancel: released };
    for (const [name, f] of Object.entries(pointer)) window.addEventListener(name, f, { capture: true, passive: true });
    window.addEventListener("keydown", onKey, true);
    return () => {
      for (const [name, f] of Object.entries(pointer)) window.removeEventListener(name, f, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, []);
}
