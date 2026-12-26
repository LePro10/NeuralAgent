// How the wall moves: every frame goes from where it is seen to its new place, once, all together.
//
// A split, a close, a zoom, a drop: the boxes change in one step (lib/boxes.ts), and what is inside
// them is laid out for its new size in that same step, once. Only the frames then travel, with their
// contents held at the size they will have: a terminal fits itself one time, a chat wraps one time,
// and a pane that grows lets out what is already there. All frames run on one clock and one curve,
// so the gaps between them do not change on the way.
import { prefersReducedMotion } from "fluid-goo";
import { flushSync } from "react-dom";
import type { Px } from "../../lib/boxes";

export const MOVE_MS = 220;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export interface Move {
  el: HTMLElement;
  from: Px;
  to: Px;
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
const frame = (p: Px): Keyframe => ({ left: `${p.x}px`, top: `${p.y}px`, width: `${Math.max(0, p.w)}px`, height: `${Math.max(0, p.h)}px` });

/** Holds the contents of these tiles at the size they have now, whatever their frames do. */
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
  play(moves: Move[], covered: HTMLElement[], done: () => void) {
    this.stop();
    const go = moves.filter((m) => !near(m.from, m.to));
    if (!go.length) return done();
    // The one layout of the whole change: the contents at their new size.
    this.release = hold(go.map((m) => m.el));
    const timing: KeyframeAnimationOptions = { duration: MOVE_MS, easing: EASE };
    this.running = go.map(({ el, from, to, over }) => {
      const animations = [el.animate([frame(from), frame(to)], timing)];
      if (over) animations.push(el.animate([{ zIndex: 4 }, { zIndex: 4 }], { duration: MOVE_MS }));
      return { el, animations };
    });
    for (const el of covered) this.running.push({ el, animations: [el.animate([{ visibility: "visible", opacity: 1 }, { visibility: "visible", opacity: 1 }], { duration: MOVE_MS })] });
    const mine = this.running;
    // The new layout is worked out in the frames that come now. The way starts when that is done, or
    // the first look at it would be somewhere in the middle.
    const all = mine.flatMap((r) => r.animations);
    all.forEach((a) => a.pause());
    requestAnimationFrame(() => requestAnimationFrame(() => this.running === mine && all.forEach((a) => a.play())));
    // An interrupted way rejects `finished`; the clock ends it too when the page is not drawn meanwhile.
    const end = Promise.race([
      Promise.allSettled(all.map((a) => a.finished)),
      new Promise((r) => setTimeout(r, MOVE_MS * 4)),
    ]).then(() => {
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
