/**
 * The decision part of "stick to the bottom" (no DOM, tested in `lib/stickModel.test.ts`).
 *
 * - Pinned (following new output) at the start.
 * - Any scroll towards the top that the user caused unpins, however small. User intent comes
 *   from wheel / touch / keys / a held scrollbar, not from the scroll event alone: content that
 *   shrinks above the view or browser scroll anchoring also move `scrollTop`.
 * - Pinned again when the view reaches the end (within 8 px), when the pill is tapped or a
 *   message is sent.
 * - Scrolls we start ourselves open an ignore window; scroll events inside it never change the
 *   state (a smooth scroll to the end does not unpin itself half way).
 * - Content moves the view too: a line swapped for another (the sent message for the
 *   transcript's) can clamp `scrollTop` up for a moment. Without a gesture that is no reason to
 *   unpin: the view goes back to the end (like the kit's chat thread, which unpins on intent only).
 * - Never follow while a finger (or the scrollbar) is held; the follow waits for the release.
 */

import { lastIndex } from "../../lib/last.ts";

export const NEAR_END = 8;
/** An unexplained move up by more than this (px) is the reader's. */
const JUMP = 48;
/** How long after a wheel / key / touch end a scroll still counts as the user's (momentum). */
const INTENT_MS = 260;
const MOMENTUM_MS = 1600;
const INSTANT_IGNORE_MS = 60;
/** A jump within this long after the content changed is the content's, not the reader's. */
const SETTLE_MS = 250;
const SMOOTH_IGNORE_MS = 450;

export interface Metrics {
  top: number;
  height: number;
  client: number;
}

export class StickModel {
  pinned = true;
  /** Entries that arrived while not pinned. */
  unseen = 0;
  /** A finger or the scrollbar is held: never write `scrollTop` now. */
  held = false;
  direction: "up" | "down" | null = null;
  private ignoreUntil = 0;
  private intentAt = -Infinity;
  private momentumUntil = 0;
  private lastTop = 0;
  /** A follow was skipped while held; run it on release. */
  private owed = false;
  private mutatedAt = -Infinity;
  private height = 0;
  private client = 0;

  private userish(now: number) {
    return this.held || now - this.intentAt < INTENT_MS || now < this.momentumUntil;
  }

  /** Wheel / touch / key movement. `up` = towards older content: unpins at once. */
  intent(now: number, up: boolean | null) {
    this.intentAt = now;
    if (up) {
      this.pinned = false;
      this.ignoreUntil = 0;
      this.direction = "up";
    }
  }

  hold(now: number) {
    this.held = true;
    this.intentAt = now;
  }

  /** Finger / scrollbar released. Returns true when a follow is owed now. */
  release(now: number): boolean {
    this.held = false;
    this.momentumUntil = now + MOMENTUM_MS;
    const owed = this.owed && this.pinned;
    this.owed = false;
    return owed;
  }

  /** The content's DOM changed (lines added, swapped, text streamed in). */
  mutated(now: number) {
    this.mutatedAt = now;
  }

  /** A scroll event. Returns true when the content (not the reader) moved a pinned view off the end: follow again. */
  scroll(m: Metrics, now: number): boolean {
    const moved = m.top - this.lastTop;
    this.lastTop = m.top;
    // Another height of the view or its content since the last look (a pane narrower or lower, lines
    // that wrap anew): WebKit clamps `scrollTop` before any observer can say so.
    if (m.height !== this.height || m.client !== this.client) this.mutatedAt = now;
    this.height = m.height;
    this.client = m.client;
    if (now < this.ignoreUntil) return false;
    const dist = m.height - m.top - m.client;
    const user = this.userish(now);
    if (user && Math.abs(moved) > 1) this.direction = moved < 0 ? "up" : "down";
    if (user && moved < -0.5 && dist > 1) {
      this.pinned = false;
      return false;
    }
    // A jump up we did not see a gesture for (find in page, assistive tech) unpins, unless the
    // content just changed: then it was the content.
    if (!user && moved < -JUMP && dist > NEAR_END && now - this.mutatedAt > SETTLE_MS) {
      this.pinned = false;
      return false;
    }
    if (dist <= NEAR_END && !(this.held && moved < 0)) {
      this.pin();
      return false;
    }
    // Only a move up (a clamp) is followed back: a long smooth scroll to the end runs on by itself.
    return this.pinned && !user && !this.held && moved < 0;
  }

  /** Should we write `scrollTop = end` now (content or viewport changed)? */
  shouldFollow(): boolean {
    if (!this.pinned) return false;
    if (this.held) {
      this.owed = true;
      return false;
    }
    return true;
  }

  /** We are about to scroll ourselves. */
  programmatic(now: number, smooth = false) {
    this.ignoreUntil = now + (smooth ? SMOOTH_IGNORE_MS : INSTANT_IGNORE_MS);
  }

  /** A smooth scroll ended early (`scrollend`). */
  settled() {
    this.ignoreUntil = 0;
  }

  /** New entries at the end. */
  appended(n: number) {
    if (n > 0 && !this.pinned) this.unseen += n;
  }

  /** The reader opened something: they read there, the view stays with them. */
  read() {
    this.pinned = false;
  }

  pin() {
    this.pinned = true;
    this.unseen = 0;
  }

  /** The conversation changed (another session): start over. */
  reset() {
    this.pinned = true;
    this.unseen = 0;
    this.held = false;
    this.direction = null;
    this.ignoreUntil = 0;
    this.intentAt = -Infinity;
    this.momentumUntil = 0;
    this.lastTop = 0;
    this.owed = false;
    this.mutatedAt = -Infinity;
    this.height = this.client = 0;
  }
}

/** Binary search over items sorted by offset: index of the first one whose bottom edge is below `top`, or -1. */
export function firstVisible(n: number, at: (i: number) => { top: number; height: number }, top: number): number {
  let lo = 0;
  let hi = n - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const it = at(mid);
    if (it.top + it.height > top) {
      ans = mid;
      hi = mid - 1;
    } else lo = mid + 1;
  }
  return ans;
}

/**
 * How many entries came at the end since `was`: those after the newest one that is still there, less
 * what stood after it before (the sent message, swapped for the transcript's own). Older ones that
 * are loaded on top, or leave memory there, do not count.
 */
export function arrived(was: readonly { key: string }[], now: readonly { key: string }[]): number {
  for (let n = 0; n < Math.min(was.length, 20); n++) {
    const at = lastIndex(now, (e) => e.key === was[was.length - 1 - n]!.key);
    if (at >= 0) return Math.max(0, now.length - 1 - at - n);
  }
  return 0;
}
