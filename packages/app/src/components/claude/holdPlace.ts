/**
 * Where the conversation stands after a change (pure; tested in `lib/holdPlace.test.ts`).
 *
 * One rule: the words on screen move only for new output at their end, or by the reader's own hand.
 * - At the end new output pushes them up, by its height, as one glide.
 * - The prompt bar moves by itself (a card opens in it): the words go with it, by as much and in the same
 *   frame. What glides at that moment glides on. Room held is what the bar grows into first.
 * - What gets shorter at the end (a finished step's line that goes, a list that folds) leaves its room
 *   empty under the last line: nothing comes down, and the next output grows into that room.
 * - What the reader opened themselves grows downwards under the line they pressed. The view no longer
 *   follows the end then. Only when nearly nothing of it would show does the line give way, just enough.
 * - Further up, the first line on screen stays where it is, whatever happens above or below it.
 */

export interface Before {
  /** `scrollTop` now, before anything is written. */
  top: number;
  /** How far the line held on to has moved inside the content; null when that line is gone. */
  shift: number | null;
  /** The view's height; the last `scrollTop` that shows content (without `room`). */
  client: number;
  end: number;
  /** Empty room held under the content. */
  room: number;
  /** The content became taller or shorter since the last look (without what lies under the prompt bar). */
  grew: boolean;
  shrank: boolean;
  /** Width and height are the same as at the last look. */
  sameView: boolean;
  /** So much of the change of `end` is the prompt bar's own (negative: it got lower). */
  bar?: number;
  pinned: boolean;
  /**
   * The reader pressed something in the content and nothing new came since: what grows is theirs.
   * `opened`: what it opens, in the content's coordinates; `clear`: the height not under the prompt bar.
   */
  pressed?: { opened?: { top: number; height: number }; clear: number };
}

export interface After {
  top: number;
  room: number;
  pinned: boolean;
  /** How far the words on screen go up with this change, without the prompt bar's own way (negative: down). */
  by: number;
  /** New output: they glide there. Else they are there at once (a resized pane). */
  glide: boolean;
}

/** So much of what was opened is seen at once, when the row stands at the very end of the view. */
export const REVEAL = 132;

export function place(b: Before): After {
  const here = Math.max(0, b.top + (b.shift ?? 0));
  if (b.pinned && !(b.pressed && b.grew)) {
    const bar = b.bar ?? 0;
    const at = here + (bar > 0 ? Math.max(0, bar - b.room) : b.room > 0 ? 0 : bar);
    const over = at - b.end;
    // (Less than a pixel is what the engine rounds away: nothing moves for it, and no room is held.)
    if (b.shift !== null && over > 0 && (b.sameView || b.room > 0)) return { top: at, room: over > 1 ? over : 0, pinned: true, by: 0, glide: false };
    return { top: b.end, room: 0, pinned: true, by: b.shift === null ? 0 : b.end - at, glide: b.sameView && b.shift !== null && over < -1 };
  }
  let top = here;
  const o = b.pressed?.opened;
  if (o && b.pressed && b.grew) top = Math.max(top, Math.min(o.top, o.top + Math.min(o.height, REVEAL) - b.pressed.clear));
  // Folded shut again, or all of it in sight: the view is at the end once more and follows.
  const atEnd = (b.shrank && top >= b.end - 1) || (b.grew && !!b.pressed && top >= b.end - 1);
  return { top, room: Math.max(0, top - b.end), pinned: atEnd, by: top - here, glide: false };
}
