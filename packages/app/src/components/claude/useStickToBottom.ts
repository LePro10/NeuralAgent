/**
 * The transcript's scroll model (A3 §2.3): follow new output only while the reader is at the end, never
 * yank when they are further up. `StickModel` decides whether the view follows, `ReadingPlace` puts it
 * where the words before the reader stay; this hook wires both to the DOM.
 *
 * The caller renders `scrollerRef` on the scrolling element, `contentRef` on its content and `roomRef`
 * on an empty box after it.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { byTab } from "../../lib/keyboard";
import { ReadingPlace } from "./readingPlace";
import { arrived, StickModel } from "./stickModel";

export interface StickView {
  pinned: boolean;
  unseen: number;
  direction: "up" | "down" | null;
}

export interface StickOptions {
  /** Called before the view goes to its end: the last chance to change the content's height. Says how much it took off. */
  fit?: (view: HTMLElement) => number;
  /** The conversation's entries (user messages, turns, notices): what comes at their end while unpinned is "new". */
  entries: readonly { key: string }[];
  /** Another conversation: start pinned at its end. */
  resetKey: string;
  /** There is more above what is drawn: a wheel up at the top asks for it. */
  above: boolean;
  /** Another object whenever something new came from outside (not from a press in the content). */
  news: unknown;
}

const now = () => performance.now();

export function useStickToBottom(model: StickModel, o: StickOptions) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState<StickView>({ pinned: true, unseen: 0, direction: null });
  const room = useRef<HTMLDivElement>(null);

  const sync = useCallback(() => {
    setView((v) => (v.pinned === model.pinned && v.unseen === model.unseen && v.direction === model.direction ? v : { pinned: model.pinned, unseen: model.unseen, direction: model.direction }));
  }, [model]);

  const fit = useRef(o.fit);
  fit.current = o.fit;
  const above = useRef(o.above);
  above.current = o.above;
  const place = useRef<ReadingPlace | null>(null);
  place.current?.noted();
  const settle = useCallback(() => {
    place.current?.settle();
    sync();
  }, [sync]);

  // DOM listeners: user intent, scrolling, release.
  useEffect(() => {
    if (!el) return;
    let touchY = 0;
    let byPointer = false;
    // At the very top of all there is no further up: a chat that fits its pane stays at its end.
    const canUp = () => el.scrollTop > 0 || above.current;
    const onScroll = () => {
      const off = model.scroll({ top: el.scrollTop, height: (place.current?.end() ?? 0) + el.clientHeight, client: el.clientHeight }, now());
      if (off || place.current?.clipped()) settle();
      else place.current?.scrolled();
      sync();
    };
    const onWheel = (e: WheelEvent) => {
      place.current?.pressed(null);
      if (e.deltaY > 0 || (e.deltaY < 0 && canUp())) model.intent(now(), e.deltaY < 0);
      sync();
    };
    const onTouchStart = (e: TouchEvent) => {
      touchY = e.touches[0]?.clientY ?? 0;
      place.current?.pressed(null);
      model.hold(now());
    };
    const onTouchMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY ?? touchY;
      // Finger moving down = content moves down = towards older messages.
      if (Math.abs(y - touchY) > 2) {
        if (y < touchY || canUp()) model.intent(now(), y > touchY);
        model.hold(now());
        touchY = y;
        sync();
      }
    };
    const release = () => {
      if (model.release(now())) requestAnimationFrame(settle);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) release();
    };
    const onKey = (e: KeyboardEvent) => {
      if (/^(ArrowUp|PageUp|Home)$/.test(e.key) && canUp()) model.intent(now(), true);
      else if (/^(ArrowDown|PageDown|End| )$/.test(e.key)) model.intent(now(), false);
      sync();
    };
    // Tab went to something that is not on screen at the end: the view that goes there is the reader's, and stays there.
    const onFocus = (e: FocusEvent) => {
      if (!byTab() || !model.pinned) return;
      const top = (e.target as Element).getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
      if (top < (place.current?.end() ?? 0) + (parseFloat(getComputedStyle(el).paddingTop) || 0)) model.intent(now(), true);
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
    // A press on anything that opens or folds: what grows then is the reader's (`holdPlace.ts`).
    const onClick = (e: MouseEvent) => place.current?.pressed((e.target as Element).closest("button, summary, [role=button]"));
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    // On window (capture): the touched node may be replaced mid-gesture and never see the end.
    window.addEventListener("touchend", onTouchEnd, { passive: true, capture: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true, capture: true });
    el.addEventListener("keydown", onKey);
    el.addEventListener("focusin", onFocus);
    el.addEventListener("pointerdown", onPointerDown);
    el.addEventListener("click", onClick, true);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd, { capture: true });
      window.removeEventListener("touchcancel", onTouchEnd, { capture: true });
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("focusin", onFocus);
      el.removeEventListener("pointerdown", onPointerDown);
      el.removeEventListener("click", onClick, true);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [el, model, sync, settle]);

  // What changes the content's height without a render of ours (a step that opens, a picture, a font), and
  // the view's (the window, a pane beside it, the prompt bar): put right before it is painted.
  useLayoutEffect(() => {
    if (!el || !content || !room.current) return;
    const p = new ReadingPlace({ view: el, content, foot: content.querySelector<HTMLElement>(".cc-foot"), room: room.current }, model, (view) => fit.current?.(view) ?? 0);
    place.current = p;
    p.settle();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(settle);
    ro.observe(el);
    ro.observe(content);
    // What changes in the content, so a jump that follows it is not taken for the reader's.
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(() => model.mutated(now()));
    mo?.observe(content, { childList: true, subtree: true, characterData: true });
    return () => {
      ro.disconnect();
      mo?.disconnect();
      p.glide.stopAll();
      place.current = null;
    };
  }, [el, content, model, settle]);

  // Another conversation: pinned at its end.
  useLayoutEffect(() => {
    model.reset();
    place.current?.forget();
    sync();
  }, [o.resetKey, model, sync]);

  // Something new came: that is not what the reader pressed. (Unless what they opened is what they read now.)
  useLayoutEffect(() => {
    if (model.pinned) place.current?.pressed(null);
  }, [o.news, model]);

  // Entries changed: count new ones.
  const { entries, resetKey } = o;
  const seen = useRef({ entries, resetKey });
  useLayoutEffect(() => {
    const was = seen.current;
    if (was.entries !== entries && was.resetKey === resetKey) model.appended(arrived(was.entries, entries));
    seen.current = { entries, resetKey };
  }, [entries, resetKey, model]);

  // Any update may change what is above or under the reader: right again before anything else looks.
  useLayoutEffect(settle);

  const toBottom = useCallback(() => {
    if (place.current) place.current.toEnd();
    else model.pin();
    sync();
  }, [model, sync]);

  return { scrollerRef: setEl, contentRef: setContent, roomRef: room, ...view, toBottom, scroller: el };
}
