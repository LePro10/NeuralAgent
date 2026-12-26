/**
 * Motion vocabulary. The dashboard grew 14 hand-typed spring pairs; they all
 * collapse into these seven. Pick by what moves, not by taste:
 *
 * - snap    indicators that follow a choice (segmented pill, lens, active row)
 * - toggle  tiny, quick parts (switch thumb, check)
 * - sheet   panels, sheets, expanders, page stacks — no overshoot
 * - pop     things that appear with a little life (bubbles, cards, menus)
 * - soft    staggered lists and tiles
 * - grow    data (bars, rings) — slower, so the eye can read the change
 * - bouncy  one hero entrance per screen (orb, big number)
 */
export const SPRING = {
  snap: { type: 'spring', stiffness: 520, damping: 44, mass: 1 },
  toggle: { type: 'spring', stiffness: 700, damping: 30, mass: 1 },
  sheet: { type: 'spring', stiffness: 420, damping: 42, mass: 1 },
  pop: { type: 'spring', stiffness: 420, damping: 32, mass: 1 },
  soft: { type: 'spring', stiffness: 300, damping: 30, mass: 1 },
  grow: { type: 'spring', stiffness: 220, damping: 26, mass: 1 },
  bouncy: { type: 'spring', stiffness: 260, damping: 22, mass: 1 },
  /** Jelly: quick with a visible overshoot — liquid indicators (segmented pill, sidebar lens). Spring values after fluid-goo (MIT, (c) 2026 Frech-Dachs). */
  goo: { type: 'spring', stiffness: 380, damping: 24, mass: 1 },
  /** Trailing edge of a stretch: softer than `goo`. */
  drag: { type: 'spring', stiffness: 210, damping: 22, mass: 1 },
} as const;

/** Squash of a stretching element (after fluid-goo's squashFor): 1 at rest, down to 1 - max when stretched. */
export function squashFor(stretch: number, strength = 0.5, max = 0.22) {
  return 1 - Math.min(max, Math.max(0, stretch - 1) * strength);
}

export type SpringName = keyof typeof SPRING;

/** Cubic-bezier arrays for motion's `ease` (same curves as the CSS tokens). */
export const EASE = {
  outSoft: [0.22, 1, 0.36, 1],
  inOutDraw: [0.65, 0, 0.35, 1],
  pf: [0.77, 0, 0.18, 1],
  bounceLand: [0.3, 0, 0.3, 1],
} as const;

/** Entrance for the i-th item of a list: rises 12px, staggered, capped so long lists don't crawl. */
export function rise(i: number, step = 0.05, max = 8) {
  return {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, ease: EASE.outSoft, delay: Math.min(i, max) * step },
  } as const;
}

/**
 * Reduced motion: system setting or `.reduce-motion` on <html>. CSS handles
 * keyframes/transitions itself; anything animated in JS (springs, Web
 * Animations) must ask here and jump to the end instead.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
