/**
 * What of a card can be read at this moment, measured and not assumed: every line of its text
 * against everything that cuts it off (whatever its class is called), and what the pointer would
 * hit all over it. `useAskGuard.ts` asks before a press counts, and again at the press itself.
 */

export interface Look {
  /** Lines nobody can bring into view: cut off by a box that does not scroll or by the window, or under the card's own buttons. */
  lost: number;
  /** The card lies partly outside a page that scrolls, or a finger holds it aside: there is room for it, it is only not there now. */
  away: boolean;
  /** Boxes of the card that scroll, and how many lines are still below (or beside) their edge. */
  more: { box: HTMLElement; lines: number; side: boolean }[];
  /** A scrolling box shows so little that reading in it is guesswork. */
  tight: boolean;
  /** What lies on the card, or on the button that answers. */
  cover: Element | null;
  /** The end of what runs (`data-runs`) stands below the edge of a box, not on the screen. */
  behind: boolean;
}
export const readable = (l: Look): boolean => !l.lost && !l.away && !l.tight && !l.cover;

/** Three lines: with less, a long request is a peephole. */
const MIN_SEEN = 54;
/** A descender may be cut, a line may not. */
const SLACK = 0.15;
/** The answers are measured on their own (what a yes would also allow stands in their row, and is read like the rest); the hint is ours. */
export const ACTIONS = ".fg-ask__actions, [data-ask-actions]";
const NOT_TEXT = `:is(${ACTIONS}) .fg-button, [data-ask-hint], script, style`;

interface Box {
  el: HTMLElement | null;
  top: number;
  left: number;
  right: number;
  bottom: number;
  x: "open" | "cut" | "scroll";
  y: "open" | "cut" | "scroll";
}
/** On a phone the page fades out under its bar: what lies there is not to be read (phone.css). */
const headOf = (box: HTMLElement) => (box.matches(".fg-pane__scroller, .fg-mobile-shell__scroller") ? (box.querySelector<HTMLElement>(".fg-navbar-spacer")?.offsetHeight ?? 0) : 0);
const cuts = (overflow: string, over: boolean): Box["x"] => (overflow === "visible" ? "open" : (overflow === "auto" || overflow === "scroll") && over ? "scroll" : "cut");

/** The window as it can be seen: without what the phone's keyboard covers, or a pinch leaves outside. */
function windowBox(): Box {
  const v = window.visualViewport;
  const [left, top] = [v?.offsetLeft ?? 0, v?.offsetTop ?? 0];
  return { el: null, left, top, right: left + (v?.width ?? window.innerWidth), bottom: top + (v?.height ?? window.innerHeight), x: "cut", y: "cut" };
}
const onTop = (el: Element) => {
  try {
    return el.matches(":popover-open");
  } catch {
    return false; // a browser without popovers
  }
};
/** Everything that can cut off what is inside `el`, from the inside out. */
function boxesOf(el: Element, known: Map<Element, Box[]>, view: Box): Box[] {
  const have = known.get(el);
  if (have) return have;
  const up = onTop(el) || !el.parentElement ? [view] : boxesOf(el.parentElement, known, view);
  const s = getComputedStyle(el);
  let out = up;
  if (s.overflowX !== "visible" || s.overflowY !== "visible") {
    const h = el as HTMLElement;
    const r = h.getBoundingClientRect();
    const [left, top] = [r.left + h.clientLeft, r.top + h.clientTop + headOf(h)];
    out = [{ el: h, left, top, right: left + (h.clientWidth || r.width), bottom: r.top + h.clientTop + (h.clientHeight || r.height), x: cuts(s.overflowX, h.scrollWidth > h.clientWidth + 1), y: cuts(s.overflowY, h.scrollHeight > h.clientHeight + 1) }, ...up];
  }
  known.set(el, out);
  return out;
}

type Edges = Pick<DOMRect, "left" | "top" | "right" | "bottom">;
/** Lies one of the card's own answers on this line, as far as the line is in view? The layout keeps them apart; this is for the day it does not. */
function underAnswer(line: Edges, boxes: Box[], answers: { el: Element; at: DOMRect }[], el: Element): boolean {
  let { left, top, right, bottom } = line;
  for (const b of boxes) {
    if (b.x !== "open") [left, right] = [Math.max(left, b.left), Math.min(right, b.right)];
    if (b.y !== "open") [top, bottom] = [Math.max(top, b.top), Math.min(bottom, b.bottom)];
  }
  const most = (line.bottom - line.top) * SLACK;
  return answers.some(({ el: a, at }) => !a.contains(el) && Math.min(right, at.right) - Math.max(left, at.left) > 2 && Math.min(bottom, at.bottom) - Math.max(top, at.top) > most);
}

