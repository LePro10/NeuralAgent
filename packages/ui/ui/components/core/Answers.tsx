/** Two buttons that belong together, in the order the person chose (lib/yesFirst.ts). */
import { useActionsOrder } from 'fluid-goo';
import { Fragment, type ReactNode } from 'react';

/** `yes`: what the person came to do. `out`: Cancel, Deny, Discard. */
export function Answers({ yes, out }: { yes: ReactNode; out: ReactNode }) {
  // (Keyed: when the order changes the buttons change places, not their meaning, and the keyboard stays on its button.)
  const row = [<Fragment key="out">{out}</Fragment>, <Fragment key="yes">{yes}</Fragment>];
  return <>{useActionsOrder() === 'action-first' ? row.reverse() : row}</>;
}
