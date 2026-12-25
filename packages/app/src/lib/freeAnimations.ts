/**
 * WebKit never frees a script animation that is over: about 3 KB per keyframe stay for as long as
 * the page lives, `cancel()` or not. The library plays its springs as animations with up to 200
 * keyframes, so every new step in a chat's run bar left half a megabyte behind (measured on macOS 27,
 * `scripts/dev/perf.mjs`): gigabytes after a few days. Letting go of the effect frees it.
 *
 * Import once, before anything animates.
 */
interface Played extends EventTarget {
  effect: { getTiming: () => { fill?: string } } | null;
  playState: string;
  /** "removed": a later one that holds its pose took this one's place. */
  replaceState?: string;
}

/** Lets go of `a`'s keyframes once it is over; one that holds its last pose keeps them until it is cancelled. */
export function freeWhenOver<A extends Played>(a: A): A {
  const over = () =>
    // Whoever plays it hears of the end first.
    setTimeout(() => {
      const holds = a.playState === "finished" && a.replaceState !== "removed" && /forwards|both/.test(a.effect?.getTiming().fill ?? "");
      if (!holds && (a.playState === "finished" || a.playState === "idle")) a.effect = null;
    });
  for (const e of ["finish", "cancel", "remove"]) a.addEventListener(e, over);
  return a;
}

if (typeof Element !== "undefined" && typeof Element.prototype.animate === "function") {
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (this: Element, ...how: Parameters<Element["animate"]>) {
    return freeWhenOver(animate.apply(this, how));
  };
}
