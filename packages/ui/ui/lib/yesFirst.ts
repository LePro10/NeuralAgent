/**
 * Where the yes stands, in every dialog, form, sheet, permission card, the Agents page and the phone (D125, D-next):
 * a choice of the person (Settings, Appearance, "Allow button"), given to Fluid Goo as `actionsOrder`
 * (`fluid/DesignRoot.tsx`). The page itself follows it, not CSS, so the picture, the Tab key and a screen reader
 * agree on the order.
 */

/** Which side of the way out the yes stands on. */
export type YesSide = 'right' | 'left';

/**
 * A pair of buttons for `actions`, never written by hand. The way out always comes first in the list: the
 * library turns the two round where the yes stands on the left. `yes`: what the person came to do. `out`:
 * Cancel, Deny, Later. (Buttons of your own: `<Answers yes out>`.)
 */
export const inOrder = <T,>(yes: T, out: T): T[] => [out, yes];

/** The answers: the library's row, and the one of a row on the Agents page. */
const ROW = ':is(.fg-ask__actions, [data-ask-actions])';
/** What stands in for the yes while the request cannot be answered yet (`AskRoom.tsx` in the app). */
const INSTEAD = '[data-ask-own]:not([data-ask-own="back"])';
/** "Always allow …" beside them (`AskExtra.tsx` in the app): it is read before either answer, in both orders. */
const EXTRA = '.na-ask-extra';

/**
 * "Show the end" and "Show all of it" stand where the yes will be, on either side. They are put into the library's
 * row from outside and land at its end: with the yes on the left they are moved in the page. Run it after every
 * render (`useInstead`).
 */
export function putInstead(root: Element | null, side: YesSide): void {
  if (!root) return;
  for (const row of root.matches(ROW) ? [root] : root.querySelectorAll(ROW)) {
    const el = row.querySelector(`:scope > ${INSTEAD}`);
    if (!el) continue;
    if (side === 'right') {
      if (row.lastElementChild !== el) row.append(el);
      continue;
    }
    const first = row.firstElementChild?.matches(EXTRA) ? row.firstElementChild.nextElementSibling : row.firstElementChild;
    if (first && first !== el) first.before(el);
  }
}
