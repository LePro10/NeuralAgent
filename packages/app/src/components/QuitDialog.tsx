// "Quit and stop 3 agents?": Cmd+Q lies next to Cmd+W, and on the Mac it ends every agent (D93).
// Only while agents work or wait, and only for Cmd+Q and the app menu's Quit: a logout or a shutdown
// never gets here (apps/desktop/src-tauri/src/quit.rs). Render once (App.tsx).
import { useEffect, useState } from "react";
import { quitAtOnce, quitQuestion, stoppedByQuit, useQuitAsks, type QuitQuestion } from "../lib/quit";
import { useClient, usePlatform } from "../lib/store";
import { Dialog } from "./Dialog";

/** Stands below the others, not beside a yes (see the order in `actions`). */
const CANCEL = { label: "Cancel" };

export function QuitDialog() {
  const client = useClient();
  const { quit } = usePlatform();
  const [open, setOpen] = useState(false);
  // As it was when it was asked: the names do not move under the pointer, and stay while it closes.
  const [q, setQ] = useState<QuitQuestion | null>(null);
  useEffect(
    () =>
      quit?.onAsk(() => {
        const agents = stoppedByQuit(client.state);
        const at = quitAtOnce(client.state, agents.length, useQuitAsks.getState().on);
        if (at) return quit.answer(at);
        quit.answer("asked");
        setQ(quitQuestion(agents));
        setOpen(true);
      }),
    [client, quit],
  );
  if (!quit) return null;
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      size="sm"
      role="alertdialog"
      // It comes from the keyboard or the menu bar, not out of a button.
      originRef={null}
      title={q?.title}
      description="They are not done yet. If you keep them running, NeuralAgent closes and they go on in the background."
      // Three answers stand one above the other, so there is no left and right (`inOrder`): what Return does on
      // top, the way out last. Return keeps the agents: whoever came here by habit loses nothing by it.
      actions={[
        { label: "Keep them running", variant: "preferred", onClick: () => quit.answer("keep") },
        { label: "Quit", variant: "destructive", onClick: () => quit.answer("stop") },
        CANCEL,
      ]}
    >
      <ul className="na-quit__agents">
        {q?.agents.map((a) => (
          <li key={a.id}>
            <span>{a.name}</span>
            {a.waits && <span>Needs you</span>}
          </li>
        ))}
        {!!q?.more && <li>and {q.more} more</li>}
      </ul>
    </Dialog>
  );
}
