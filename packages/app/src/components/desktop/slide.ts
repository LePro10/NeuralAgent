// The sidebar comes or goes: everything beside it moves once, from where it is (D113, D118).
//
// The window is one row of two columns, and one length says where the first one ends. That length is all that moves:
// the sidebar hangs on it, the page is as wide as what it leaves, and the browser lays out sidebar, toolbar and panes
// together in every frame. So nothing can come apart, at any speed: there is no second clock. What is dear to lay out,
// the contents of the panes, is held at its final size meanwhile (workspace/held.ts).
//
// AppShell closes the column in one step and slides the page in from the side; desktop.css takes that back.
import { prefersReducedMotion } from "fluid-goo";
import { useLayoutEffect, useRef, type RefObject } from "react";
import { holdDuring, seekEnd, sizeOf, startWhenPainted, type Size } from "../workspace/held";

const FRONT = ".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind]) .na-tile:not([data-behind])";
export const SLIDE_MS = 420;
/** Critically damped: nothing runs past its place. */
export const SLIDE_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

interface Stand {
  /** Where the sidebar's column ends. */
  column: number;
  /** The toolbar's room for the window's buttons, while the sidebar does not give it. */
  lead: number;
  /** What stands between the last tool and the window's edge ("1 needs you" comes with the sidebar's going). */
  tail: number;
}
interface Before {
  stand: Stand;
  /** The panes on screen and how large they are seen. */
  tiles: Map<HTMLElement, Size>;
}
interface Parts {
  frame: HTMLElement;
  header: HTMLElement;
  tools: HTMLElement | undefined;
}

function partsOf(root: HTMLElement): Parts | null {
  const frame = root.querySelector<HTMLElement>(".fg-shell__frame");
  const header = root.querySelector<HTMLElement>(".fg-shell__header");
  if (!frame || !header) return null;
  return { frame, header, tools: [...header.querySelectorAll<HTMLElement>(":scope > .na-bar__slot, :scope > .na-bar__actions:not(:empty)")].at(-1) };
}
const standOf = ({ frame, header, tools }: Parts): Stand => ({
  column: parseFloat(getComputedStyle(frame).gridTemplateColumns) || 0,
  lead: parseFloat(getComputedStyle(header).paddingInlineStart) || 0,
  tail: tools ? header.getBoundingClientRect().right - tools.getBoundingClientRect().right : 0,
});

let stop = () => {};
let going = false;
const hears = new Set<(when: "start" | "end") => void>();
/** The sidebar is on its way: what follows the page's width need not follow every step of it. */
export const sliding = () => going;
/** Called with the page laid out as it will be, before the first step, and when it is there. Returns the way to stop. */
export const onSlide = (f: (when: "start" | "end") => void) => (hears.add(f), () => void hears.delete(f));

const tilesOf = (root: HTMLElement) => new Map([...root.querySelectorAll<HTMLElement>(FRONT)].map((t) => [t, sizeOf(t)]));

function play(root: HTMLElement, { stand: was, tiles }: Before) {
  stop();
  const parts = partsOf(root);
  if (!parts) return;
  going = true;
  hears.forEach((f) => f("start"));
  const is = standOf(parts);
  const { frame, header, tools } = parts;
  let all: Animation[] = [];
  const release = holdDuring({ tiles, atEnd: () => seekEnd(all, SLIDE_MS) });
  const timing: KeyframeAnimationOptions = { duration: SLIDE_MS, easing: SLIDE_EASE, fill: "both" };
  const columns = (px: number) => ({ gridTemplateColumns: `${px}px minmax(0, 1fr)` });
  all = [frame.animate([columns(was.column), columns(is.column)], timing), header.animate([{ paddingInlineStart: `${was.lead}px` }, { paddingInlineStart: `${is.lead}px` }], timing)];
  if (tools && Math.abs(was.tail - is.tail) >= 0.5) all.push(tools.animate([{ marginInlineEnd: `${was.tail - is.tail}px` }, { marginInlineEnd: "0px" }], timing));
  // Who needs you is said where the tools have made room by then.
  const needs = header.querySelector(".na-needs");
  if (needs && is.tail > was.tail + 0.5) all.push(needs.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1, offset: 0.8 }, { opacity: 1 }], { duration: SLIDE_MS, fill: "both" }));
  root.querySelector<HTMLElement>(".na-desk")!.dataset.slides = "";
  let mine = true;
  startWhenPainted(all, () => mine);
  const end = () => {
    if (!mine) return;
    mine = false;
    clearTimeout(clock);
    stop = () => {};
    all.forEach((a) => a.cancel());
    delete root.querySelector<HTMLElement>(".na-desk")?.dataset.slides;
    release();
    going = false;
    hears.forEach((f) => f("end"));
  };
  // (The clock ends it too when the page is not drawn meanwhile.)
  const clock = setTimeout(end, SLIDE_MS * 3);
  all[0]!.onfinish = end;
  stop = end;
}

/** Plays the move whenever `collapsed` changes while there is a column (`column`): a window that gets narrow just has none. */
export function useSidebarSlide(root: RefObject<HTMLElement | null>, collapsed: boolean, column: boolean) {
  const last = useRef({ collapsed, column });
  const old = useRef<Before | null>(null);
  // Read while the page still stands as it was (React has not touched it yet).
  if (last.current.collapsed !== collapsed && last.current.column && column && root.current && !old.current && !prefersReducedMotion()) {
    const parts = partsOf(root.current);
    old.current = parts && { stand: standOf(parts), tiles: tilesOf(root.current) };
  }
  useLayoutEffect(() => {
    const changed = last.current.collapsed !== collapsed;
    last.current = { collapsed, column };
    const from = old.current;
    old.current = null;
    if (!changed) return;
    if (from && root.current) play(root.current, from);
    else stop();
  }, [collapsed, column, root]);
}
