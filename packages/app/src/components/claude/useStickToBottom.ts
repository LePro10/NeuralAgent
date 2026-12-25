/**
 * The transcript's scroll model (A3 §2.3): follow new output only while the reader is at the
 * end, never yank when they scrolled up, keep the first visible entry still when older history
 * is added on top. Decisions live in `StickModel`; this hook wires it to the DOM.
 *
 * The caller renders `scrollerRef` on the scrolling element and `contentRef` on its content.
 * Whenever the first drawn row changes (older history, the render window) the reader's line stays
 * in its place (`anchor.ts`).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { holdLine, moved, type Anchor } from "./anchor";
import { StickModel } from "./stickModel";

export interface StickView {
  pinned: boolean;
  unseen: number;
  direction: "up" | "down" | null;
}

export interface StickOptions {
  /** Number of entries (user messages, turns, notices): growth while unpinned counts as "new". */
  count: number;
  /** Key of the first drawn row: when it changes, rows were added or removed on top. */
  firstKey: string | null;
  /** Key of the last entry: a line swapped for another at the end (the sent one for the transcript's). */
  lastKey?: string | null;
  /** Another conversation: start pinned at its end. */
  resetKey: string;
}

const now = () => performance.now();

export function useStickToBottom(model: StickModel, o: StickOptions) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<StickView>({ pinned: true, unseen: 0, direction: null });
  const elRef = useRef<HTMLDivElement | null>(null);
  elRef.current = el;
  const contentEl = useRef<HTMLDivElement | null>(null);
  contentEl.current = content;
  /** The line at the top edge, while rows change above it. */
  const anchor = useRef<Anchor | null>(null);

  const sync = useCallback(() => {
    setView((v) => (v.pinned === model.pinned && v.unseen === model.unseen && v.direction === model.direction ? v : { pinned: model.pinned, unseen: model.unseen, direction: model.direction }));
  }, [model]);

  const follow = useCallback(() => {
    const s = elRef.current;
    if (!s || !model.shouldFollow()) return;
    const end = s.scrollHeight - s.clientHeight;
    if (Math.abs(s.scrollTop - end) > 0.5) {
      model.programmatic(now());
      s.scrollTop = s.scrollHeight;
    }
  }, [model]);

  // DOM listeners: user intent, scrolling, release.
  useEffect(() => {
    if (!el) return;
    let touchY = 0;
    let byPointer = false;
    const onScroll = () => {
      if (model.scroll({ top: el.scrollTop, height: el.scrollHeight, client: el.clientHeight }, now())) follow();
      sync();
    };
    const onWheel = (e: WheelEvent) => {
      if (e.deltaY) model.intent(now(), e.deltaY < 0);
      sync();
    };
    const onTouchStart = (e: TouchEvent) => {
      touchY = e.touches[0]?.clientY ?? 0;
      model.hold(now());
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY ?? touchY;
      // Finger moving down = content moves down = towards older messages.
      if (Math.abs(y - touchY) > 2) {
        model.intent(now(), y > touchY);
        model.hold(now());
        touchY = y;
        sync();
      }
    };
    const release = () => {
      if (model.release(now())) requestAnimationFrame(follow);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) release();
    };
    const onKey = (e: KeyboardEvent) => {
      if (/^(ArrowUp|PageUp|Home)$/.test(e.key)) model.intent(now(), true);
      else if (/^(ArrowDown|PageDown|End| )$/.test(e.key)) model.intent(now(), false);
      sync();
    };
    // A press on the scroller itself (not its content) is the scrollbar.
    const onPointerDown = (e: PointerEvent) => {
      if (e.target === el && e.pointerType === "mouse") {
        byPointer = true;
        model.hold(now());
      }
    };
    const onPointerUp = () => {
      if (!byPointer) return;
      byPointer = false;
      release();
    };
    const onScrollEnd = () => model.settled();
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    // On window (capture): the touched node may be replaced mid-gesture and never see the end.
    window.addEventListener("touchend", onTouchEnd, { passive: true, capture: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true, capture: true });
    el.addEventListener("keydown", onKey);
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("scrollend", onScrollEnd);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd, { capture: true });
      window.removeEventListener("touchcancel", onTouchEnd, { capture: true });
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("scrollend", onScrollEnd);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [el, model, sync, follow]);

  // Follow growth of the content (images, folds, the activity line) and of the viewport
  // (keyboard, composer height).
  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      follow();
      // Content that stops overflowing fires no scroll event: re-evaluate "at the end".
      model.scroll({ top: el.scrollTop, height: el.scrollHeight, client: el.clientHeight }, now());
      sync();
    });
    ro.observe(el);
    if (content) ro.observe(content);
    // What changes in the content, so a jump that follows it is not taken for the reader's.
    const mo = typeof MutationObserver === "undefined" || !content ? null : new MutationObserver(() => model.mutated(now()));
    mo?.observe(content!, { childList: true, subtree: true, characterData: true });
    return () => {
      ro.disconnect();
      mo?.disconnect();
    };
  }, [el, content, model, follow, sync]);

  // Another conversation: pinned at its end.
  useLayoutEffect(() => {
    model.reset();
    anchor.current = null;
    sync();
  }, [o.resetKey, model, sync]);

  // Entries changed: keep the anchor after a prepend, count new ones, follow.
  const prev = useRef<{ count: number; first: string | null; reset: string }>({ count: 0, first: null, reset: o.resetKey });
  const prepended = (p: { first: string | null; reset: string }) => p.reset === o.resetKey && p.first !== null && o.firstKey !== p.first;
  // The rows on top are about to change: the document still shows the old ones, so this is the last
  // moment to see where the reader's line is.
  anchor.current = !model.pinned && el && content && prepended(prev.current) ? holdLine(el, content) : null;
  useLayoutEffect(() => {
    const p = prev.current;
    const s = elRef.current;
    const c = contentEl.current;
    if (prepended(p) && s && c && anchor.current && !model.pinned) {
      const d = moved(s, c, anchor.current);
      if (d) {
        model.programmatic(now());
        s.scrollTop += d;
      }
      anchor.current = null;
    } else if (p.reset === o.resetKey && !prepended(p) && o.count > p.count && p.count > 0) {
      model.appended(o.count - p.count);
    }
    prev.current = { count: o.count, first: o.firstKey, reset: o.resetKey };
    follow();
    sync();
  }, [o.count, o.firstKey, o.lastKey, o.resetKey, model, follow, sync]); // eslint-disable-line react-hooks/exhaustive-deps

  const toBottom = useCallback(
    (opts: { smooth?: boolean } = {}) => {
      const s = elRef.current;
      model.pin();
      sync();
      if (!s) return;
      const smooth = !!opts.smooth && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      model.programmatic(now(), smooth);
      s.scrollTo({ top: s.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    },
    [model, sync],
  );

  return { scrollerRef: setEl, contentRef: setContent, ...view, toBottom, follow, scroller: el };
}
