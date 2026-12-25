/**
 * One guard around every card that answers an agent: the chat's card, the row on the Agents page,
 * Neural's own requests. Nothing on the card acts unless the press began after the card was armed
 * (`arming.ts`); a held key never does. The card takes no keys by itself: letters typed on it go
 * to the message field, Enter acts only on the button or chosen option that has the focus, and
 * ⌘↩ (Ctrl+↩) is the one key for the main button, said on the button.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useOnScreen } from "../workspace/onScreen";
import { armedAt, arming, press, type Arming } from "./arming";

export const isMac = () => typeof navigator !== "undefined" && /^(Mac|iP)/.test(navigator.platform);

// ── the last presses in this window: one made just before a card came was not meant for it ──
const presses: { x: number; y: number; t: number }[] = [];
let confirmKey = -Infinity;
if (typeof window !== "undefined") {
  window.addEventListener(
    "pointerdown",
    (e) => {
      presses.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (presses.length > 12) presses.shift();
    },
    { capture: true, passive: true },
  );
  window.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (confirmKey = performance.now()), { capture: true, passive: true });
}
/** How long a card takes to grow to its buttons. */
const OPENING_MS = 250;
/** Less than half a button is not another place (the card swings a little as it opens). */
const SLID = 16;
const NEAR = 12;
/** When somebody last pressed where this card stands now, or pressed Enter anywhere. */
function pressedOn(r: DOMRect): number {
  const on = presses.filter((p) => p.x >= r.left - NEAR && p.x <= r.right + NEAR && p.y >= r.top - NEAR && p.y <= r.bottom + NEAR);
  return Math.max(confirmKey, ...on.map((p) => p.t));
}

/** What acts. Reading aids (`data-free`: show the rest, open the diff) and text fields are never held back. */
const CONTROL = 'button, a, [role="checkbox"], [role="radio"], [role="tab"], [role="switch"]';
const TEXT = "input, textarea, [contenteditable]";
const LAYER = '[role="dialog"], [role="alertdialog"]:not([data-ask]), [role="menu"], [role="listbox"]';
const control = (t: EventTarget): HTMLElement | null => {
  const el = (t as HTMLElement).closest<HTMLElement>(CONTROL);
  return el && !el.closest("[data-free]") ? el : null;
};
/** What can hold more than it shows. */
const SCROLLERS = ".fg-ask__body, .fg-ask__input, .fg-diff__body";
/** Says at the edge of whatever scrolls how much is still below. */
function tellMore(root: HTMLElement): void {
  for (const el of root.querySelectorAll<HTMLElement>(SCROLLERS)) {
    const below = Math.round(el.scrollHeight - el.clientHeight - el.scrollTop);
    const line = parseFloat(getComputedStyle(el.querySelector("code") ?? el).lineHeight) || 18;
    const n = Math.max(1, Math.round(below / line));
    const more = below <= 8 ? undefined : el.matches(".fg-ask__body") ? "More below" : `${n} more ${n === 1 ? "line" : "lines"}`;
    if (more === undefined) delete el.dataset.more;
    else if (el.dataset.more !== more) el.dataset.more = more;
  }
}

const PRIMARY = ".fg-ask__actions .fg-button--primary";

export interface GuardHandle {
  /** An act from outside the card (words sent from the field, Escape there) that answers it: does it count now? */
  may: () => boolean;
}

export interface GuardOptions {
  /** The message field typed letters go to. */
  field?: () => HTMLTextAreaElement | null;
  /** ⌘↩ presses the main button: this card's view has the keyboard. */
  keys?: boolean;
  handle?: { current: GuardHandle | null };
}

export interface GuardProps {
  ref: (el: HTMLElement | null) => void;
  onPointerDownCapture: (e: PointerEvent<HTMLElement>) => void;
  onClickCapture: (e: MouseEvent<HTMLElement>) => void;
  onKeyDownCapture: (e: KeyboardEvent<HTMLElement>) => void;
  /** The card waits a moment; the value changes when the wait starts over. */
  "data-arming"?: "a" | "b";
  /** The key on the main button, for this keyboard. */
  "data-confirm"?: "mac" | "other";
}

