/**
 * The buttons of an open dialog changed sides (the choice was made in another window): a click on its way to
 * Cancel would land on Delete. So for a moment no click counts there, as in a request (D104). The keyboard stays on
 * its button and is let through (a click made by a key has `detail` 0).
 */
export const HOLD_MS = 300;
/** As an object: Node 24 (the tests) does not take a listener away again by a bare `true`. */
const CAPTURE = { capture: true };
const DIALOG = '[role="dialog"], [role="alertdialog"], dialog';

/** Holds back the pointer's clicks in dialogs for `ms`; returns how to end it early. */
export function holdPresses(on: EventTarget, ms = HOLD_MS): () => void {
  const swallow = (e: Event) => {
    if (!(e as MouseEvent).detail || !(e.target as Element | null)?.closest?.(DIALOG)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  on.addEventListener('click', swallow, CAPTURE);
  const end = () => {
    clearTimeout(timer);
    on.removeEventListener('click', swallow, CAPTURE);
  };
  const timer = setTimeout(end, ms);
  return end;
}
