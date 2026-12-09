// The "needs you" capsule in the window's toolbar (D96, "calm until it is about you"). It is
// only there while an agent you cannot see waits for you or failed; it says how many, and a
// click opens the most urgent one (again: the next one). Nothing shows for the agent in front
// of you. Counting and order: attention.ts.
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
      <AgentStatusWord status={needs > 0 ? "needs" : "failed"}>
        <span className="na-needs__words">{label}</span>
        <span className="na-needs__count" aria-hidden>
          {needs + failed}
        </span>
      </AgentStatusWord>
    </ToolbarButton>
  );
}
