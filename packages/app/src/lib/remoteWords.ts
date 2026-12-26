// What Settings → Remote access says about the way to this computer, from the state the service reports.
// While the relay cannot be reached the service tries again and again, so its state goes back and forth between
// "offline" and "connecting": `error` stays until it is through, and so do the words.
import type { RemoteState } from "@neuralagent/protocol";

type Seen = Pick<RemoteState, "status" | "paused" | "error">;

/** The relay is out of reach (also while the next try runs). */
export const relayLost = (r: Seen) => !r.paused && (r.status === "offline" || (r.status === "connecting" && !!r.error));

/** The line under the "Remote access" switch: true in every state. */
export function reachText(r: Seen): string {
  if (r.paused || r.status === "off") return "Phones and browsers cannot reach this computer";
  if (relayLost(r)) return "Cannot reach the relay. Trying again by itself.";
  if (r.status === "connecting") return "Connecting…";
  return "Phones and browsers can reach this computer";
}
