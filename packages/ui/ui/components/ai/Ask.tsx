/**
 * Yes and no, the same way everywhere (D108): what you want to do stands left, the way out right. In the
 * agents list, in a Claude chat, on Neural's cards, on the phone.
 */
import { AgentAsk, Button, type AgentAskProps, type ButtonProps } from 'fluid-goo';
import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * Fluid Goo's asks put the way out first and have no prop for it. The answer moves in the page itself, not
 * by CSS: the picture, the Tab key and a screen reader then agree on the order.
 */
export function useYesFirst<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    for (const row of ref.current?.querySelectorAll('.fg-ask__actions') ?? []) {
      const yes = row.querySelector(':scope > :is(.fg-ask__allow, .fg-ask__approve, .fg-ask__send, .fg-ask__submit)');
      if (yes && row.firstElementChild !== yes) row.prepend(yes);
    }
  });
  return ref;
}

/** What an agent asks: Fluid Goo's `AgentAsk` with the answer left. */
export function Ask(props: AgentAskProps) {
  return <AgentAsk {...props} ref={useYesFirst<HTMLDivElement>()} />;
}

/** The two buttons alone, for a question that is already on screen (a row in the agents list). */
export function AllowDeny({ onAllow, onDeny, size }: { onAllow: () => void; onDeny?: () => void; size?: ButtonProps['size'] }) {
  return (
    <>
      <Button size={size} variant="primary" onClick={onAllow}>
        Allow
      </Button>
      {onDeny && (
        <Button size={size} variant="soft" onClick={onDeny}>
          Deny
        </Button>
      )}
    </>
  );
}
