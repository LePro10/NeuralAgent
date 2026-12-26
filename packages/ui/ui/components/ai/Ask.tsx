/**
 * Yes and no, the same way everywhere (D125): in the agents list, in a Claude chat, on Neural's cards, on
 * the phone. The order is the person's choice (lib/yesFirst.ts).
 */
import { Button, useActionsOrder, type ButtonProps } from 'fluid-goo';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { putInstead, type YesSide } from '../../lib/yesFirst';
import { Answers } from '../core/Answers';

/** The side the yes stands on here, live. */
export const useYesSide = (): YesSide => (useActionsOrder() === 'action-first' ? 'left' : 'right');

/** Keeps what stands in for the yes on its side, in the asks inside the element. */
export function useInstead<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  const side = useYesSide();
  useLayoutEffect(() => putInstead(ref.current, side));
  return ref;
}

/** The two buttons alone, for a question that is already on screen (a row in the agents list). */
export function AllowDeny({ onAllow, onDeny, size }: { onAllow: () => void; onDeny?: () => void; size?: ButtonProps['size'] }) {
  return (
    <Answers
      yes={
        <Button size={size} variant="primary" onClick={onAllow}>
          Allow
        </Button>
      }
      out={
        onDeny && (
          <Button size={size} variant="soft" onClick={onDeny}>
            Deny
          </Button>
        )
      }
    />
  );
}
