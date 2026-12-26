/**
 * What moves with new output glides: it is at its new place at once and travels there, drawn by the
 * compositor. `scrollTop` is never animated, so a hand on the wheel, a measured line and the next change
 * always meet the real place. A further change on the way joins the same movement.
 */
import { prefersReducedMotion } from "fluid-goo";

const MS = 260;
const EASE = "cubic-bezier(0.3, 0.7, 0.1, 1)";

export class Glide {
  private runs = new Map<Element, Animation>();

  on(el: Element) {
    return this.runs.has(el);
  }

  /** How far from its place `el` is drawn now (px, positive: below it). */
  off(el: Element): number {
    return this.runs.has(el) ? new DOMMatrixReadOnly(getComputedStyle(el).transform).m42 : 0;
  }

  /** `el` stands `by` px above where it was a moment ago and comes from there, at most from `most`. */
  add(el: Element, by: number, most: number) {
    const from = Math.max(-most, Math.min(most, this.off(el) + by));
    this.stop(el);
    if (Math.abs(from) < 1 || prefersReducedMotion() || document.visibilityState !== "visible") return;
    // (WebKit may start it a few milliseconds from now; without `backwards` that frame shows the end of the way.)
    const frames = [{ transform: `translateY(${from}px)` }, { transform: "translateY(0)" }];
    const run = el.animate(frames, { duration: MS, easing: EASE, fill: "backwards" });
    this.runs.set(el, run);
    run.onfinish = () => this.runs.get(el) === run && this.stop(el);
  }

  stop(el: Element) {
    const run = this.runs.get(el);
    if (!run) return;
    this.runs.delete(el);
    run.cancel();
    // WebKit keeps a finished animation's keyframes for as long as it has an effect.
    run.effect = null;
  }

  stopAll() {
    for (const el of [...this.runs.keys()]) this.stop(el);
  }
}
