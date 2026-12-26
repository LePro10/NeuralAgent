// Settings → Appearance → AI light: a sample pane with its prompt bar that wears the light exactly as
// the chosen places would, for an agent that works, needs you or failed. The decision is the
// library's own (`planLight`), so the preview cannot say something else than the panes do.
import { aiLightSettings, type AiLight } from "@neuralagent/ui";
import { IntelligenceLight, SegmentedControl, planLight, useLightPhase } from "fluid-goo";
import { useState } from "react";

type Sample = "working" | "waiting" | "error";

const SAMPLES: { value: Sample; label: string }[] = [
  { value: "working", label: "Working" },
  { value: "waiting", label: "Needs you" },
  { value: "error", label: "Failed" },
];
const SAYS: Record<Sample, string> = { working: "Reading App.tsx 0:12", waiting: "Claude wants to run a command", error: "Usage limit reached" };

export function LightPreview({ light }: { light: AiLight }) {
  const [sample, setSample] = useState<Sample>("working");
  const [again, setAgain] = useState(0);
  return (
    // "Failed" is one red pulse, as in the panes: pressed again, it comes again.
    <div className="na-set-light" onClick={(e) => (e.target as HTMLElement).closest('[aria-checked="true"], [aria-pressed="true"]') && setAgain((n) => n + 1)}>
      <Pane key={again} light={light} sample={sample} />
      <SegmentedControl aria-label="Preview an agent that is" size="sm" options={SAMPLES} value={sample} onValueChange={setSample} />
    </div>
  );
}

function Pane({ light, sample }: { light: AiLight; sample: Sample }) {
  const phase = useLightPhase(sample);
  const plan = planLight(aiLightSettings(light), phase);
  return (
      <div className="na-set-light__pane" aria-hidden>
        <IntelligenceLight active={plan.window} variant="edge" tone={phase.tone} palette={plan.settings.palette} entrance="glow" />
        <span className="na-set-light__line" />
        <span className="na-set-light__line na-set-light__line--short" />
        <span className="na-set-light__field">
          <IntelligenceLight active={plan.composer && sample !== "waiting"} tone={phase.tone} palette={plan.settings.palette} entrance="glow" />
          <span className="na-set-light__says">{SAYS[sample]}</span>
        </span>
      </div>
  );
}
