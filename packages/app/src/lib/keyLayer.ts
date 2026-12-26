// Which layer has the keyboard, from what is open (lib/keyboard.ts asks the page). On its own so that it can be tested.
import type { OverlayKind } from "fluid-goo";

export type KeyLayer = "palette" | "settings" | "layer";

/** What comes out of a button and goes with the next press: no layer of its own. */
const SMALL: ReadonlySet<OverlayKind> = new Set<OverlayKind>(["menu", "popover", "picker", "tray", "search", "other"]);

/** `open`: the library's register, the last one on top. `viewer`: a picture fills the window. */
export function keysOf(open: readonly OverlayKind[], settings: boolean, viewer = false): KeyLayer | null {
  if (viewer) return "layer";
  // (A detail inside Settings registers itself too: it is still Settings.)
  const layers = open.filter((k) => !SMALL.has(k) && k !== "pane");
  const top = layers.at(-1);
  if (!top) return null;
  if (top === "palette") return "palette";
  return settings && layers.length === 1 ? "settings" : "layer";
}