/** Every line of text in `root` against what cuts it off. */
function lines(root: HTMLElement): Pick<Look, "lost" | "away" | "more" | "tight"> {
  const known = new Map<Element, Box[]>();
  const view = windowBox();
  const more = new Map<HTMLElement, { below: Set<number>; side: Set<number> }>();
  const card = root.getBoundingClientRect();
  let lost = 0;
  let away = false;
  const answers = [...root.querySelectorAll(`:is(${ACTIONS}) button`)].map((el) => ({ el, at: el.getBoundingClientRect() })).filter(({ at }) => at.height > 0);
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    const el = t.parentElement;
    if (!el || !(t as Text).data.trim() || el.closest(NOT_TEXT)) continue;
    const boxes = boxesOf(el, known, view);
    // Said to a screen reader only: a box of a pixel.
    if (boxes.some((b) => b.el && root.contains(b.el) && (b.right - b.left <= 2 || b.bottom - b.top <= 2) && getComputedStyle(b.el).position === "absolute")) continue;
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) {
      if (r.width < 1 || r.height < 1) continue;
      if (underAnswer(r, boxes, answers, el)) lost++;
      let { top, bottom, left, right } = r;
      for (const b of boxes) {
        const mine = b.el !== null && root.contains(b.el);
        const hidden = b.y !== "open" && (top < b.top - (bottom - top) * SLACK || bottom > b.bottom + (bottom - top) * SLACK);
        // (An italic leans a little over its box.)
        const beside = b.x !== "open" && (left < b.left - 3 || right > b.right + 3);
        if (!hidden && !beside) continue;
        if (!hidden && !mine && card.width <= b.right - b.left + 1 && left >= card.left - 3 && right <= card.right + 3) {
          // (It would fit beside itself: a row that was swiped, a page on its way in or out.)
          away = true;
          break;
        }
        if ((hidden && b.y === "cut") || (beside && b.x === "cut")) {
          lost++;
          break;
        }
        const s = b.el!;
        // It scrolls, but not far enough: text that lies before the start of a box is never reached.
        if ((hidden && top < b.top - s.scrollTop - 2) || (beside && left < b.left - Math.abs(s.scrollLeft) - 2 && getComputedStyle(s).direction !== "rtl")) {
          lost++;
          break;
        }
        if (!mine) {
          away = true;
          break;
        }
        const m = more.get(s) ?? { below: new Set(), side: new Set() };
        more.set(s, m);
        if (hidden && bottom > b.bottom) m.below.add(Math.round(top));
        if (beside && right > b.right) m.side.add(Math.round(top));
        // Once scrolled to, it stands somewhere in this box: all of the box has to be in view.
        if (hidden) [top, bottom] = [b.top, b.bottom];
        if (beside) [left, right] = [b.left, b.right];
      }
    }
  }
  const tight = [...more.keys()].some((s) => s.scrollHeight > s.clientHeight + 1 && s.clientHeight < MIN_SEEN);
  return { lost, away, tight, more: [...more].filter(([, m]) => m.below.size || m.side.size).map(([box, m]) => ({ box, lines: m.below.size || m.side.size, side: !m.below.size })) };
}

/** Is the last line of what would run cut off just now? */
function endBehind(root: HTMLElement): boolean {
  const runs = root.querySelector("[data-runs]");
  if (!runs) return false;
  // The foot of the last line of text (not of a box around it, which has its padding).
  const range = document.createRange();
  const walk = document.createTreeWalker(runs, NodeFilter.SHOW_TEXT);
  let end: DOMRect | null = null;
  for (let t = walk.nextNode(); t; t = walk.nextNode()) {
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) if (r.height >= 1 && (!end || r.bottom > end.bottom)) end = r;
  }
  if (!end) return false;
  // (As `lines` judges a line: a descender may be cut, more may not.)
  return boxesOf(runs, new Map(), windowBox()).some((b) => b.y !== "open" && end.bottom > b.bottom + end.height * SLACK);
}

/** What is in front here, when it is neither part of the card nor something the card lies in. */
const foreign = (root: HTMLElement, x: number, y: number): Element | null => {
  const top = document.elementFromPoint(x, y);
  return top === null ? document.documentElement : !root.contains(top) && !top.contains(root) ? top : null;
};
/** Does anything lie here, a point every few letters? `inset`: round corners are not the card's own. */
function coveredAt(root: HTMLElement, r: Pick<DOMRect, "left" | "top" | "right" | "bottom">, step: number, inset: number): Element | null {
  const v = windowBox();
  const [l, t, rt, b] = [Math.max(r.left, v.left) + inset, Math.max(r.top, v.top) + inset, Math.min(r.right, v.right) - inset, Math.min(r.bottom, v.bottom) - inset];
  if (rt <= l || b <= t) return document.documentElement;
  const [nx, ny] = [Math.min(20, Math.ceil((rt - l) / step)), Math.min(14, Math.ceil((b - t) / step))];
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= ny; j++) {
      const on = foreign(root, l + ((rt - l) * i) / nx, t + ((b - t) * j) / ny);
      if (on) return on;
    }
  return null;
}

export function look(root: HTMLElement): Look {
  const text = lines(root);
  const row = root.querySelector(ACTIONS) ?? root;
  const buttons = [...row.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().height > 0);
  const v = windowBox();
  const { left, top, right, bottom, width, height } = root.getBoundingClientRect();
  // A button is there whole, or it is not there. A row of a page that scrolls (the Agents page), or one a finger
  // pushed aside, is somewhere else, not cut off: it comes back.
  const page = !!root.parentElement && boxesOf(root.parentElement, new Map(), v).some((b) => b.el && b.y === "scroll" && b.bottom - b.top >= height);
  const aside = width <= v.right - v.left + 1;
  let [cut, away] = [false, text.away];
  for (const b of buttons) {
    const r = b.getBoundingClientRect();
    if (r.top < v.top - 1 || r.bottom > v.bottom + 1) page ? (away = true) : (cut = true);
    else if (r.left < v.left - 1 || r.right > v.right + 1) aside ? (away = true) : (cut = true);
  }
  // (Under the answers there is only the card's edge.)
  const end = Math.max(...buttons.map((b) => b.getBoundingClientRect().bottom), top + 24);
  return { ...text, away, behind: endBehind(root), lost: text.lost + (cut ? 1 : 0), cover: coveredAt(root, { left, top, right, bottom: Math.min(bottom, end + 12) }, 44, 12) ?? buttons.reduce<Element | null>((on, b) => on ?? coveredAt(root, b.getBoundingClientRect(), 14, 3), null) };
}
