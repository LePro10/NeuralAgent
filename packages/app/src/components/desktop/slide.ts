// The sidebar comes or goes: everything beside it moves once, from where it is (D113).
//
// AppShell lays the content out at its new width and slides the whole column in from the side. The
// first frame then showed the content at its new width in its old place: the title under the window
// buttons, the tools past the window's edge. Here the column itself stands still (desktop.css) and
// each part travels its own way: a pane's left edge with the sidebar, its right edge as far as it
// has to, a centred column half of it, a tool that stays where it was not at all. One layout, then
// transforms; what a pane is wider or narrower by is clipped off or painted on, never laid out.
import { prefersReducedMotion } from "fluid-goo";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { travel } from "./travel";

/** What moves, outer parts first. `box`: its width changes in sight too. */
const FRONT = ".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind]) .na-tile:not([data-behind])";
const BOXES = `.na-sheet, ${FRONT} .na-pane, ${FRONT} .fg-composer__field`;
const PARTS = [
  BOXES,
  // the window's row
  ".na-bar__lead > *, .na-bar__actions > *, .na-needs, .na-wsbar__name, .na-wsbar__pane, .na-wsbar__tabs, .na-wsbar__tools, .na-wsbar > .na-wsbar__group, .na-wsbar > .fg-menu-anchor",
  // inside a page or a pane: what is centred or stands at the far end
  `.na-page__body, ${FRONT} :is(.na-pane__actions, .cc-column, .cc-dock__inner, .cc-jump, .na-launch__inner, .fg-composer__trailing, .fg-agent-composer__footer-end)`,
].join(", ");

export const SLIDE_MS = 420;
/** Critically damped: nothing runs past its place, or the sidebar would cross the pane beside it. */
export const SLIDE_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

interface Place {
  el: HTMLElement;
  left: number;
  width: number;
}

const places = (root: HTMLElement): Place[] =>
  [...root.querySelectorAll<HTMLElement>(PARTS)].flatMap((el) => {
    const r = el.getBoundingClientRect();
    return r.width && r.height ? [{ el, left: r.left, width: r.width }] : [];
  });

let running: Animation[] = [];

function play(old: Place[], root: HTMLElement) {
  running.forEach((a) => a.cancel());
  running = [];
  const was = new Map(old.map((p) => [p.el, p]));
  const list = places(root).flatMap((is) => {
    const w = was.get(is.el);
    return w ? [{ was: w, is }] : [];
  });
  const timing: KeyframeAnimationOptions = { duration: SLIDE_MS, easing: SLIDE_EASE };
  travel(list, (a, b) => b.el.contains(a.el)).forEach(({ dx, dw }, i) => {
    const { el } = list[i]!.is;
    const from: Keyframe = {};
    const to: Keyframe = {};
    if (Math.abs(dx) >= 0.5) {
      from.translate = `${dx}px 0`;
      to.translate = "0 0";
    }
    if (Math.abs(dw) >= 0.5 && el.matches(BOXES)) {
      const cs = getComputedStyle(el);
      if (dw < 0) {
        // Wider than it was: the part past its old right edge is let out bit by bit.
        const round = `round ${cs.borderTopLeftRadius}`;
        from.clipPath = `inset(0 ${-dw}px 0 0 ${round})`;
        to.clipPath = `inset(0 0 0 0 ${round})`;
      } else {
        // Narrower: its own shape, painted on to the right, is drawn in.
        const own = cs.boxShadow === "none" ? "" : `, ${cs.boxShadow}`;
        const paint = el.classList.contains("fg-composer__field") ? "var(--na-paper-field)" : "var(--na-paper)";
        from.boxShadow = `${dw}px 0 0 0 ${paint}${own}`;
        to.boxShadow = `0 0 0 0 ${paint}${own}`;
      }
    }
    if (Object.keys(from).length) running.push(el.animate([from, to], timing));
  });
}

/** Plays the move whenever `collapsed` changes. Call it before anything that depends on the new width. */
export function useSidebarSlide(root: RefObject<HTMLElement | null>, collapsed: boolean) {
  const last = useRef(collapsed);
  const old = useRef<Place[] | null>(null);
  // Read while the page still stands as it was (React has not touched it yet).
  if (last.current !== collapsed && root.current && !old.current && !prefersReducedMotion()) old.current = places(root.current);
  useLayoutEffect(() => {
    if (last.current === collapsed) return;
    last.current = collapsed;
    const from = old.current;
    old.current = null;
    if (from && root.current) play(from, root.current);
  }, [collapsed, root]);
}
