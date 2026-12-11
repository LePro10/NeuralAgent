// Which agents this phone or browser alerts about (R24, Settings → Notifications): by default
// only the ones it drove itself (sent the prompt or answer, or started them), so the phone stays
// quiet while you work at the computer. The relay keeps the choice and applies the same rule to
// pushes, so a closed app gets it right (`wants` in crates/na-relay/src/push.rs); this decides the
// in-app chime and note while the app is open. The desktop app does not use it.
export type NotifyScope = "mine" | "all" | "none";

export const NOTIFY_SCOPES: { value: NotifyScope; label: string; description: string }[] = [
  { value: "mine", label: "Agents I prompted here", description: "Agents you started, prompted or answered on this device" },
  { value: "all", label: "All agents", description: "Also agents you work with at the computer" },
  { value: "none", label: "No agents", description: "Look at Agents to see what changed" },
];

const KEY = "na:notify-scope";
const isScope = (v: unknown): v is NotifyScope => v === "mine" || v === "all" || v === "none";

/**
 * Whether this device alerts about an agent's event. `by`: the device that drove the agent's turn
 * (absent: the computer). `me`: this device's relay id. `knowsBy`: the computer sends `by`
 * (feature "attention_by"); an older one does not, and then everything alerts as before.
 */
export function alertsFor(scope: NotifyScope, by: string | undefined, me: string | null, knowsBy: boolean): boolean {
  if (scope === "none") return false;
  if (scope === "all" || !knowsBy) return true;
  return me !== null && by === me;
}

/** The last choice this device saw (the relay has the real one); "mine" until then. */
export function storedScope(): NotifyScope {
  try {
    const v = localStorage.getItem(KEY);
    return isScope(v) ? v : "mine";
  } catch {
    return "mine";
  }
}

export function rememberScope(s: NotifyScope) {
  try {
    localStorage.setItem(KEY, s);
  } catch {}
}
