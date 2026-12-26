/**
 * One guard around every card that answers an agent: the chat's card, the row on the Agents page,
 * Neural's own requests. Nothing on the card acts unless the press began after the card was armed
 * (`arming.ts`), and the card is armed only while all of it can be read: `look.ts` measures that
 * several times a second and again at the press. A held key never acts. The card takes no keys by
 * itself: letters typed on it go to the message field, Enter acts only on the button or chosen
 * option that has the focus, and ⌘↩ (Ctrl+↩) is the one key for the main button, said on the button
 * while it works.
 *
 * A command whose end is below the edge of its box is not answered with yes before the end was on
 * the screen: the main button gives way to "Show the end", which scrolls there.
 *
 * Where the request does not fit, the main button gives way to "Show all of it", which lifts the
 * card out of its place over the window (`AskRoom.tsx`). If that is not enough either, it cannot be
 * allowed here. A no needs no reading: Deny, Cancel and Escape work there all the same.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useYesSide } from "@neuralagent/ui";
import { useOnScreen } from "../workspace/onScreen";
import { armedAt, arming, press, PUSH_MS, READ_MS, type Arming } from "./arming";
import { ACTIONS, look, readable, type Look } from "./look";

export const isMac = () => typeof navigator !== "undefined" && /^(Mac|iP)/.test(navigator.platform);

// ── the last presses in this window: one made just before a card came was not meant for it ──
const presses: { x: number; y: number; t: number }[] = [];
/** A mouse or finger went down and its click has not come yet. */
let pressing = false;
let confirmKeys: number[] = [];
/** When something was last scrolled: what moves then, the reader moves. */
let scrolledAt = -Infinity;
if (typeof window !== "undefined") {
  window.addEventListener(
    "pointerdown",
    (e) => {
      pressing = true;
      presses.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      if (presses.length > 12) presses.shift();
    },
    { capture: true, passive: true },
  );
  // (After the click itself has been handled; a press that ends in no click is over a moment after its end.)
  const over = () => setTimeout(() => (pressing = false), 60);
  for (const e of ["pointerup", "pointercancel", "click"]) window.addEventListener(e, over, { capture: true, passive: true });
  window.addEventListener("scroll", () => void (scrolledAt = performance.now()), { capture: true, passive: true });
  window.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (confirmKeys = [...confirmKeys.slice(-7), performance.now()]), { capture: true, passive: true });
}
/** The cards that stand in lists, and since when. */
const listed = new Map<HTMLElement, number>();
/** How long a card takes to grow to its buttons, on a phone too. */
const OPENING_MS = 450;
/** However early its first words were there: all of them stand this long before it is armed. */
const WHOLE_MS = 150;
/** Less than half a button is not another place (the card swings a little as it opens). */
const SLID = 16;
const NEAR = 12;
/** A pane's header is no higher than this. */
const ROOF_MAX = 120;
/** When somebody last pressed where this card stands now, before it `came`, or pressed Enter anywhere. */
function pressedOn(r: DOMRect, came: number): number {
  const on = presses.filter((p) => p.t < came && p.x >= r.left - NEAR && p.x <= r.right + NEAR && p.y >= r.top - NEAR && p.y <= r.bottom + NEAR);
  return Math.max(...confirmKeys.filter((t) => t < came), ...on.map((p) => p.t), -Infinity);
}

/** What acts. Reading aids (`data-free`: show the rest, open the diff) and text fields are never held back. */
const CONTROL = 'button, a, [role="checkbox"], [role="radio"], [role="tab"], [role="switch"]';
const TEXT = "input, textarea, [contenteditable]";
const LAYER = '[role="dialog"], [role="alertdialog"]:not([data-ask]), [role="menu"], [role="listbox"]';
const control = (t: EventTarget): HTMLElement | null => {
  const el = (t as HTMLElement).closest<HTMLElement>(CONTROL);
  return el && !el.closest("[data-free]") ? el : null;
};
/**
 * When the hand acted, not when the page got to it: while a big dialog leaves, a press can lie in the queue for half
 * a second, and the card under it would have grown old enough by then.
 */
