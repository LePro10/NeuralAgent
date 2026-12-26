/**
 * When a card that asks may be answered. A yes counts only as a fresh act on a card that has stood
 * there, whole, uncovered and in one place, long enough to be meant; a press aimed at whatever was
 * there before does nothing, and costs nothing: the next one counts as soon as the card is armed.
 * Pure (no DOM), so it is tested; `useAskGuard.ts` feeds it.
 *
 * The numbers. A hand under way can still be stopped about 0.25 s before the press, so what is
 * pressed later than 0.3 s after a change is pressed in spite of it; a choice between two answers
 * takes 0.35 s and more. `READ_MS` lies above both. The second press of a double click, a double
 * tap or an impatient Enter comes 0.1 to 0.5 s after the first: `CALM_MS`, from the last press that
 * was made here before the card came. Faster than `BEAT_MS` nobody presses twice on purpose.
 *
 * In a list the rows push each other: under the finger that was on its way to one agent's Allow stands
 * another agent's, and nothing about it looks new. `PUSH_MS` is long enough to see whose it is.
 */
export const READ_MS = 400;
export const CALM_MS = 500;
/** The buttons slid (the card opened, the keyboard came, the draft grew): what was aimed at moved. */
export const MOVE_MS = 300;
/** The list moved it, not the reader; or it came between others that stood there already. */
export const PUSH_MS = 1000;
export const BEAT_MS = 250;

export interface Arming {
  /** Since when the request can be read, all the time; null while it cannot. */
  shown: number | null;
  /** When its buttons last moved. */
  moved: number;
  /** When the list last pushed them somewhere else. */
  pushed: number;
  /** The last press on its place before it stood there. */
  before: number;
  /** The last press that did not count. */
  early: number;
}

export const arming = (now: number, visible: boolean, before = -Infinity): Arming => ({ shown: visible ? now : null, moved: -Infinity, pushed: -Infinity, before, early: -Infinity });

/** From when on the card can be answered. */
export const armedAt = (a: Arming): number => (a.shown === null ? Infinity : Math.max(a.shown + READ_MS, a.moved + MOVE_MS, a.pushed + PUSH_MS, a.before + CALM_MS));

/**
 * A press starts at `now`. `held`: the key was down already (it repeats). A press too early does
 * not make the wait longer. Hammering is one act, which began when it began: it counts for nothing
 * until the hand has paused for `BEAT_MS`.
 */
export function press(a: Arming, now: number, held = false): { ok: boolean; next: Arming } {
  const ok = !held && now >= armedAt(a) && now - a.early >= BEAT_MS;
  return { ok, next: ok ? a : { ...a, early: now } };
}
