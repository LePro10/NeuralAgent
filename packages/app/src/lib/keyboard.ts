// Who has the keyboard. A pane that comes to the front takes it (its prompt bar, its terminal, the
// launcher's first row); not while somebody walks the tab strip with the arrow keys: there the panes
// change under it, and Enter goes into the one that is shown.
import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent } from "react";

const FIELD = ".fg-composer__input, .xterm-helper-textarea, .na-picks__row[data-first], .na-browser__page";
const WALKING = "[data-walking]";

/** The arrow keys are on their way through the tab strip: nothing else takes the keyboard now. */
export const walkingTabs = () => !!document.activeElement?.closest(WALKING);

/** Somebody writes a name in the sidebar, or in what floats over the page: a pane that is finished only now does not take the letters out of it. */
const writingElsewhere = (me?: Element | null) => {
  const at = document.activeElement?.closest('.na-side__rename, :is(.fg-dialog, .fg-command)[data-state="open"]');
  return !!at && !(me && at.contains(me));
};

/** The keyboard is in use: what comes to the front leaves it there. (`me`: who asks, when it can be in a dialog itself.) */
export const keysTaken = (me?: Element | null) => walkingTabs() || writingElsewhere(me);

/** Whatever `el` has for letters gets them. */
export function focusField(el: Element | null | undefined) {
  el?.querySelector<HTMLElement>(FIELD)?.focus({ preventScroll: true });
}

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
