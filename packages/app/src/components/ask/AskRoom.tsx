/** What stands beside the answers where a request does not fit: the way to all of it, and back. */
import { Button } from "fluid-goo";
import { createPortal } from "react-dom";
import type { AskGuard } from "./useAskGuard";

export function AskRoom({ guard: g, size }: { guard: AskGuard; size?: "sm" }) {
  if (g.room === "here" || !g.actions) return null;
  return createPortal(
    g.room === "tight" ? (
      <Button variant="primary" size={size} data-ask-own onClick={g.open}>
        Show all of it
      </Button>
    ) : (
      <Button variant="plain" size={size} data-ask-own="back" onClick={g.close}>
        Back
      </Button>
    ),
    g.actions,
  );
}
