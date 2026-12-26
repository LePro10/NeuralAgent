/**
 * Where the yes stands, in every dialog, form, sheet, permission card, the Agents page and the phone (D125):
 * the one switch. false: the way out left, what you want to do right. true: the other way round. The page
 * itself follows it, not CSS, so the picture, the Tab key and a screen reader agree on the order.
 */
export const YES_FIRST = false;

/** The two in their order. `yes`: what the person came to do. `out`: Cancel, Deny, Later. */
export const inOrder = <T,>(yes: T, out: T, yesFirst: boolean = YES_FIRST): T[] => (yesFirst ? [yes, out] : [out, yes]);

/** The answers: the library's row, and the one of a row on the Agents page. */
const ROW = ':is(.fg-ask__actions, [data-ask-actions])';
const YES = ':is(.fg-ask__allow, .fg-ask__approve, .fg-ask__send, .fg-ask__submit)';
/** What stands in for the yes while the request cannot be answered yet (`AskRoom.tsx` in the app). */
const INSTEAD = '[data-ask-own]:not([data-ask-own="back"])';
/** "Always allow …" beside them (`AskExtra.tsx` in the app): it is read before either answer, in both orders. */
const EXTRA = '.na-ask-extra';

/**
 * Fluid Goo's asks put the way out first and have no prop for it: with `yesFirst` the answer is moved in the
 * page. Run it after every render (`useYesFirst`); without it nothing is touched.
 */
export function putYesFirst(root: Element | null, yesFirst: boolean = YES_FIRST): void {
  if (!yesFirst || !root) return;
  for (const row of root.matches(ROW) ? [root] : root.querySelectorAll(ROW))
    for (const what of [YES, INSTEAD]) {
      const el = row.querySelector(`:scope > ${what}`);
      const first = row.firstElementChild?.matches(EXTRA) ? row.firstElementChild.nextElementSibling : row.firstElementChild;
      if (el && first && first !== el) first.before(el);
    }
}