function actedAt(): number {
  const now = performance.now();
  const at = window.event instanceof UIEvent ? window.event.timeStamp : now;
  return at > 0 && at < now ? at : now;
}
/** Says at the edge of the box that scrolls how much is still below. (The box itself is the library's: the hint lies on the card.) */
function tellMore(root: HTMLElement, l: Look | null): void {
  let hint = root.querySelector<HTMLElement>(":scope > [data-ask-hint]");
  const m = l?.more.reduce<Look["more"][number] | null>((a, b) => (a && a.lines >= b.lines ? a : b), null);
  if (!m) return hint?.remove();
  if (!hint) {
    hint = document.createElement("div");
    hint.dataset.askHint = "";
    root.append(hint);
  }
  // (Choices are no lines.)
  const words = m.side ? "More to the right" : m.box.querySelector(".fg-ask__options:not(.fg-ask__always)") ? "More below" : `${m.lines} more ${m.lines === 1 ? "line" : "lines"}`;
  if (hint.textContent !== words) hint.textContent = words;
  const [r, c] = [root.getBoundingClientRect(), m.box.getBoundingClientRect()];
  // In the strip under the box that scrolls (ask.css), on nothing one reads.
  hint.style.insetBlockStart = `${Math.round(c.bottom - r.top + (m.box.matches(".fg-ask__body") ? 2 : -28))}px`;
}

const PRIMARY = ":is(.fg-button--primary, .fg-button--danger)";
/** Deny, Cancel, "Keep planning": nothing happens by it. */
const refuses = (el: HTMLElement): boolean => el.matches(`:is(${ACTIONS}) .fg-button:not(${PRIMARY})`);

/** Where the whole request stands. `tight`: not here, it has to be opened. `none`: not even over the whole window. */
export type Room = "here" | "tight" | "open" | "none";

export interface GuardHandle {
  /** An act from outside the card (words sent from the field, Escape there) that answers it: does it count now? */
  may: () => boolean;
  /** The same for an act that lets nothing happen: it counts also where the request cannot be read. */
  mayRefuse: () => boolean;
}

export interface GuardOptions {
  /** The message field typed letters go to. */
  field?: () => HTMLTextAreaElement | null;
  /** ⌘↩ presses the main button: this card's view has the keyboard. */
  keys?: boolean;
  /** Words stand in the field: ⌘↩ would not say what it means, so it does nothing and is not shown. */
  words?: boolean;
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
  /** That key belongs to this card, also while it does nothing. */
  "data-keyed"?: "mac" | "other";
  /** What it is called here: its place on the button is kept on every card, or the button would grow when its pane gets the keyboard. */
  "data-mod": "mac" | "other";
  "data-room": Room;
  /** The end of the command has not been on the screen yet. */
  "data-rest"?: "";
  /** A press came too early. */
  "data-early"?: "";
}

export interface AskGuard {
  props: GuardProps;
  room: Room;
  /** The row of answers, once it is there. */
  actions: HTMLElement | null;
  /** A command's end is still to be seen; `showEnd` scrolls there. */
  rest: boolean;
  showEnd: () => void;
  /** Lifts the card over the window, and back. */
  open: () => void;
  close: () => void;
}

