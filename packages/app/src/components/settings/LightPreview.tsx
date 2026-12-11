// Settings → Appearance → AI light: a sample pane with its run bar and message field that wear the
// light exactly as the chosen places would, for an agent that works, needs you or failed. The
// decision is the library's own (`planLight`, the real `RunStatusBar`), so the preview cannot say
// something else than the panes do.
import { aiLightSettings, type AiLight } from "@neuralagent/ui";
import { IntelligenceLight, RunStatusBar, SegmentedControl, planLight, useLightPhase, type RunState } from "fluid-goo";
import { useState } from "react";

type Sample = "working" | "waiting" | "error";

const SAMPLES: { value: Sample; label: string }[] = [
  { value: "working", label: "Working" },
  { value: "waiting", label: "Needs you" },
  { value: "error", label: "Failed" },
];
const RUN: Record<Sample, RunState> = { working: "running", waiting: "paused", error: "error" };
const STEP: Record<Sample, string> = { working: "Reading App.tsx", waiting: "Question", error: "Usage limit reached" };

export function LightPreview({ light }: { light: AiLight }) {
  const [sample, setSample] = useState<Sample>("working");
  const [startedAt] = useState(() => Date.now() - 12_000);
  const phase = useLightPhase(sample);
  const plan = planLight(aiLightSettings(light), phase);
  return (
    <div className="na-set-light">
      <div className="na-set-light__pane" aria-hidden>
        <IntelligenceLight active={plan.window} variant="edge" tone={phase.tone} palette={plan.settings.palette} entrance="glow" />
        <RunStatusBar
          className="na-set-light__bar"
          state={RUN[sample]}
          step={STEP[sample]}
          startedAt={startedAt}
          light={light.runBar}
          labels={{ states: { paused: "Needs you" } }}
        />
        <span className="na-set-light__line" />
        <span className="na-set-light__line na-set-light__line--short" />
        <span className="na-set-light__field">
          <IntelligenceLight active={plan.composer && sample !== "waiting"} tone={phase.tone} palette={plan.settings.palette} entrance="glow" />
        </span>
      </div>
      <SegmentedControl aria-label="Preview an agent that is" size="sm" options={SAMPLES} value={sample} onValueChange={setSample} />
    </div>
  );
}
