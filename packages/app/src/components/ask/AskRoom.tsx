/** What stands beside the answers where a request is not all on the screen: the way to all of it, and back. */
import { Button } from "fluid-goo";
import { createPortal } from "react-dom";
import type { AskGuard } from "./useAskGuard";

export function AskRoom({ guard: g, size }: { guard: AskGuard; size?: "sm" }) {
  const end = g.rest && (g.room === "here" || g.room === "open");
  if ((g.room === "here" && !end) || !g.actions) return null;
  // None of them answers anything: they are free to press at once (data-free).
  return createPortal(
    <>
      {g.room === "tight" ? (
        <Button variant="primary" size={size} data-free data-ask-own onClick={g.open}>
          Show all of it
        </Button>
      ) : g.room !== "here" ? (
        <Button variant="plain" size={size} data-free data-ask-own="back" onClick={g.close}>
          Back
        </Button>
      ) : null}
      {end && (
        <Button variant="primary" size={size} data-free data-ask-own="end" onClick={g.showEnd}>
          Show the end
        </Button>
      )}
    </>,
    g.actions,
  );
}
