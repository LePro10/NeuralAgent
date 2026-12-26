// A list of agents takes its new form in one move: an answered row leaves "Needs you", the rows
// under it come up from where they are, and the row fades in where it stands now. One layout, then
// transforms (as desktop/slide.ts does it). The keyboard stays in the list: when the row that had
// it is gone, the one in its place gets it.
import { prefersReducedMotion } from "fluid-goo";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { SLIDE_EASE, SLIDE_MS } from "../desktop/slide";

const PARTS = ".na-list__heading, .na-agent-row, .na-list__more, .na-list__note";
const OPEN = ".na-agent-row__open";

interface Before {
  tops: Map<Element, number>;
  /** The keyboard was on this row's title: its section's rows, and which of them it was. */
  focus: { agent: string; section: string; at: number } | null;
}

const place = (root: HTMLElement) => {
  const zero = root.getBoundingClientRect().top;
  return new Map([...root.querySelectorAll(PARTS)].map((el) => [el, el.getBoundingClientRect().top - zero]));
};
const rowsOf = (root: ParentNode, section: string) => [...root.querySelectorAll<HTMLElement>(`[data-section="${section}"] .na-agent-row[data-agent]`)];

function focusIn(root: HTMLElement): Before["focus"] {
  const row = document.activeElement?.closest<HTMLElement>(".na-agent-row[data-agent]");
  const section = row?.closest<HTMLElement>("[data-section]")?.dataset.section;
  return row && section && root.contains(row) ? { agent: row.dataset.agent!, section, at: rowsOf(root, section).indexOf(row) } : null;
}

/** Plays the change whenever `form` (which rows stand where) changes. The rows under the list go along. */
export function useSettle(list: RefObject<HTMLElement | null>, form: string) {
  const last = useRef(form);
  const old = useRef<Before | null>(null);
  const running = useRef<Animation[]>([]);
  const root = () => list.current?.parentElement ?? null;
  // Read while the page still stands as it was (React has not touched it yet).
  const box = root();
  if (last.current !== form && box && !old.current) old.current = { tops: place(box), focus: focusIn(box) };
  useLayoutEffect(() => {
    if (last.current === form) return;
    last.current = form;
    const was = old.current;
    old.current = null;
    const now = root();
    if (!was || !now) return;
    if (was.focus && (document.activeElement === document.body || !document.activeElement)) {
      const rows = rowsOf(now, was.focus.section);
      const to = rows[Math.min(was.focus.at, rows.length - 1)] ?? now.querySelector<HTMLElement>(`[data-agent="${was.focus.agent}"]`);
      to?.querySelector<HTMLElement>(OPEN)?.focus({ preventScroll: true });
    }
    running.current.forEach((a) => a.cancel());
    running.current = [];
    if (prefersReducedMotion()) return;
    for (const [el, top] of place(now)) {
      const from = was.tops.get(el);
      const dy = from === undefined ? 0 : from - top;
      if (from !== undefined && Math.abs(dy) < 0.5) continue;
      running.current.push(el.animate(from === undefined ? [{ opacity: 0 }, { opacity: 1 }] : [{ translate: `0 ${dy}px` }, { translate: "0 0" }], { duration: SLIDE_MS, easing: SLIDE_EASE }));
    }
  });
}
