// The "needs you" capsule in the window's toolbar (D96, "calm until it is about you"). It is
// only there while an agent you cannot see waits for you or failed; it says how many, and a
// click opens the most urgent one (again: the next one). Nothing shows for the agent in front
// of you. Counting and order: attention.ts. Each part wears its own colour: orange for who needs
// you, red for what failed (orange means "needs you" only).
//
// When the toolbar is tight (a narrow window with the sidebar open, desktop.css) the words give
// way to the number alone; the full sentence stays in the tooltip and for screen readers.
import { AgentStatusWord, ToolbarButton } from "fluid-goo";
import { attentionLabel } from "./attention";

export function NeedsYouCapsule({ needs, failed, onOpen }: { needs: number; failed: number; onOpen: () => void }) {
  if (needs + failed === 0) return null;
  const label = attentionLabel(needs, failed);
  const hint = needs + failed === 1 ? "Open this agent" : "Open the most urgent agent; again for the next";
  return (
    <ToolbarButton className="na-needs" data-tour="needs-you" onClick={onOpen} title={`${label}. ${hint}`} aria-label={`${label}. Open the most urgent agent`}>
      {needs > 0 && (
        <AgentStatusWord status="needs">
          <span className="na-needs__words">{attentionLabel(needs, 0)}</span>
          <span className="na-needs__count" aria-hidden>
            {needs}
          </span>
        </AgentStatusWord>
      )}
      {failed > 0 && (
        <AgentStatusWord status="failed" className={needs > 0 ? "na-needs__more" : undefined}>
          <span className="na-needs__words">{attentionLabel(0, failed)}</span>
          <span className="na-needs__count" aria-hidden>
            {failed}
          </span>
        </AgentStatusWord>
      )}
    </ToolbarButton>
  );
}
