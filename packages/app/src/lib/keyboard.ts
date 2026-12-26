// Who has the keyboard. A pane that comes to the front takes it (its prompt bar, its terminal, the
// launcher's first row); not while somebody walks the tab strip with the arrow keys: there the panes
// change under it, and Enter goes into the one that is shown.
import { useEffect, useRef, type MouseEvent } from "react";

/** Files: the text being edited, else the folder, else (the folder put aside) the file. */
const FILES = ".na-file__editor textarea, .na-files:not(:has(.na-file__editor)) .na-files__side:not([inert]) .na-files__scroll, .na-files:not(:has(.na-file__editor)) .na-files__side[inert] ~ .na-files__viewer .na-file__body";
const FIELD = `.fg-composer__input, .xterm-helper-textarea, .na-picks__row[data-first], .na-browser__page, ${FILES}`;
const WALKING = "[data-walking]";

/** The arrow keys are on their way through the tab strip: nothing else takes the keyboard now. */
export const walkingTabs = () => !!document.activeElement?.closest(WALKING);

/** What floats over the page and is open (one that leaves says so from its first frame on). */
const FLOATS = ":is(.fg-dialog, .fg-drawer, .fg-command)";
const OVER = `${FLOATS}[data-state="open"]`;

/**
 * A name is being written in the sidebar, or something is open over the page (it may only be about to take the
 * keyboard): a pane that is finished only now does not take the letters.
 */
const writingElsewhere = (me: Element | null) =>
  !!document.activeElement?.closest(".na-side__rename") ||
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

/** So long after a letter somebody is still in the middle of writing. */
const WRITING_MS = 2000;
let wrote: { into: Element; at: number } | null = null;
if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (e) => {
      const into = e.target instanceof Element && e.target.matches("input, textarea, [contenteditable]") ? e.target : null;
      // (Any other key, Return and the shortcuts, may be what brings the next pane to the front.)
      const letter = e.isComposing || ((e.key.length === 1 || e.key === "Backspace") && !e.metaKey && !e.ctrlKey);
      wrote = into && letter ? { into, at: performance.now() } : null;
    },
    { capture: true, passive: true },
  );
  window.addEventListener("pointerdown", () => (wrote = null), { capture: true, passive: true });
}
/** Somebody writes in this window, and has done nothing else since. */
export const writingNow = () => wrote !== null && performance.now() - wrote.at < WRITING_MS && document.activeElement === wrote.into;

/** Whatever `el` has for letters gets them. */
export function focusField(el: Element | null | undefined) {
  // (An agent's chat waits behind its terminal, with its field.)
  const field = el && [...el.querySelectorAll<HTMLElement>(FIELD)].find((f) => !f.closest("[inert]"));
  field?.focus({ preventScroll: true });
}

const CONTROL = "a, button, input, textarea, select, summary, iframe, [contenteditable], [role]:not([role=article], [role=region], [role=group], [role=log], [role=figure], [role=presentation])";
/** Something of a chat that has the keyboard only because it was clicked, or to scroll it (a turn, a block of code): nothing is typed or pressed there. */
export const onlyRead = (el: Element) => !!el.closest(".cc-scroll") && !el.matches(CONTROL);

const FRONT_PANE = ".na-ws:not([data-ws-behind]) .na-ws__wall:not([data-behind]) .na-pane[data-focused]";
/** The pane in front gets the keyboard. */
export const focusFrontPane = () => focusField(document.querySelector(FRONT_PANE));

/**
 * What floats over the page is gone, and nobody has the keyboard: the pane in front takes it. (It may have been
 * finished while the dialog was still there, and left the keyboard in it.)
 */
export function useKeysAfter(open: boolean) {
  const was = useRef(open);
  useEffect(() => {
    const closed = was.current && !open;
    was.current = open;
    if (!closed || document.documentElement.dataset.shell !== "desktop") return;
    requestAnimationFrame(() => {
      if (document.querySelector(OVER)) return;
      const at = document.activeElement;
      if (!at || at === document.body || at.closest(FLOATS)) focusFrontPane();
    });
  }, [open]);
}

/**
 * A row of buttons that acts on a pane: pressed with the pointer they leave the keyboard where it is (and a menu that
 * was opened that way gives it back to whoever had it). Reached with Tab, a button keeps it.
 */
export const keysStay = {
  onMouseDown: (e: MouseEvent) => e.currentTarget.contains(e.target as Node) && !(e.target as Element).closest("input, textarea") && e.preventDefault(),
};
