/**
 * When a card that asks may be answered. A yes counts only as a fresh act on a card that has stood
 * there, unchanged and in one place, long enough to be read; a press aimed at whatever was there
 * before does nothing. Pure (no DOM), so it is tested; `useAskGuard.ts` feeds it.
 *
 * The numbers: a person needs about 0.25 s to see that something changed and 0.4 s or more to
 * choose, so nobody answers a request they have looked at within `READ_MS`. The second press of a
 * double click, a double tap or an impatient Enter comes 0.1 to 0.5 s after the first; `CALM_MS`
 * asks for that much quiet on the card's place, counted from the last press there.
 */
export const READ_MS = 600;
export const CALM_MS = 500;
/** The buttons slid (the card opened, the keyboard came, the draft grew): what was aimed at moved. */
export const MOVE_MS = 250;

export interface Arming {
  /** Since when the request can be seen; null while it cannot. */
  shown: number | null;
  /** When its buttons last moved. */
  moved: number;
  /** The last press on its place that did not count, or that was made before it stood there. */
  pressed: number;
}

export const arming = (now: number, visible: boolean, pressed = -Infinity): Arming => ({ shown: visible ? now : null, moved: -Infinity, pressed });

/** From when on a press counts. */
export const armedAt = (a: Arming): number => (a.shown === null ? Infinity : Math.max(a.shown + READ_MS, a.moved + MOVE_MS, a.pressed + CALM_MS));

/** A press starts at `now`. `held`: the key was down already (it repeats). A press that does not count makes the card wait again. */
export function press(a: Arming, now: number, held = false): { ok: boolean; next: Arming } {
  const ok = !held && now >= armedAt(a);
  return { ok, next: ok ? a : { ...a, pressed: now } };
}
