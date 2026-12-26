// Settings → Appearance: the two choices that are pure taste, in pictures. "Light around agents" (when a pane's
// edge, on a phone the screen's, is lit) and "Allow button" (its side beside Deny, and that of every yes beside a
// Cancel). Both are kept on this device (`packages/ui/ui/lib/design.ts`) and count at once.
import { EDGE_LIGHTS, aiLightSettings, inOrder, setAiLight, setFluidPrefs, useFluidPrefs, useLight, type AiLight, type EdgeLight, type RunBarLight, type YesSide } from "@neuralagent/ui";
import { AgentStatusSymbol, Button, IntelligenceLight, planLight, useLightPhase } from "fluid-goo";
import { PictureChoice } from "./PictureChoice";

const LIGHT: Record<EdgeLight, string> = { alerts: "When one needs you", always: "Also while they work", off: "Off" };
const LIGHT_ORDER = ["alerts", "always", "off"] as const satisfies readonly (typeof EDGE_LIGHTS)[number][];
/** The phone's status island goes with it: one choice, not two that only count together. */
const ISLAND: Record<EdgeLight, RunBarLight> = { always: "lit", alerts: "alerts", off: "plain" };

export function LightChoice() {
  const light = useLight();
  return (
    <PictureChoice
      anchor="light"
      label="Light around agents"
      description="Orange when one needs you. An agent that failed is marked red in any case."
      value={light.window}
      options={LIGHT_ORDER.map((value) => ({ value, label: LIGHT[value], picture: <Agents light={{ ...light, window: value }} /> }))}
      onChange={(window) => setAiLight({ ...light, window, runBar: ISLAND[window] })}
    />
  );
}

/** Two agents side by side: one works, one needs you. */
function Agents({ light }: { light: AiLight }) {
  return (
    <span className="na-set-agents">
      <Agent light={light} state="working" />
      <Agent light={light} state="waiting" />
    </span>
  );
}

const SYMBOL = { working: "working", waiting: "needs" } as const;
function Agent({ light, state }: { light: AiLight; state: keyof typeof SYMBOL }) {
  // The panes' own decision (`planLight`), so the picture cannot say something else than they do.
  const phase = useLightPhase(state);
  const plan = planLight(aiLightSettings(light), phase);
  return (
    <span className="na-set-agent" data-lit={plan.window || undefined} data-state={state}>
      {/* As in a pane's head: what no light says, the symbol says. */}
      <span className="na-set-agent__head">
        <span className="na-set-agent__line" />
        {!plan.window && <AgentStatusSymbol status={SYMBOL[state]} size="small" />}
      </span>
      <span className="na-set-agent__line" />
      <span className="na-set-agent__line" />
      <IntelligenceLight active={plan.window} variant="edge" tone={phase.tone} palette={plan.settings.palette} entrance="glow" />
    </span>
  );
}

const SIDES: { value: YesSide; label: string }[] = [
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
];

export function AllowChoice() {
  const { yes } = useFluidPrefs();
  return (
    <PictureChoice
      anchor="allow-button"
      label="Allow button"
      description="Also Save, Delete and the like beside Cancel"
      value={yes}
      options={SIDES.map((o) => ({ ...o, picture: <Request side={o.value} /> }))}
      onChange={(side) => setFluidPrefs({ yes: side })}
    />
  );
}

/** A request as it stands in a chat, with the real buttons. */
function Request({ side }: { side: YesSide }) {
  const pair = inOrder(
    <Button key="yes" size="sm" variant="primary" tabIndex={-1}>
      Allow
    </Button>,
    <Button key="out" size="sm" variant="soft" tabIndex={-1}>
      Deny
    </Button>,
  );
  return (
    <span className="na-set-request">
      <span className="na-set-request__what">Run the tests?</span>
      <span className="na-set-request__row">{side === "left" ? pair.reverse() : pair}</span>
    </span>
  );
}
