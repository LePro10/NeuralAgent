// Who has the keyboard. A pane that comes to the front takes it (its prompt bar, its terminal, the
// launcher's first row); not while somebody walks the tab strip with the arrow keys: there the panes
// change under it, and Enter goes into the one that is shown.
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

/** Files: the text being edited, else the folder, else (the folder put aside) the file. */
const FILES = ".na-file__editor textarea, .na-files:not(:has(.na-file__editor)) .na-files__side:not([inert]) .na-files__scroll, .na-files:not(:has(.na-file__editor)) .na-files__side[inert] ~ .na-files__viewer .na-file__body";
const FIELD = `.fg-composer__input, .xterm-helper-textarea, .na-picks__row[data-first], .na-browser__page, ${FILES}`;
const WALKING = "[data-walking]";

/** The arrow keys are on their way through the tab strip: nothing else takes the keyboard now. */
export const walkingTabs = () => !!document.activeElement?.closest(WALKING);

/**
 * What floats over the page and is open, each by a selector of its own. Said by the app: the library marks it as open only
 * a frame after its field has the keyboard.
 */
const floating = new Set<string>();
/** The same by the library's mark, for the few that do not say it themselves. */
const OVER = ':is(.fg-dialog, .fg-drawer, .fg-command)[data-state="open"]';

/**
 * A name is being written in the sidebar, or something is open over the page (it may only be about to take the
 * keyboard): a pane that is finished only now does not take the letters.
 */
const writingElsewhere = (me: Element | null) =>
  !!document.activeElement?.closest(".na-side__rename") ||
  [...floating].some((own) => !me?.closest(own)) ||
  [...document.querySelectorAll(OVER)].some((over) => !over.contains(me));

/** The keyboard is in use: what comes to the front leaves it there. (`me`: who asks, when it can be in a dialog itself.) */
export const keysTaken = (me: Element | null = null) => walkingTabs() || writingElsewhere(me);

/**
 * Now, or as soon as the dialog that somebody chose from is gone ("New tab", Files): until then the page
 * under it cannot take the keyboard. Returns the way to call it off.
 */
export function whenKeysFree(take: () => void): () => void {
  let frame = 0;
  const look = () => void (keysTaken() || document.activeElement?.closest(".fg-dialog__panel") ? (frame = requestAnimationFrame(look)) : take());
  look();
  return () => cancelAnimationFrame(frame);
}

/** Whatever `el` has for letters gets them. */
export function focusField(el: Element | null | undefined) {
  el?.querySelector<HTMLElement>(FIELD)?.focus({ preventScroll: true });
}

const FRONT_PANE = ".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind]) .na-pane[data-focused]";
/** The pane in front gets the keyboard. */
export const focusFrontPane = () => focusField(document.querySelector(FRONT_PANE));

/**
 * What floats over the page is gone, and nobody has the keyboard: the pane in front takes it. (It may have been
 * finished while the dialog was still there, and left the keyboard in it.) `own`: a selector for this one alone. The
 * next dialog may be on its way in already, and still looks like one that leaves: its keyboard is not touched.
 */
export function useKeysAfter(open: boolean, own: string) {
  const was = useRef(open);
  useLayoutEffect(() => {
    if (!open) return;
    floating.add(own);
    return () => void floating.delete(own);
  }, [open, own]);
  useEffect(() => {
    const closed = was.current && !open;
    was.current = open;
    if (!closed || document.documentElement.dataset.shell !== "desktop") return;
    requestAnimationFrame(() => {
      if (floating.size || document.querySelector(OVER)) return;
      const at = document.activeElement;
      if (!at || at === document.body || at.closest(own)) focusFrontPane();
    });
  }, [open, own]);
}

let overlays = 0;
/** A class that only this dialog or drawer has. */
export const useOwnClass = () => useState(() => `na-over-${++overlays}`)[0];

let byPointer = false;
const within = (e: { currentTarget: Element; target: EventTarget }) => e.currentTarget.contains(e.target as Node);

/**
 * A row of buttons that acts on a pane: pressed with the pointer they leave the keyboard where it is, and a
 * menu that was opened that way gives it back to the pane (the library hands it to the button). Reached
 * with Tab, a button keeps it.
 */
export const keysStayIn = (pane: () => Element | null | undefined) => ({
  onMouseDown: (e: MouseEvent) => within(e) && !(e.target as Element).closest("input, textarea") && e.preventDefault(),
  onPointerDownCapture: (e: PointerEvent) => within(e) && void (byPointer = true),
  onKeyDownCapture: (e: KeyboardEvent) => within(e) && void (byPointer = false),
  onFocusCapture: (e: FocusEvent) => {
    if (byPointer && within(e) && (e.relatedTarget as Element | null)?.closest('[role="menu"]')) focusField(pane());
  },
});
