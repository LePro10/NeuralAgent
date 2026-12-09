// The workspace's keyboard shortcuts, once: WorkspaceView handles them (capture phase, so they win
// over a focused terminal), menus and tooltips show them. On macOS the key is ⌘; on Windows and
// Linux Ctrl+Shift, because a terminal keeps plain Ctrl keys for the shell (`isAppShortcut`).
//
//   ⌘N  new agent        ⌘T  new tab          ⌘W  close the pane (asks when its agent runs)
//   ⌘D  split right      ⌘\  split down       ⌘↩  zoom / restore
//   ⌘1 … ⌘9  the Nth pane                     ⌘[ ⌘]  previous / next tab
import { formatHotkey } from "fluid-goo";

const apple = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

export const KEYS = {
  newAgent: "n",
  newTab: "t",
  close: "w",
  splitRight: "d",
  splitDown: "\\",
  zoom: "enter",
  prevTab: "[",
  nextTab: "]",
} as const;
export type KeyName = keyof typeof KEYS;

/** A combo for `Kbd keys=…` and `formatHotkey`. */
export const combo = (key: string) => (apple ? `mod+${key}` : `mod+shift+${key}`);

/** As a menu shows it ("⌘D", "Ctrl+Shift+D"). */
export const shortcut = (name: KeyName) => formatHotkey(combo(KEYS[name]));