export function useAskGuard({ field, keys = false, words = false, handle }: GuardOptions): AskGuard {
  const onScreen = useOnScreen();
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const a = useRef<Arming>(arming(0, false));
  const [wait, setWait] = useState<"a" | "b" | null>("a");
  const waiting = useRef(wait);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Shows the wait, and ends it when it is over. What is filled stays filled, unless it starts `over`. */
  const tell = useCallback((over?: boolean) => {
    clearTimeout(timer.current);
    const left = armedAt(a.current) - performance.now();
    const main = root?.querySelector(`:is(${ACTIONS}) ${PRIMARY}:not([data-ask-own])`);
    const from = !over && waiting.current && main ? parseFloat(getComputedStyle(main).backgroundSize) || 0 : 0;
    waiting.current = left <= 0 ? null : waiting.current === "a" ? "b" : "a";
    if (root) {
      // Both at once: a new length on the fill that runs would make it jump.
      root.style.setProperty("--na-arm-from", `${from}%`);
      root.style.setProperty("--na-arm", `${Math.round(Math.min(left, 5000))}ms`);
      root.toggleAttribute("data-unread", left > 1e6);
      if (waiting.current) root.dataset.arming = waiting.current;
      else delete root.dataset.arming;
    }
    setWait(waiting.current);
    if (left > 0 && left < 1e6) timer.current = setTimeout(() => tell(), left);
  }, [root]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const [room, setRoom] = useState<Room>("here");
  const roomNow = useRef(room);
  roomNow.current = room;
  const [rest, setRest] = useState(false);
  const restNow = useRef(rest);
  /** The end has been on the screen: once is enough, scrolling back up takes nothing away. */
  const ended = useRef(false);
  const showEnd = useCallback(() => {
    const runs = root?.querySelector("[data-runs]");
    if (!runs) return;
    // The boxes of the card only: scrollIntoView would move the pane and the page as well.
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    for (let box = runs.parentElement; box && root!.contains(box); box = box.parentElement)
      if (box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY)) {
        const to = runs.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + 8;
        // Only its reason is left under it: all the way down, or the card would go on saying "1 more line".
        const all = box.scrollHeight - box.clientHeight - box.scrollTop;
        box.scrollBy({ top: all - to < box.clientHeight / 2 ? all : to, behavior });
      }
  }, [root]);
  const [early, setEarly] = useState(false);
  const calm = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(calm.current), []);
  /** Measures the card now, and notes since when it can be read. */
  const measure = useRef<() => void>(() => {});

  /** Since when it stands there folded, its buttons in front. */
  const folded = useRef<number | null>(null);
  const judge = useCallback(
    (held: boolean, no = false) => {
      measure.current();
      const shown = no ? (a.current.shown ?? folded.current) : a.current.shown;
      const r = press({ ...a.current, shown }, actedAt(), held);
      a.current = { ...r.next, shown: a.current.shown };
      if (!r.ok) {
        tell(true);
        // (While it cannot be read the card says why; a held key is nobody's impatience.)
        if (!held && a.current.shown !== null) {
          setEarly(true);
          clearTimeout(calm.current);
          calm.current = setTimeout(() => setEarly(false), 1600);
        }
      }
      return r.ok;
    },
    [tell],
  );
  if (handle) handle.current = { may: () => judge(false), mayRefuse: () => judge(false, true) };

  useLayoutEffect(() => {
    if (!root) return;
    const spot = root.querySelector(ACTIONS) ?? root;
    const gate = root.matches(".fg-ask--gate");
    const home = root.closest(".cc-view, .na-pane, main") ?? document.documentElement;
    const composer = root.closest(".cc-composer");
    let came = performance.now();
    /**
     * It has been painted. The page knows of it earlier: on a slow phone the frame that shows it can take half a second,
     * and that is not time somebody had to read. (No frame at all while the window is hidden: then it waits.)
     */
    let drawn = false;
    let at = spot.getBoundingClientRect();
    /** The last look at the clock: a gap means the computer or the window slept. */
    let clock = Date.now();
    /** What lies over the pane's upper edge (its header) ends here. */
    let roof = 0;
    let place = "";
    /** Since when it does not fit. */
    let short: number | null = null;
    let settled = came;
    let opening = true;
    /** Until when some of its words were still cut off. */
    let whole = came;
    a.current = arming(came, false, pressedOn(root.getBoundingClientRect(), came));
    // Between others that stood there already: it may stand where another one's Allow was.
    if (!gate && [...listed.values()].some((since) => came - since > PUSH_MS)) a.current.pushed = came;
    if (!gate) listed.set(root, came);

    const placeOf = () => {
      const [h, v] = [home.getBoundingClientRect(), window.visualViewport];
      return [window.innerWidth, window.innerHeight, v?.height, v?.offsetTop, h.top, h.width, h.height].map((n) => Math.round(n ?? 0)).join();
    };
    /**
     * Lets a card in the composer grow as far as its pane reaches, and no further. Nothing here is
     * measured off the card or the box around it that is still springing to its height: the height
     * it gets would change what it is worked out from, for ever.
     */
    const fit = () => {
      if (!gate) return;
      const v = window.visualViewport;
      let max = "";
      if (roomNow.current === "open" || roomNow.current === "none") {
        root.style.setProperty("--na-over-top", `${Math.round((v?.offsetTop ?? 0) + (v?.height ?? window.innerHeight) / 2)}px`);
        max = `${Math.round((v?.height ?? window.innerHeight) - 24)}px`;
      } else {
        const top = Math.max(home.getBoundingClientRect().top, v?.offsetTop ?? 0, roof);
        // The host stands on the message field: its foot stays where it is while its height moves.
        const host = root.closest(".fg-composer__gate-host");
        const around = host ? getComputedStyle(root.parentElement!) : null;
        const foot = host ? host.getBoundingClientRect().bottom - parseFloat(around!.paddingBottom) : root.getBoundingClientRect().bottom;
        const high = Math.max(96, Math.floor((foot - top - 10 - parseFloat(around?.paddingTop ?? "14")) / 2) * 2);
        max = `min(70dvh, 560px, ${high}px)`;
        root.toggleAttribute("data-squat", high < 124);
      }
      if (root.style.getPropertyValue("--fg-gate-max-h") !== max) root.style.setProperty("--fg-gate-max-h", max);
    };
    /**
     * The header of the pane: a low box that hangs from the pane's upper edge, in front of what the
     * card stands in. Looked for there, not at the card: it is the same wherever the card is on its
     * way, and a layer as tall as the window is none.
     */
    const findRoof = () => {
      const r = root.getBoundingClientRect();
      const upper = Math.max(0, home.getBoundingClientRect().top);
      let low = 0;
      for (const y of [8, 28, 48])
        for (const x of [r.left + 12, r.left + r.width / 2, r.right - 12]) {
          let el = document.elementFromPoint(x, upper + y);
          if (!el || root.contains(el) || el.contains(root) || composer?.contains(el) || el.closest(LAYER)) continue;
          while (el.parentElement && !el.parentElement.contains(root)) el = el.parentElement;
          const b = el.getBoundingClientRect();
          if (b.height <= ROOF_MAX && b.top <= upper + 24) low = Math.max(low, b.bottom);
        }
      return low;
    };

    const now = () => {
      const t = performance.now();
      const wall = Date.now();
      const slept = wall - clock > 1200;
      clock = wall;
      const here = placeOf();
      const resized = here !== place;
      if (resized) {
        // Another size: whatever did not fit may fit now.
        const first = place === "";
        [place, short, settled] = [here, null, t];
        delete root.dataset.scrolls;
        delete root.dataset.low;
        root.querySelector<HTMLElement>("[data-held]")?.style.removeProperty("min-height");
        if (!first && roomNow.current === "tight") setRoom((roomNow.current = "here"));
        if (!first && roomNow.current === "none") setRoom((roomNow.current = "open"));
      }
      roof = gate ? findRoof() : 0;
      fit();
      let l = look(root);
      // It gives up its empty space before a line of the request, and only then: not by the height of a pane,
      // but where something really does not fit (ask.css).
      if (gate && l.more.length && root.dataset.low === undefined && !root.matches("[popover]")) {
        root.dataset.low = "";
        l = look(root);
      }
      if (gate && l.more.length && root.dataset.scrolls === undefined) {
        // (It gets smaller by that: what was still in view may not be any more.)
        root.dataset.scrolls = "";
        l = look(root);
      }
      const cannot = roomNow.current === "tight" || roomNow.current === "none";
      folded.current = cannot && onScreen && !l.cover ? (folded.current ?? t) : null;
      tellMore(root, cannot ? null : l);
      // It does not fit: not a moment's matter (it opens, the pane grows), but settled so.
      if (cannot || !(l.lost || l.tight)) short = null;
      else if (onScreen && t - settled > 450) {
        short ??= t;
        if (t - short > 200) setRoom((roomNow.current = roomNow.current === "open" ? "none" : "tight"));
      }
      const r = spot.getBoundingClientRect();
      // (As it opens it grows into its place: nobody aimed at its buttons before they were there.)
      if (t - came < OPENING_MS) at = r;
      else if (Math.abs(r.top - at.top) >= SLID || Math.abs(r.left - at.left) >= SLID) {
        const pushed = !gate && !resized && Math.abs(r.top - at.top) >= SLID && t - scrolledAt > 200;
        at = r;
        a.current = { ...a.current, [pushed ? "pushed" : "moved"]: t };
      }
      // (It grows into its place: what was pressed there just before counts for all of it.)
      a.current = { ...a.current, before: Math.max(a.current.before, pressedOn(root.getBoundingClientRect(), came)) };
      const seen = drawn && onScreen && !cannot && readable(l);
      if (seen && !ended.current) {
        if (!l.behind) {
          // (What runs may come a moment after the card.)
          ended.current = !!root.querySelector("[data-runs]");
          // The main button comes where "Show the end" was: a second press on that one is no yes.
          if (restNow.current) a.current = { ...a.current, shown: a.current.shown === null ? null : t };
        }
        if (l.behind !== restNow.current) {
          setRest((restNow.current = l.behind));
          tell();
        }
      }
      const since = a.current.shown;
      // While the card opens, its end comes last, from behind the field; what it says is there from
      // the first frames, and a press from before it came has long landed.
      opening &&= t - came < OPENING_MS && (!l.cover || !!composer?.contains(l.cover));
      if (l.lost || l.tight) whole = t;
      const shown = !seen ? null : since === null ? (opening ? Math.max(came, whole - READ_MS + WHOLE_MS) : t) : slept ? t : since;
      if (shown !== since) a.current = { ...a.current, shown };
      if (shown !== since || a.current.moved === t || a.current.pushed === t) tell();
    };
    measure.current = now;
    now();
    tell();
    // The frame after the one that first has it: that one is on the screen by then.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        came = settled = performance.now();
        whole = Math.max(whole, came);
        drawn = true;
        now();
      });
    });
    // Another window may have lain on this one until now.
    const front = () => {
      if (a.current.shown !== null) (a.current = { ...a.current, shown: performance.now() }), tell();
    };
    const back = () => document.visibilityState === "visible" && front();
    window.addEventListener("focus", front);
    // (A tab or an app that comes back has the focus at times without being told.)
    document.addEventListener("visibilitychange", back);
    root.addEventListener("scroll", now, { capture: true, passive: true });
    window.addEventListener("resize", now);
    const poll = setInterval(now, 80);
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(poll);
      listed.delete(root);
      window.removeEventListener("focus", front);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("resize", now);
      root.removeEventListener("scroll", now, true);
      root.querySelector(":scope > [data-ask-hint]")?.remove();
      measure.current = () => {};
    };
  }, [root, onScreen, tell]);

  // The answers changed places (Settings, "Allow button"): the row stands where it stood, what one aims at does not.
  const side = useYesSide();
  const sideWas = useRef(side);
  useLayoutEffect(() => {
    if (sideWas.current === side) return;
    sideWas.current = side;
    a.current = { ...a.current, moved: performance.now() };
    tell(true);
  }, [side, tell]);

  // Over the window it stands in the browser's top layer: nothing around it can cut it off there.
  const over = room === "open" || room === "none";
  useLayoutEffect(() => {
    if (!root || !over || !root.showPopover) return;
    root.setAttribute("popover", "manual");
    root.showPopover();
    measure.current();
    return () => {
      if (root.isConnected) root.hidePopover();
      root.removeAttribute("popover");
    };
  }, [root, over]);
  // It rises from where the card stands (ask.css): one thing that comes nearer, not another one in its place.
  const open = useCallback(() => {
    if (root) {
      const r = root.getBoundingClientRect();
      const beside = Math.max(0, (innerWidth - Math.min(720, innerWidth - 24)) / 2 - 12);
      const from = (px: number, most: number) => `${Math.round(Math.max(-most, Math.min(most, px)))}px`;
      root.style.setProperty("--na-from-x", from(r.left + r.width / 2 - innerWidth / 2, beside));
      root.style.setProperty("--na-from-y", from(r.top + r.height / 2 - innerHeight / 2, 64));
    }
    // The phone's keyboard gives its room to the request.
    (document.activeElement as HTMLElement | null)?.blur?.();
    setRoom("open");
  }, [root]);
  const close = useCallback(() => setRoom("tight"), []);

  // A press beside it puts it back.
  useEffect(() => {
    if (!root || !over) return;
    const on = (e: globalThis.PointerEvent) => !root.contains(e.target as Node) && close();
    window.addEventListener("pointerdown", on, true);
    return () => window.removeEventListener("pointerdown", on, true);
  }, [root, over, close]);

  /** The press under way: did it start when it counted? */
  const down = useRef<{ ok: boolean; t: number } | null>(null);
  const key = useRef<{ ok: boolean; t: number } | null>(null);
  /** Our own click (⌘↩) was judged already. */
  const own = useRef(false);

  // Several questions on one card: from the first hand on it, its tabs and its buttons stay where the hand found them. A
  // longer question makes it taller under its head (composer.css), a shorter one leaves the room as it is.
  const host = root?.closest(".fg-composer__gate-host");
  const turned = useCallback(() => {
    const sheet = host && root?.querySelector("[role=tab]")?.closest<HTMLElement>(".fg-ask__sheet");
    if (!sheet || !root || root.matches("[popover]")) return;
    host.toggleAttribute("data-turned", true);
    sheet.dataset.held = "";
    sheet.style.minHeight = `${Math.max(sheet.offsetHeight, parseFloat(sheet.style.minHeight) || 0)}px`;
  }, [host, root]);
  useEffect(() => () => host?.removeAttribute("data-turned"), [host]);

  const onPointerDownCapture = useCallback(
    (e: PointerEvent<HTMLElement>) => {
      const el = control(e.target);
      if (!el) return void (down.current = null);
      const ok = judge(false, refuses(el));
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
      turned();
      const el = control(e.target);
      if (own.current || !el) return;
      const now = performance.now();
      const began = down.current ?? (key.current && now - key.current.t < 10_000 ? key.current : null);
      down.current = key.current = null;
      // No press seen here. A finger or a mouse pressed somewhere else, before this card stood; or
      // nothing was pressed at all: a screen reader or a switch clicks, and means this button.
      const ok = began ? began.ok : !pressing && judge(false, refuses(el));
      if (ok) return;
      e.preventDefault();
      e.stopPropagation();
    },
    [judge, turned],
  );
  const primary = useCallback(() => [...(root?.querySelectorAll<HTMLButtonElement>(`:is(${ACTIONS}) ${PRIMARY}:not(:disabled)`) ?? [])].find((b) => b.getBoundingClientRect().height > 0) ?? null, [root]);
  const go = useCallback(
    (held: boolean) => {
      // "Show all of it" answers nothing.
      if (roomNow.current === "tight") return held ? undefined : open();
      if (restNow.current) return held ? undefined : showEnd();
      if (!judge(held)) return;
      own.current = true;
      primary()?.click();
      own.current = false;
    },
    [judge, primary, open, showEnd],
  );

  const onKeyDownCapture = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      const t = e.target as HTMLElement;
      if (e.nativeEvent.isComposing) return;
      turned();
      const stop = () => (e.preventDefault(), e.stopPropagation());
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) return stop(), go(e.repeat);
      // Out of the card's own field, back to the words.
      if (t.matches(TEXT)) return e.key === "Escape" && !over && field?.() ? (stop(), field()!.focus({ preventScroll: true })) : undefined;
      // Lifted over the window, Escape puts it back; in its place it says no.
      if (e.key === "Escape" && over) return stop(), close();
      if (e.key === "Escape") return judge(e.repeat, true) ? undefined : stop();
      // The library's plan card says yes to Shift+Tab; here the key only walks through the controls.
      if (e.key === "Tab") return e.shiftKey ? e.stopPropagation() : undefined;
      if (e.key === "Enter" || e.key === " ") {
        const c = t.closest<HTMLElement>(CONTROL);
        if (c?.closest("[data-free]")) return;
        const ok = judge(e.repeat, c !== null && refuses(c));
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
        if (over) close();
        if (f) (e.stopPropagation(), f.focus({ preventScroll: true }));
        else stop();
      }
    },
    [judge, go, primary, field, over, close, turned],
  );

  // ⌘↩ from anywhere in this view. Beside words in the field it means neither yes nor "send": nothing.
  useEffect(() => {
    if (!keys || !root) return;
    const mac = isMac();
    const on = (e: globalThis.KeyboardEvent) => {
      if (over && e.key === "Escape" && !root.contains(e.target as Node)) return e.preventDefault(), e.stopPropagation(), close();
      if (e.key !== "Enter" || e.shiftKey || e.altKey || e.isComposing || (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)) return;
      const t = e.target instanceof HTMLElement ? e.target : document.body;
      if (root.contains(t)) return; // onKeyDownCapture
      const f = field?.();
      const home = root.closest(".cc-view") ?? root.closest(".cc-composer");
      if (!t.contains(root) && !home?.contains(t)) return;
      if (!over && (words || f?.value.trim())) return t === f ? (e.preventDefault(), e.stopPropagation()) : undefined;
      if (t.closest(LAYER) || (t !== f && t.matches(TEXT))) return;
      // (While the end is still to be seen, "Show the end" stands where the main button was.)
      const button = restNow.current ? root.querySelector<HTMLElement>('[data-ask-own="end"]') : primary();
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
  }, [keys, words, over, root, field, go, primary, close]);

  const mac = useMemo(isMac, []);
  return {
    room,
    actions: root?.querySelector<HTMLElement>(ACTIONS) ?? null,
    open,
    close,
    rest,
    showEnd,
    props: {
      ref: setRoot,
      onPointerDownCapture,
      onClickCapture,
      onKeyDownCapture,
      "data-room": room,
      "data-mod": mac ? "mac" : "other",
      ...(rest ? { "data-rest": "" as const } : {}),
      ...(wait ? { "data-arming": wait } : {}),
      ...(early ? { "data-early": "" as const } : {}),
      ...(keys ? { "data-keyed": mac ? ("mac" as const) : ("other" as const) } : {}),
      ...(keys && (!words || over) ? { "data-confirm": mac ? ("mac" as const) : ("other" as const) } : {}),
    },
  };
}
