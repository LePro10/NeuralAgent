// How a pane arrives (W5): a new pane, and the panes of a tab switched to, grow in from a little
// smaller while their content fades in over them (workspace.css `.na-pane[data-enter]`); a pane
// that only moved in the tree (a split wraps it, so React mounts it again) and the window's first
// wall just stand there (enterRule.ts). The content (a terminal, a chat) mounts a moment after the
// frame, one pane after the other, so the frame's motion starts at once and no single task builds a
// whole wall.
import { prefersReducedMotion } from "fluid-goo";
import { startTransition, useEffect, useState } from "react";
import { entersWithMotion } from "./enterRule";

/** When each pane last left the screen. */
const gone = new Map<string, number>();
let firstAt = 0;

export function usePaneEntrance(paneId: string, index: number): { enter: boolean; ready: boolean } {
  const [enter] = useState(() => {
    const now = performance.now();
    if (!firstAt) firstAt = now;
    return !prefersReducedMotion() && entersWithMotion(paneId, now, firstAt, gone);
  });
  const [ready, setReady] = useState(!enter);
  useEffect(() => {
    if (ready) return;
    // After the frame has painted; the panes of a wall one by one (reading order). As a transition,
    // so React builds a big body (a chat with its transcript) in slices between frames.
    const t = setTimeout(() => startTransition(() => setReady(true)), 32 + Math.max(0, index) * 24);
    return () => clearTimeout(t);
  }, [ready, index]);
  useEffect(
    () => () => {
      const now = performance.now();
      gone.set(paneId, now);
      if (gone.size > 200) for (const [id, at] of gone) if (now - at > 10_000) gone.delete(id);
    },
    [paneId],
  );
  return { enter, ready };
}
