/**
 * Yes and no, the same way everywhere (D125): in the agents list, in a Claude chat, on Neural's cards, on
 * the phone. The order is `YES_FIRST` (lib/yesFirst.ts).
 */
import { Button, type ButtonProps } from 'fluid-goo';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { putYesFirst } from '../../lib/yesFirst';
import { Answers } from '../core/Answers';

/** Keeps the answers of Fluid Goo's asks inside the element in our order. */
export function useYesFirst<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => putYesFirst(ref.current));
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
