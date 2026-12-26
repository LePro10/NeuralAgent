/**
 * For a scroller that is not ours (the phone shell's; a pane has `readingPlace.ts`): keeps the reader's
 * line where it is while rows come or go above it (older history, the render window). The line is the element itself: rows keep their identity, so it is still in the document
 * afterwards; when it is not (its run of steps became longer, a turn got its prompt), one of the
 * next lines is, or its place counted from the end. (WebKit has no scroll anchoring of its own.)
 */
import { firstVisible } from "./stickModel.ts";

export interface Anchor {
  lines: { el: Element; off: number }[];
  /** Lines from the first one to the end. */
  left: number;
}

/** Every line that can be held on to, in reading order. The first turn's prompt is not one: rows come in under it. */
export const LINES = ".fg-agent-turn ~ .fg-agent-turn > .fg-agent-turn__head, .cc-lead ~ .fg-agent-turn > .fg-agent-turn__head, .fg-agent-turn__body > :not(.fg-agent-turn__rule), .cc-lead > *";
/** This many lines from the first visible one on are remembered. */
const HOLD = 12;

const topOf = (el: Element) => el.getBoundingClientRect().top;

/** The first lines at the top edge of `scroller`. */
export function holdLine(scroller: HTMLElement, content: HTMLElement): Anchor | null {
  const lines = content.querySelectorAll(LINES);
  const top = topOf(scroller);
  const i = firstVisible(
    lines.length,
    (j) => {
      const r = lines[j]!.getBoundingClientRect();
      return { top: r.top - top, height: r.height };
    },
    0,
  );
  if (i < 0) return null;
  return { lines: Array.from(lines).slice(i, i + HOLD).map((el) => ({ el, off: topOf(el) - top })), left: lines.length - i };
}

/** How far the line moved since. */
export function moved(scroller: HTMLElement, content: HTMLElement, a: Anchor | null): number {
  if (!a) return 0;
  let at = a.lines.find((l) => l.el.isConnected);
  if (!at) {
    const lines = content.querySelectorAll(LINES);
    const el = lines[Math.max(0, lines.length - a.left)];
    if (el) at = { el, off: a.lines[0]!.off };
  }
  if (!at) return 0;
  const d = topOf(at.el) - topOf(scroller) - at.off;
  return Math.abs(d) > 0.5 ? d : 0;
}
