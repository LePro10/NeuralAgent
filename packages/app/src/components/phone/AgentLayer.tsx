// An agent's screen over the tabs: it comes in from the trailing edge, leaves the way it came, and
// follows a finger that swipes it back. The tabs stay as they are underneath, so coming back is not a
// new page.
//
// The numbers and the rules are Fluid Goo's PaneStack (0.22.1), which moves every other page. The agent
// cannot be a pane of it: a pushed pane has no dock, and the tab bar cannot leave with the page below.
// So this is that push for two whole shells. Delete it the day the library's stack can do both
// (library-asks.md, "a pushed pane with a dock").
import { animateSpring, isStandalone, springs, type SpringAnimation } from "fluid-goo";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from "react";

/** A pan is a swipe back once it has gone this far, mostly sideways. */
const INTENT = 10;
/** The browser's own way back starts in this strip (not in an app of its own). */
const EDGE = 20;
/** Let go past this share of the width, or faster than this (px/s), the screen goes. */
const COMMIT = 0.5;
const FLICK = 500;
/** How far the tabs step aside under it, in percent of their width. */
const ASIDE = 30;

interface Drag {
  id: number;
  x0: number;
  y0: number;
  target: Element;
  /** Where the screen was when the finger took it, and where the finger was then. Null: not a swipe yet. */
  from: { at: number; x: number } | null;
  x: number;
  samples: [number, number][];
}

/** Something under the finger wants a sideways pan for itself. */
function claimed(target: Element, screen: Element): boolean {
  for (let n: Element | null = target; n && n !== screen; n = n.parentElement) {
    if (n instanceof HTMLElement && n.dataset.paneSwipe === "none") return true;
    if (n instanceof HTMLInputElement && n.type === "range") return true;
    const cs = getComputedStyle(n);
    if (cs.touchAction === "none" || (cs.touchAction.includes("pan-x") && !cs.touchAction.includes("pan-y"))) return true;
    // (A box of code that fits is panned by the browser all the same, and takes the finger from us on the way.)
    if (/(auto|scroll)/.test(cs.overflowX) && cs.touchAction !== "pan-y") return true;
  }
  return false;
}

/**
 * Shows `id`'s screen over the page in `under`. `shown` is what to draw: it outlives `id` until the screen is out
 * of sight. The rest goes on the screen's own element.
 */
