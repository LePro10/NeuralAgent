/** Two buttons that belong together, in the order of `YES_FIRST` (lib/yesFirst.ts). */
import type { ReactNode } from 'react';
import { YES_FIRST } from '../../lib/yesFirst';

/** `yes`: what the person came to do. `out`: Cancel, Deny, Discard. */
export function Answers({ yes, out }: { yes: ReactNode; out: ReactNode }) {
  return YES_FIRST ? (
    <>
      {yes}
      {out}
    </>
  ) : (
    <>
      {out}
      {yes}
    </>
  );
}
