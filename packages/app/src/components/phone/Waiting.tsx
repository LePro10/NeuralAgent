// Phones: before the computer's state is in (cold start, reconnect, "Continue anyway" on the launch
// screen) a page must not claim "No agents yet" / "Add a project": it says it is connecting.
import { Spinner } from "fluid-goo";
import { useDaemon } from "../../lib/store";

/** The daemon state is there (a page's empty state is real). */
export const useHasState = () => useDaemon((c) => !!c.state);

export function Waiting({ children = "Connecting to your computer" }: { children?: string }) {
  return (
    <div className="na-phone__wait" role="status">
      {/* The words next to it say what is happening. */}
      <Spinner size="sm" label="" />
      {children}
    </div>
  );
}