export function useAgentLayer({ id, under, dim, onBack }: { id: string | null; under: RefObject<HTMLElement | null>; dim: RefObject<HTMLElement | null>; onBack: () => void }) {
  const [shown, setShown] = useState(id);
  if (id && id !== shown) setShown(id);
  const screen = useRef<HTMLDivElement>(null);
  /** 0: off the edge. 1: in place. */
  const at = useRef(id ? 1 : 0);
  const anims = useRef<SpringAnimation[]>([]);
  const drag = useRef<Drag | null>(null);
  /** The speed the finger let go with, for the way out it caused. */
  const flung = useRef(0);
  const noClickBefore = useRef(0);
  const latest = useRef({ id, onBack });
  latest.current = { id, onBack };

  const move = useMemo(() => {
    const parts = () => {
      const side = screen.current && getComputedStyle(screen.current).direction === "rtl" ? -1 : 1;
      return [
        [screen.current, (v: number) => ({ transform: `translate3d(${side * (1 - v) * 100}%, 0, 0)` })],
        [under.current, (v: number) => ({ transform: `translate3d(${-side * v * ASIDE}%, 0, 0)` })],
        [dim.current, (v: number) => ({ opacity: String(v) })],
      ].filter((p) => p[0]) as [HTMLElement, (v: number) => Keyframe][];
    };
    const now = () => anims.current[0]?.current() ?? { value: at.current, velocity: 0 };
    const stop = () => {
      const n = now();
      const old = anims.current;
      anims.current = [];
      for (const a of old) a.cancel();
      at.current = n.value;
      return n;
    };
    /** Nothing moves: no transform stays (fixed things inside measure from the screen again). */
    const rest = (v: 0 | 1) => {
      at.current = v;
      const page = under.current;
      delete screen.current?.dataset.moving;
      if (screen.current) screen.current.style.transform = v ? "" : "translate3d(100%, 0, 0)";
      if (page) {
        page.style.transform = "";
        page.style.visibility = v ? "hidden" : "";
      }
      if (dim.current) dim.current.style.opacity = String(v);
      if (!v && !latest.current.id) setShown(null);
    };
    /** The page below shows while the screen is on its way; it hears taps only once the screen is leaving. */
    const begin = () => {
      if (screen.current) screen.current.dataset.moving = "";
      if (under.current) under.current.style.visibility = "";
    };
    return {
      now,
      rest,
      take() {
        stop();
        begin();
        return at.current;
      },
      set(v: number) {
        at.current = v;
        for (const [el, write] of parts()) Object.assign(el.style, write(v));
      },
      to(v: 0 | 1, velocity?: number) {
        const from = stop();
        begin();
        const mine = parts().map(([el, write]) => animateSpring(el, write, springs.sheet, from.value, v, { velocity: velocity ?? from.velocity }));
        anims.current = mine;
        void mine[0]?.finished.then(() => {
          if (anims.current !== mine) return;
          anims.current = [];
          rest(v);
        });
      },
    };
  }, [under, dim]);

  const first = useRef(true);
  const open = id !== null;
  useLayoutEffect(() => {
    if (under.current) under.current.inert = open;
    // Where the app opened (a link, a notification) is simply there.
    if (first.current) {
      first.current = false;
      if (open) move.rest(1);
      return;
    }
    if (!open) {
      drag.current = null;
      // (The keyboard leaves with the screen it was for.)
      const field = document.activeElement;
      if (field instanceof HTMLElement && screen.current?.contains(field)) field.blur();
    }
    if (open || screen.current) move.to(open ? 1 : 0, open ? undefined : flung.current || undefined);
    flung.current = 0;
  }, [open, move, under]);

  const side = (e: PointerEvent) => (getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1);
  const onPointerDown = useCallback((e: PointerEvent<HTMLDivElement>) => {
    if (drag.current || !latest.current.id || e.pointerType === "mouse" || !e.isPrimary) return;
    const target = e.target as Element;
    // (A menu or a dialog of this screen stands elsewhere in the page; only its events come through here.)
    if (!e.currentTarget.contains(target)) return;
    const fromEdge = side(e) === 1 ? e.clientX : window.innerWidth - e.clientX;
    if (isStandalone() ? fromEdge >= EDGE && claimed(target, e.currentTarget) : fromEdge < EDGE || claimed(target, e.currentTarget)) return;
    drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, target, from: null, x: 0, samples: [] };
  }, []);
  const onPointerMove = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      const g = drag.current;
      if (!g || g.id !== e.pointerId) return;
      const width = e.currentTarget.offsetWidth || 1;
      const d = side(e);
      if (!g.from) {
        // Someone else took the pointer: it is theirs.
        if (e.target !== g.target && e.target !== e.currentTarget) return void (drag.current = null);
        const dx = (e.clientX - g.x0) * d;
        const dy = Math.abs(e.clientY - g.y0);
        if (Math.abs(dx) < INTENT && dy < INTENT) return;
        if (dx <= 0 || dx <= dy) return void (drag.current = null);
        // From where the screen is, also in the middle of its way in.
        g.from = { at: (1 - Math.min(1, Math.max(0, move.take()))) * width, x: e.clientX };
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      g.x = Math.min(width, Math.max(0, g.from.at + (e.clientX - g.from.x) * d));
      move.set(1 - g.x / width);
      g.samples = [...g.samples.slice(-5), [e.timeStamp, g.x]];
    },
    [move],
  );
  const lift = useCallback(
    (e: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const g = drag.current;
      if (!g || g.id !== e.pointerId) return;
      drag.current = null;
      if (!g.from) return;
      noClickBefore.current = e.timeStamp + 400;
      const width = e.currentTarget.offsetWidth || 1;
      // The speed of the last moves. A finger that came to rest first has none.
      const b = g.samples.at(-1);
      const a = b && g.samples.find(([t]) => b[0] - t <= 100);
      const speed = a && b && b[0] > a[0] && e.timeStamp - b[0] <= 80 ? ((b[1] - a[1]) / (b[0] - a[0])) * 1000 : 0;
      const v = -speed / width;
      if (cancelled || !(speed > FLICK || (g.x > width * COMMIT && speed > -FLICK))) return move.to(1, v);
      flung.current = v;
      latest.current.onBack();
    },
    [move],
  );
  const onClickCapture = useCallback((e: MouseEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.target as Element)) return;
    // The finger that swiped does not also tap what it lands on, and a screen on its way out is over.
    const swiped = e.timeStamp <= noClickBefore.current;
    noClickBefore.current = 0;
    if (!swiped && latest.current.id) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);

  return {
    shown: id ?? shown,
    screen: {
      ref: screen,
      onPointerDown,
      onPointerMove,
      onPointerUp: useCallback((e: PointerEvent<HTMLDivElement>) => lift(e, false), [lift]),
      onPointerCancel: useCallback((e: PointerEvent<HTMLDivElement>) => lift(e, true), [lift]),
      onClickCapture,
    },
  };
}
