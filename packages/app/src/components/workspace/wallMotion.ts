// How the wall moves: every frame goes from where it is seen to its new place, once, all together.
//
// A split, a close, a zoom, a drop: the boxes change in one step (lib/boxes.ts), and what is inside
// them is laid out in that same step, once (held.ts). Only the frames then travel. All of them run on one clock and
// one curve, so the gaps between them do not change on the way, and as shares of the wall: a wall that gets wider
// meanwhile (the sidebar goes) takes them along.
import { prefersReducedMotion } from "fluid-goo";
import { flushSync } from "react-dom";
import { css, type Box, type Px, type Units } from "../../lib/boxes";
import { holdDuring, seekEnd, startWhenPainted } from "./held";

export const MOVE_MS = 220;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export interface Move {
  el: HTMLElement;
  from: Px;
  to: Px;
  /** Where it stands in the new layout; a pane that goes has no place there. */
  at?: Box;
  /** On top of the others while it travels. */
  over?: boolean;
}

const moving = new Set<Promise<void>>();
/** Resolves when no wall moves any more: what may wait for that, an agent's end say, is not seen in the middle of it. */
export const wallAtRest = async () => {
  while (moving.size) await Promise.all(moving);
};

export const canMove = () => typeof document !== "undefined" && typeof document.body.animate === "function" && document.visibilityState === "visible" && !prefersReducedMotion();

const near = (a: Px, b: Px) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;
const share = (n: number, of: number) => `${of > 0 ? (n / of) * 100 : 0}%`;
const shares = (p: Px, u: Units): Keyframe => ({ left: share(p.x, u.width), top: share(p.y, u.height), width: share(Math.max(0, p.w), u.width), height: share(Math.max(0, p.h), u.height) });
const place = (b: Box): Keyframe => ({ left: css(b.x), top: css(b.y), width: css(b.w), height: css(b.h) });

/** Holds the contents of these tiles at the size they have now, whatever their frames do (a divider in the hand). */
export function hold(tiles: Iterable<HTMLElement>): () => void {
  const bodies = [...tiles].flatMap((t) => [...t.querySelectorAll<HTMLElement>(".na-pane__body")]);
  const sizes = bodies.map((b) => {
    const { width, height } = getComputedStyle(b);
    return { width, height };
  });
  bodies.forEach((b, i) => {
    b.dataset.held = "";
    Object.assign(b.style, sizes[i]);
  });
  return () =>
    bodies.forEach((b) => {
      delete b.dataset.held;
      Object.assign(b.style, { width: "", height: "" });
    });
}

export class WallMotion {
  private running: { el: HTMLElement; animations: Animation[] }[] = [];
  private release = () => {};

  /** Where this tile is seen while it travels; null when it rests. */
  seen(el: HTMLElement): Px | null {
    if (!this.running.some((r) => r.el === el)) return null;
    const s = getComputedStyle(el);
    const n = (v: string) => parseFloat(v) || 0;
    return { x: n(s.left), y: n(s.top), w: n(s.width), h: n(s.height) };
  }

  /** Everything at its place now. */
  stop() {
    this.running.forEach((r) => r.animations.forEach((a) => a.cancel()));
    this.running = [];
    this.release();
    this.release = () => {};
  }

  /** Plays the way there. `covered`: tiles that are hidden in the new layout and stay to be seen until they are covered. */
  play(moves: Move[], covered: HTMLElement[], units: Units, done: () => void) {
    this.stop();
    const go = moves.filter((m) => !near(m.from, m.to));
    if (!go.length) return done();
    const timing: KeyframeAnimationOptions = { duration: MOVE_MS, easing: EASE, fill: "both" };
    let all: Animation[] = [];
    this.release = holdDuring({ tiles: new Map(go.map((m) => [m.el, m.from])), atEnd: () => seekEnd(all, MOVE_MS) });
    this.running = go.map(({ el, from, to, at, over }) => {
      const animations = [el.animate([shares(from, units), at ? place(at) : shares(to, units)], timing)];
      if (over) animations.push(el.animate([{ zIndex: 4 }, { zIndex: 4 }], timing));
      return { el, animations };
    });
    for (const el of covered) this.running.push({ el, animations: [el.animate([{ visibility: "visible", opacity: 1 }, { visibility: "visible", opacity: 1 }], timing)] });
    const mine = this.running;
    all = mine.flatMap((r) => r.animations);
    startWhenPainted(all, () => this.running === mine);
    // (The clock ends it too when the page is not drawn meanwhile.)
    const end = new Promise<void>((r) => {
      all[0]!.onfinish = all[0]!.oncancel = () => r();
      setTimeout(r, MOVE_MS * 4);
    }).then(() => {
      moving.delete(end);
      if (this.running !== mine) return;
      // First out of the page with what has gone, then the frames are let go: the other way round it
      // would stand there again for a frame.
      flushSync(done);
      this.stop();
    });
    moving.add(end);
  }
}
