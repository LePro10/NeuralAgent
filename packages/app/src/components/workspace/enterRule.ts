// Which panes enter with motion (entrance.ts). Pure, so it is unit-tested.

/** A remount within this long of the pane leaving is the same pane moving in the tree. */
export const AGAIN_MS = 300;
/** Panes that mount within this long of the first one are the window's first wall. */
export const FIRST_MS = 600;

/** Whether a pane mounting at `now` enters with motion; `first` = when the first pane mounted, `left` = when panes last left. */
export function entersWithMotion(paneId: string, now: number, first: number, left: ReadonlyMap<string, number>): boolean {
  if (now - first < FIRST_MS) return false;
  const at = left.get(paneId);
  return at === undefined || now - at > AGAIN_MS;
}
