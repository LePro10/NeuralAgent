// Who has the keyboard. A pane that comes to the front takes it (its prompt bar, its terminal, the
// launcher's first row); not while somebody walks the tab strip with the arrow keys: there the panes
// change under it, and Enter goes into the one that is shown.
//
// One rule for every shortcut of the app: what is on top has the keyboard. While a dialog, Settings, the palette or
// another layer is open, the page under it hears none of them (`layerWithKeys`; desktop/shortcuts.ts says what works in
// a layer). A menu is no layer: a shortcut closes it and does its work, as the menu's own rows say it will.
import { dismissTopOverlay, getOpenOverlays } from "fluid-goo";
import { useEffect, useRef, type MouseEvent } from "react";
import { keysOf, type KeyLayer } from "./keyLayer";
import { useSettingsRoute } from "./settingsRoute";

/** The layer that has the keyboard; null: the page has it. (The picture viewer and a call are the app's own, the rest is in the library's register.) */
export const layerWithKeys = (): KeyLayer | null => keysOf(getOpenOverlays().map((o) => o.kind), useSettingsRoute.getState().open, !!document.querySelector(".cc-viewer, [data-na-covers]"));

/** A shortcut of the page closes the menus that are open over it. */
export function closeMenus() {
  for (let n = getOpenOverlays().length; n > 0 && !layerWithKeys(); n--) if (!dismissTopOverlay()) return;
}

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

/** The question that was just answered has left the window: what it asked about does not move behind it. */
export async function questionGone() {
  for (const end = performance.now() + 1000; document.querySelector(".fg-dialog") && performance.now() < end; ) await new Promise(requestAnimationFrame);
}

/**
 * The pane one works in is the one with the keyboard, also when Tab or a screen reader took it there. `focus` into a pane
 * that is not the one in use: true when a person went there, and then what they chose keeps the keyboard, it does not go on
 * to the pane's field. What the app or a closing menu gives back is not such a way.
 */
let tabbed = false;
let went: EventTarget | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => (tabbed = e.key === "Tab" && !e.metaKey && !e.ctrlKey), true);
  window.addEventListener("pointerdown", () => (tabbed = false), true);
}
export function wentTo(focus: { target: EventTarget; relatedTarget: EventTarget | null }): boolean {
  const from = focus.relatedTarget;
  if (!tabbed && !(from instanceof Element && from.isConnected && from.closest("#root") && !from.closest('[role="menu"], [role="dialog"]'))) return false;
  went = focus.target;
  return true;
}
/** The last thing done was Tab: a focus that moves now was moved by the reader's own hand. */
export const byTab = () => tabbed;
/** Somebody went to this place of the pane that `field` is in, and is still there. */
export const isThere = (field: Element | null | undefined) => !!went && went === document.activeElement && !!field && field.closest(".na-pane") === document.activeElement!.closest(".na-pane");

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

/**
 * Letters typed for a pane that is still on its way (`coming`: its workspace is being built; or the palette it was
 * chosen in is just leaving) wait here and are in its field as soon as it has the keyboard.
 */
let early = "";
let looking = 0;
let look = () => {};
export function typeEarly(letter: string, coming: () => boolean) {
  early = letter === "Backspace" ? early.slice(0, -1) : early + letter;
  if (looking) return;
  const end = performance.now() + 3000;
  look = () => {
    cancelAnimationFrame(looking);
    looking = 0;
    const at = document.activeElement;
    // (Somebody writes in something else by now, or opened it: the letters were not for that.)
    const elsewhere = !!layerWithKeys() || (!!at?.matches("input, textarea, [contenteditable]") && !keysFree(at) && !at.closest(FRONT_PANE));
    if (elsewhere || performance.now() > end) return void (early = "");
    const field = coming() ? null : frontField();
    if (!field) return void (looking = requestAnimationFrame(look));
    const letters = early;
    early = "";
    if (letters) document.execCommand("insertText", false, letters);
  };
  looking = requestAnimationFrame(look);
}
/** Letters are waiting (they are put in now if their field is there): the next one goes after them. */
export const typedEarly = () => looking > 0 && (look(), looking > 0);

/** The keyboard goes to the pane in front if nobody has it; its field, when it takes letters. */
export function frontField(): HTMLElement | null {
  const at = document.activeElement;
  if (!at || at === document.body || at.closest(FLOATS)) focusFrontPane();
  const now = document.activeElement;
  return now instanceof HTMLElement && now.matches("textarea, input") && now.closest(FRONT_PANE) ? now : null;
}
/** The pane in front is there and what it has for letters is not yet (a chat that is being read). */
export const fieldComing = () => {
  const pane = document.querySelector(FRONT_PANE);
  return !!pane && !pane.querySelector(FIELD);
};
/** Nobody has the keyboard: it is on the page itself, or in something that is on its way out. */
export const keysFree = (at: EventTarget | null) => at === document.body || (at instanceof Element && !!at.closest(FLOATS) && !layerWithKeys());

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
