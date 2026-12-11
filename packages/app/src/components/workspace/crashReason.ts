import { humanError, isNoiseLine } from "../../lib/agentReason.ts";
import { agentSays } from "../../lib/agentui.ts";

type Said = Parameters<typeof agentSays>[0];
type Notices = Parameters<typeof agentSays>[1];

/**
 * Why a crashed agent stopped, in a few words, when what it said says more than "it failed":
 * Neural's notice of the failure, else its own last words. Never the terminal's last line: mostly
 * shell plumbing (the wrapped tail of a hook call), and the pane shows it right above anyway.
 */
export function crashReason(session: Said, notices: Notices): string | null {
  const said = agentSays({ ...session, last_line: undefined, prompt: undefined }, notices);
  if (!said || isNoiseLine(said) || /neuralagentd/.test(said)) return null;
  const why = humanError(said);
  return why.text === humanError("").text ? null : why.text;
}
