// Settings → Appearance: light or dark, the accent, how clear the glass is and how much of the
// accent tints the window, when the AI light shows, and (desktop app) the interface size. All of
// it is saved on this device: the look in `packages/ui/ui/lib/design.ts`, light/dark in
// `lib/theme.ts`, the size in `lib/zoom.ts`.
import { EDGE_LIGHTS, FLUID_ACCENTS, RUN_BAR_LIGHTS, fluidAccentColor, haptic, setAiLight, setFluidPrefs, useFluidPrefs, useLight, type EdgeLight, type RunBarLight } from "@neuralagent/ui";
import { Button, CircleLefthalfFilledIcon, ColorPicker, MoonIcon, SegmentedControl, SettingRow, SettingsGroup, Slider, SunIcon, prefersReducedMotion } from "fluid-goo";
import { usePlatform } from "../../lib/store";
import { useTheme, type Appearance } from "../../lib/theme";
import { useZoom, ZOOM_STEPS } from "../../lib/zoom";
import { LightPreview } from "./LightPreview";
import { ScreenCorners, hasScreenCorners } from "./ScreenCorners";
import { WallpaperPicker } from "./WallpaperPicker";
import { SelectRow, Stack, SwitchRow, Value } from "./kit";

const MODES: { value: Appearance; label: string; icon: React.ReactNode }[] = [
  { value: "system", label: "System", icon: <CircleLefthalfFilledIcon /> },
  { value: "light", label: "Light", icon: <SunIcon /> },
  { value: "dark", label: "Dark", icon: <MoonIcon /> },
];

const SWATCHES = FLUID_ACCENTS.map((id) => ({ value: fluidAccentColor(id), label: id.charAt(0).toUpperCase() + id.slice(1) }));

const CLARITY = [
  { value: "0.15", label: "Frosted" },
  { value: "0.5", label: "Regular" },
  { value: "0.85", label: "Clear" },
];
/** The clarity step nearest to a saved value (older versions saved any percentage). */
const clarityOf = (t: number) => CLARITY.reduce((best, o) => (Math.abs(Number(o.value) - t) < Math.abs(Number(best.value) - t) ? o : best)).value;

// The AI light, place by place (design.ts). It never depends on which pane has the keyboard.
const RUN_BAR: Record<RunBarLight, { label: string; description: string }> = {
  lit: { label: "Always", description: "While Claude works, and red when it failed" },
  alerts: { label: "Only alerts", description: "Orange when it needs you, red when it failed" },
  plain: { label: "Off", description: "The bar still says what Claude is doing" },
};
const EDGE: Record<EdgeLight, { label: string; description: string }> = {
  always: { label: "Always", description: "While the agent works; orange when it needs you, red when it failed" },
  alerts: { label: "Only alerts", description: "Orange when it needs you, red when it failed" },
  off: { label: "Off", description: "No light on the edge" },
};
const RUN_BAR_OPTIONS = RUN_BAR_LIGHTS.map((value) => ({ value, ...RUN_BAR[value] }));
const EDGE_OPTIONS = EDGE_LIGHTS.map((value) => ({ value, ...EDGE[value] }));

export const modeLabel = (a: Appearance | undefined) => MODES.find((m) => m.value === (a ?? "system"))?.label ?? "System";

