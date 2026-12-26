// The rule of the stage (stage.ts), on its own so that it can be tested without a page.

/** A page of the window, or a workspace and the tab it shows. */
export interface Place {
  page: string;
  tab?: string;
}

export const samePlace = (a: Place, b: Place) => a.page === b.page && a.tab === b.tab;

/** The place that is there stays at most this long (ms) while the one asked for is built behind it. */
export const PATIENCE = 400;
/** At the start nothing is there yet but the launch screen, which can wait longer. */
export const START_PATIENCE = 2500;

/**
 * Whether the stage changes now. A page is one commit and never waits. A wall waits until it is whole,
 * but not in front of a place that is gone, and not for ever.
 */
export function changesNow(want: Place, on: Place | null, o: { there: (p: Place) => boolean; whole: (tab: string) => boolean; waited: number }): boolean {
  if (!want.tab || o.whole(want.tab)) return true;
  if (!on) return o.waited >= START_PATIENCE;
  return samePlace(want, on) || !o.there(on) || o.waited >= PATIENCE;
}