export function useAskGuard({ field, keys = false, handle }: GuardOptions): GuardProps {
  const onScreen = useOnScreen();
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const a = useRef<Arming>(arming(0, false));
  const [wait, setWait] = useState<"a" | "b" | null>("a");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Shows the wait, and ends it when it is over. */
  const tell = useCallback(() => {
    clearTimeout(timer.current);
    const left = armedAt(a.current) - performance.now();
    if (left <= 0) return setWait(null);
    root?.style.setProperty("--na-arm", `${Math.round(Math.min(left, 5000))}ms`);
    setWait((w) => (w === "a" ? "b" : "a"));
    if (left < 1e6) timer.current = setTimeout(tell, left);
  }, [root]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const judge = useCallback(
    (held: boolean) => {
      const r = press(a.current, performance.now(), held);
      a.current = r.next;
      if (!r.ok) tell();
      return r.ok;
    },
    [tell],
  );
  if (handle) handle.current = { may: () => judge(false) };

  // Seen from the moment it is on screen. Its buttons are watched: whatever moves them (the card
  // opening, the keyboard, a longer draft) moves them under a finger that was on its way.
  useLayoutEffect(() => {
    if (!root) return;
    const spot = root.querySelector(".fg-ask__actions, [data-ask-actions]") ?? root;
    let at = spot.getBoundingClientRect();
    let inView = at.bottom > 0 && at.top < window.innerHeight && at.height > 0;
    const see = () => {
      const now = inView && onScreen;
      if (now === (a.current.shown !== null)) return;
      // While the card opens, its buttons come last; its words are there from the first frame.
      const t = performance.now();
      a.current = { ...a.current, shown: !now ? null : t - came < OPENING_MS ? came : t };
      tell();
    };
    const came = performance.now();
    a.current = arming(came, inView && onScreen, pressedOn(root.getBoundingClientRect()));
    tell();
    const io = new IntersectionObserver((e) => {
      inView = e[e.length - 1]!.isIntersecting;
      see();
    });
    io.observe(spot);
    tellMore(root);
    const scrolled = () => tellMore(root);
    root.addEventListener("scroll", scrolled, { capture: true, passive: true });
    let tick = 0;
    const poll = setInterval(() => {
      if (++tick % 3 === 0) tellMore(root);
      const r = spot.getBoundingClientRect();
      if (Math.abs(r.top - at.top) < SLID && Math.abs(r.left - at.left) < SLID) return;
      at = r;
      a.current = { ...a.current, moved: performance.now() };
      tell();
    }, 80);
    return () => (io.disconnect(), clearInterval(poll), root.removeEventListener("scroll", scrolled, true));
  }, [root, onScreen, tell]);

  /** The press under way: did it start when it counted? */
  const down = useRef<{ ok: boolean; t: number } | null>(null);
  const key = useRef<{ ok: boolean; t: number } | null>(null);
  /** Our own click (⌘↩) was judged already. */
  const own = useRef(false);

  const onPointerDownCapture = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      if (!control(e.target)) return void (down.current = null);
      const ok = judge(false);
      down.current = { ok, t: performance.now() };
      if (ok) return;
      // The mouse came for the field, which was here a moment ago: it gets the keys.
      e.preventDefault();
      e.stopPropagation();
      if (e.pointerType === "mouse") field?.()?.focus({ preventScroll: true });
    },
    [judge, field],
  );
  const onClickCapture = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      if (own.current || !control(e.target)) return;
      const now = performance.now();
      const began = down.current ?? (key.current && now - key.current.t < 10_000 ? key.current : null);
      down.current = key.current = null;
      // No press seen here: it began before this card stood, or a screen reader clicks.
      const late = presses[presses.length - 1];
      const ok = began ? began.ok : late && now - late.t < 3000 ? false : judge(false);
      if (ok) return;
      e.preventDefault();
      e.stopPropagation();
    },
    [judge],
  );
  const primary = useCallback(() => root?.querySelector<HTMLButtonElement>(`${PRIMARY}:not(:disabled)`) ?? null, [root]);
  const go = useCallback(
    (held: boolean) => {
      if (!judge(held)) return;
      own.current = true;
      primary()?.click();
      own.current = false;
    },
    [judge, primary],
  );

  const onKeyDownCapture = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      const t = e.target as HTMLElement;
      if (e.nativeEvent.isComposing) return;
      const stop = () => (e.preventDefault(), e.stopPropagation());
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) return stop(), go(e.repeat);
      if (t.matches(TEXT)) return;
      if (e.key === "Escape") return judge(e.repeat) ? undefined : stop();
      // The library's plan card says yes to Shift+Tab; here the key only walks through the controls.
      if (e.key === "Tab") return e.shiftKey ? e.stopPropagation() : undefined;
      if (e.key === "Enter" || e.key === " ") {
        const c = t.closest<HTMLElement>(CONTROL);
        if (c?.closest("[data-free]")) return;
        const ok = judge(e.repeat);
        key.current = { ok, t: performance.now() };
        if (!ok || !c) return stop();
        if (e.key === " " || c.matches("button, a")) return;
        // Enter on the option that is chosen answers; on another row it does nothing.
        if (c.matches('[role="radio"][aria-checked="true"]')) {
          own.current = true;
          primary()?.click();
          own.current = false;
        }
        return stop();
      }
      // A letter is the start of a message: the field takes it, and what follows.
      if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const f = field?.();
        if (f) (e.stopPropagation(), f.focus({ preventScroll: true }));
        else stop();
      }
    },
    [judge, go, primary, field],
  );

  // ⌘↩ from the field (when it is empty: words there are the answer) or from anywhere in this view.
  useEffect(() => {
    if (!keys || !root) return;
    const mac = isMac();
    const on = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Enter" || e.shiftKey || e.altKey || e.isComposing || (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)) return;
      const t = e.target instanceof HTMLElement ? e.target : document.body;
      if (root.contains(t)) return; // onKeyDownCapture
      const f = field?.();
      const home = root.closest(".cc-view") ?? root.closest(".cc-composer");
      if (!t.contains(root) && !home?.contains(t)) return;
      if (t.closest(LAYER) || f?.value.trim() || (t !== f && t.matches(TEXT))) return;
      const button = primary();
      if (!button) return;
      e.preventDefault();
      e.stopPropagation();
      // Only what is really in front: not under a menu, a dialog or the terminal.
      const r = button.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (top && root.contains(top)) go(e.repeat);
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [keys, root, field, go, primary]);

  const mac = useMemo(isMac, []);
  return {
    ref: setRoot,
    onPointerDownCapture,
    onClickCapture,
    onKeyDownCapture,
    ...(wait ? { "data-arming": wait } : {}),
    ...(keys ? { "data-confirm": mac ? ("mac" as const) : ("other" as const) } : {}),
  };
}