export function AppearancePanel() {
  const appearance = useTheme((t) => t.appearance) ?? "system";
  const setAppearance = useTheme((t) => t.setAppearance);
  const { accent, translucency, tint } = useFluidPrefs();
  const light = useLight();
  const zoomable = !!usePlatform().zoom;
  return (
    <Stack>
      <SettingsGroup title="Theme">
        <SettingRow
          data-setting="mode"
          label="Appearance"
          keywords={["light", "dark", "system", "mode", "theme"]}
          control={
            <SegmentedControl
              aria-label="Appearance"
              size="sm"
              options={MODES}
              value={appearance}
              onValueChange={(v) => {
                haptic("select");
                setAppearance(v);
              }}
            />
          }
        />
        <SettingRow
          data-setting="accent"
          label="Accent"
          keywords={["colour", "color"]}
          control={
            // Fluid Goo's default accent is blue, so "blue" stands for the default.
            <ColorPicker
              aria-label="Accent"
              size="sm"
              allowCustom={false}
              swatches={SWATCHES}
              value={fluidAccentColor(accent ?? "blue")}
              onValueChange={(v) => {
                haptic("select");
                const id = FLUID_ACCENTS.find((a) => fluidAccentColor(a) === v) ?? null;
                setFluidPrefs({ accent: id === "blue" ? null : id });
              }}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Glass">
        <SettingRow
          data-setting="clarity"
          label="Clarity"
          description="How much shows through bars, menus and sheets"
          keywords={["translucency", "frosted", "clear", "blur"]}
          control={<SegmentedControl aria-label="Clarity" size="sm" options={CLARITY} value={clarityOf(translucency)} onValueChange={(v) => setFluidPrefs({ translucency: Number(v) })} />}
        />
        <SettingRow
          data-setting="tint"
          label="Tint"
          description="How much of the accent colours the window"
          control={<Slider className="na-set-slider" aria-label="Tint" min={0} max={100} step={5} value={Math.round(tint * 100)} onValueChange={(v) => setFluidPrefs({ tint: v / 100 })} />}
        />
      </SettingsGroup>

      <SettingsGroup title="Background" footer="A picture behind the window for the glass to bend. None keeps the built-in light. Light and dark each have their own image.">
        <WallpaperPicker />
      </SettingsGroup>

      <SettingsGroup title="AI light" footer="The Apple Intelligence light: it shows what an agent is doing and stays on wherever you click. With many agents open, an edge that only lights for alerts points at the one that needs you.">
        <SelectRow stack
          anchor="light"
          label="Run bar"
          description="The capsule over a chat, the island on the phone"
          keywords={["glow", "light", "island", "status", "rgb", "apple intelligence"]}
          value={light.runBar}
          options={RUN_BAR_OPTIONS}
          onChange={(runBar) => setAiLight({ ...light, runBar })}
        />
        <SwitchRow
          anchor="light-composer"
          label="Message field"
          description="Glows while Claude works"
          keywords={["glow", "light", "prompt", "composer", "rgb", "apple intelligence"]}
          checked={light.composer}
          onChange={(composer) => setAiLight({ ...light, composer })}
        />
        <SelectRow stack
          anchor="light-edge"
          label="Pane edge"
          description="The edge of an agent's pane, the screen's edge on the phone"
          keywords={["glow", "light", "edge", "border", "window", "needs you", "alerts", "rgb", "apple intelligence"]}
          value={light.window}
          options={EDGE_OPTIONS}
          onChange={(window) => setAiLight({ ...light, window })}
        />
        <LightPreview light={light} />
      </SettingsGroup>

      {hasScreenCorners() && <ScreenCorners />}

      <SettingsGroup title="Motion">
        <SettingRow
          label="Reduce motion"
          description="Follows the setting of your system"
          keywords={["animation", "accessibility"]}
          control={<Value>{prefersReducedMotion() ? "On" : "Off"}</Value>}
        />
      </SettingsGroup>

      {zoomable && <InterfaceSize />}
    </Stack>
  );
}

/** Desktop: how big everything is drawn (the window's zoom), with the shortcuts that change it. */
function InterfaceSize() {
  const { scale, setScale } = useZoom();
  const mod = navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl ";
  const min = Math.round(ZOOM_STEPS[0]! * 100);
  const max = Math.round(ZOOM_STEPS.at(-1)! * 100);
  return (
    <SettingsGroup
      title="Interface size"
      footer={`Text and controls in this window, on this computer only. Also ${mod}+ and ${mod}−, ${mod}0 for 100%, ${mod.trim()} with the scroll wheel, or a pinch.`}
    >
      <SettingRow
        data-setting="zoom"
        label="Size"
        keywords={["zoom", "scale", "text size"]}
        control={
          <span className="na-set-controls">
            <Slider className="na-set-slider" aria-label="Interface size" min={min} max={max} step={10} ticks value={Math.round(scale * 100)} onValueChange={(v) => setScale(v / 100)} />
            <Value>{Math.round(scale * 100)}%</Value>
            <Button size="sm" variant="soft" disabled={scale === 1} onClick={() => setScale(1)}>
              Reset
            </Button>
          </span>
        }
      />
    </SettingsGroup>
  );
}
