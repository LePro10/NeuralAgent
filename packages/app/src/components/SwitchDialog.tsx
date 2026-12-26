// "Finish the update": the app is new, its background service is still the old one because agents
// run in it (lib/serviceSwitch.ts). One tap switches; if that would cut something off, this asks
// first and says what, and offers to wait until it is done.
import { inOrder } from "@neuralagent/ui";
import type { DialogAction } from "fluid-goo";
import { useCallback, useState, type ReactNode } from "react";
import { costLines, costsNothing, runs, switchCost, type SwitchCost } from "../lib/serviceSwitch";
import { useClient } from "../lib/store";
import { Dialog } from "./Dialog";

export interface SwitchActions {
  now: () => void;
  /** Absent where nobody could wait for it (a phone, for the computer). */
  whenIdle?: () => void;
}

/** `ask()` switches at once when nothing is cut off, else asks. Render the node once. */
export function useSwitchService({ now, whenIdle }: SwitchActions): [() => void, ReactNode] {
  const client = useClient();
  const [open, setOpen] = useState(false);
  const [cost, setCost] = useState<SwitchCost | null>(null);
  const ask = useCallback(() => {
    const c = switchCost(Object.values(client.state?.sessions ?? {}));
    if (costsNothing(c)) return now();
    setCost(c);
    setOpen(true);
  }, [client, now]);
  const waits = whenIdle && !!cost && (runs(cost) || cost.terminals.length > 0);
  return [
    ask,
    <Dialog
      key="switch"
      open={open}
      onOpenChange={setOpen}
      size="sm"
      title="Finish the update now?"
      description="Your agents pause for a few seconds and then carry on in their conversations."
      actions={inOrder<DialogAction>(
        { label: "Switch now", variant: waits ? "destructive" : "preferred", onClick: now },
        waits ? { label: runs(cost) ? "When done" : "When closed", variant: "preferred", onClick: whenIdle } : { label: "Not now" },
      )}
    >
      <ul className="na-switch__cost">
        {(cost ? costLines(cost) : []).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </Dialog>,
  ];
}
