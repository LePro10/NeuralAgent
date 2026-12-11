// Settings → Appearance → AI light: a sample pane with its message field that wear the light
// exactly as the chosen option would, for an agent that works, needs you or failed. The decision
// is the library's own (`planLight`), so the preview cannot say something else than the panes do.
import { aiLightSettings, type AiLight } from "@neuralagent/ui";
import { IntelligenceLight, SegmentedControl, SessionStatus, planLight, useLightPhase } from "fluid-goo";
import { useState } from "react";

type Sample = "working" | "waiting" | "error";

const SAMPLES: { value: Sample; label: string }[] = [
  { value: "working", label: "Working" },
  { value: "waiting", label: "Needs you" },
  { value: "error", label: "Failed" },
];

export function LightPreview({ light }: { light: AiLight }) {
  const [sample, setSample] = useState<Sample>("working");
  const phase = useLightPhase(sample);
  const plan = planLight(aiLightSettings(light), phase);
  return (
    <div className="na-set-light">
      <div className="na-set-light__pane" aria-hidden>
        <IntelligenceLight active={plan.window} variant="rim" tone={phase.tone} entrance="glow" />
        <SessionStatus status={sample} size="sm" />
        <span className="na-set-light__line" />
        <span className="na-set-light__line na-set-light__line--short" />
        <span className="na-set-light__field">
          <IntelligenceLight active={plan.composer} tone={phase.tone} palette={plan.settings.palette} entrance="glow" />
        </span>
      </div>
      <SegmentedControl aria-label="Preview an agent that is" size="sm" options={SAMPLES} value={sample} onValueChange={setSample} />
    </div>
  );
}
