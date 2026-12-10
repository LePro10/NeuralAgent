// A pane whose content has a toolbar of its own (the browser's address row, the files' path) has
// no header row above it: the content's toolbar is the header. It gets the pane's controls (the
// glass capsule) and the header's gestures (drag the pane by it, double-click to zoom) from here.
import type { MouseEvent, PointerEvent, ReactNode } from "react";

export interface PaneChrome {
  /** The pane's controls, for the trailing end of the toolbar. */
  tools: ReactNode;
  /** Wire these on the toolbar row: drag the pane by it, no word selection on a double-click, zoom. */
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onMouseDown: (e: MouseEvent<HTMLElement>) => void;
  onDoubleClick: (e: MouseEvent<HTMLElement>) => void;
}

/** What a double-click on a header must leave alone (it zooms the pane anywhere else). */
export const HEAD_CONTROLS = "button, input, a[href], [role=radiogroup], [role=toolbar], [role=navigation], .fg-inline-edit";
