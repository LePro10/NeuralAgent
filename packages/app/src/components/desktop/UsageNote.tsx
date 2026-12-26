// Said once: NeuralAgent sends anonymous usage statistics (docs/notes/insights.md). They are on unless turned off,
// so the person is told at the first start on the computer itself, with a yes, a no and the way to what is sent.
// A part of the sidebar, above its foot: it covers nothing, waits for nobody and stands still until it is
// answered. Answered (or turned off in Settings) it never comes back. Phones reach the same switch in Settings.
import { Button } from "fluid-goo";
import { useState } from "react";
import { requestSettingsSection } from "../../lib/settingsRoute";
import { useDaemon, usePlatform } from "../../lib/store";
import { useSettings } from "../settings/kit";

const KEY = "na-usage-notice";

function answered(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true; // no storage: do not ask at every start
  }
}

export function UsageNote() {
  const desktop = usePlatform().kind === "desktop";
  const on = useDaemon((c) => !!c.state && c.state.settings.usage_stats !== false);
  const { set } = useSettings();
  const [done, setDone] = useState(answered);
  if (!desktop || !on || done) return null;
  const answer = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      // It is answered for this run.
    }
    setDone(true);
  };
  return (
    <section className="na-usage-note" aria-label="Usage statistics">
      <p>NeuralAgent sends anonymous usage statistics once a day. Never prompts, file names or code.</p>
      <div className="na-usage-note__actions">
        <Button size="sm" variant="soft" onClick={answer}>
          OK
        </Button>
        <Button size="sm" variant="ghost" onClick={() => (answer(), void set({ usage_stats: false }))}>
          Turn off
        </Button>
        <Button size="sm" variant="ghost" onClick={() => requestSettingsSection("privacy")}>
          Details
        </Button>
      </div>
    </section>
  );
}
