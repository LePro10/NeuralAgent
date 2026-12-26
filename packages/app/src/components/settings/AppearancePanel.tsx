// Settings → Appearance: light or dark, the accent, how clear the glass is and how much of the
// accent tints the window, when the AI light shows, and (desktop app) the interface size. All of
// it is saved on this device: the look in `packages/ui/ui/lib/design.ts`, light/dark in
// `lib/theme.ts`, the size in `lib/zoom.ts`.
import { EDGE_LIGHTS, FLUID_ACCENTS, RUN_BAR_LIGHTS, fluidAccentColor, haptic, setAiLight, setFluidPrefs, useFluidPrefs, useLayoutMode, useLight, type EdgeLight, type RunBarLight } from "@neuralagent/ui";
import { ArrowClockwiseIcon, Button, CircleLefthalfFilledIcon, ColorPicker, Glass, MoonIcon, PencilIcon, SegmentedControl, SettingRow, SettingsGroup, Slider, StopFillIcon, SunIcon } from "fluid-goo";
import { WALLPAPERS, useWallpaper } from "@neuralagent/ui";
import { useEffect, useRef, useState } from "react";
import { usePlatform } from "../../lib/store";
import { useTheme, type Appearance } from "../../lib/theme";
import { useZoom, ZOOM_STEPS } from "../../lib/zoom";
import { LightPreview } from "./LightPreview";
import { ScreenCorners, hasScreenCorners } from "./ScreenCorners";
import { WallpaperPicker } from "./WallpaperPicker";
import { SelectRow, Stack, SwitchRow, Value } from "./kit";
import { useSettingsNav } from "./nav";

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

/** Appearance's background page (pushed): the picker alone. */
export const backgroundDetail = () => ({
  title: "Background",
  node: (
    <SettingsGroup footer="A picture behind the window. Light and dark each have their own.">
      <WallpaperPicker />
    </SettingsGroup>
  ),
});

/** A menu of the app's glass over the lines of a transcript: what clarity and accent do, live. */
function GlassSample() {
  return (
    <div className="na-set-glass" aria-hidden>
      <div className="na-set-glass__text">
        <p className="na-set-glass__me">Why does the login test fail? It worked before the last change.</p>
        <p>The token expires before the second request, so the refresh now comes first. I ran all of the tests again.</p>
        <p className="na-set-glass__code">✓ auth.test.ts, session.test.ts, cart.test.ts, checkout.test.ts: 14 passed</p>
        <p>Everything is green.</p>
      </div>
      <Glass radius="lg" className="na-set-glass__menu na-float">
        <span>
          <PencilIcon size={14} /> Rename
        </span>
        <span>
          <ArrowClockwiseIcon size={14} /> Restart
        </span>
        <span>
          <StopFillIcon size={14} /> Stop
        </span>
      </Glass>
    </div>
  );
}

export function AppearancePanel() {
  const phone = useLayoutMode() === "phone";
  const nav = useSettingsNav();
  const wallpaper = useWallpaper();
  const appearance = useTheme((t) => t.appearance) ?? "system";
  const setAppearance = useTheme((t) => t.setAppearance);
  const { accent, translucency, tint } = useFluidPrefs();
  const light = useLight();
  const zoomable = !!usePlatform().zoom;
  return (
    <Stack>
      <SettingsGroup>
        <GlassSample />
        <SettingRow
          data-setting="clarity"
          className="na-set-row--stack"
          label="Glass"
          description="How much shows through menus and dialogs"
          keywords={["clarity", "translucency", "frosted", "clear", "blur"]}
          control={<SegmentedControl aria-label="Glass clarity" size="sm" options={CLARITY} value={clarityOf(translucency)} onValueChange={(v) => setFluidPrefs({ translucency: Number(v) })} />}
        />
        <SettingRow
          data-setting="mode"
          className="na-set-row--stack"
          label="Theme"
          keywords={["light", "dark", "system", "mode", "appearance"]}
          control={
            <SegmentedControl
              aria-label="Theme"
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
          className="na-set-row--stack"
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
        <SettingRow
          data-setting="tint"
          label="Tint"
          description="Accent colour in the window"
          control={<Slider className="na-set-slider" aria-label="Tint" min={0} max={100} step={5} value={Math.round(tint * 100)} onValueChange={(v) => setFluidPrefs({ tint: v / 100 })} />}
        />
        {!phone && (
          <SettingRow
            data-setting="wallpaper"
            label="Background"
            keywords={["wallpaper", "picture", "image"]}
            detail={WALLPAPERS.find((w) => w.id === wallpaper)?.name ?? "None"}
            onClick={() => {
              const to = backgroundDetail();
              nav.push("background", to.title, to.node);
            }}
          />
        )}
      </SettingsGroup>

      <SettingsGroup data-setting="light" title="AI light" footer="Shows what an agent is doing.">
        <LightPreview light={light} />
        {phone && (
          <SelectRow stack
            label="Status island"
            description="Over an agent's terminal"
            keywords={["glow", "light", "island", "status", "rgb", "apple intelligence"]}
            value={light.runBar}
            options={RUN_BAR_OPTIONS}
            onChange={(runBar) => setAiLight({ ...light, runBar })}
          />
        )}
        <SelectRow stack
          anchor="light-edge"
          label="Pane edge"
          description={phone ? "The edge of the screen" : undefined}
          keywords={["glow", "light", "edge", "border", "window", "needs you", "alerts", "rgb", "apple intelligence"]}
          value={light.window}
          options={EDGE_OPTIONS}
          onChange={(window) => setAiLight({ ...light, window })}
        />
        <SwitchRow
          anchor="light-composer"
          label="Message field"
          description="Glows while Claude works"
          keywords={["glow", "light", "prompt", "composer", "rgb", "apple intelligence"]}
          checked={light.composer}
          onChange={(composer) => setAiLight({ ...light, composer })}
        />
      </SettingsGroup>

      {hasScreenCorners() && <ScreenCorners />}

      {zoomable && <InterfaceSize />}
    </Stack>
  );
}

/** Desktop: how big everything is drawn (the window's zoom), with the shortcuts that change it. */
function InterfaceSize() {
  const { scale, setScale } = useZoom();
  // Only its number follows the hand: the window takes the size when it lets go, or the slider would move under it.
  const [held, setHeld] = useState<number | null>(null);
  const shown = held ?? Math.round(scale * 100);
  // At its new size the page would stand elsewhere: the slider stays in sight.
  const row = useRef<HTMLDivElement>(null);
  const was = useRef(scale);
  useEffect(() => {
    if (was.current === scale) return;
    was.current = scale;
    const show = () => row.current?.scrollIntoView({ block: "nearest" });
    window.addEventListener("resize", show, { once: true });
    return () => window.removeEventListener("resize", show);
  }, [scale]);
  const mod = navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl ";
  const min = Math.round(ZOOM_STEPS[0]! * 100);
  const max = Math.round(ZOOM_STEPS.at(-1)! * 100);
  return (
    <SettingsGroup
      title="Interface size"
      footer={`Also ${mod}+ and ${mod}−, and ${mod}0 for 100%.`}
    >
      <SettingRow
        ref={row}
        data-setting="zoom"
        label="Size"
        keywords={["zoom", "scale", "text size"]}
        control={
          <span className="na-set-controls">
            <Slider className="na-set-slider" aria-label="Interface size" min={min} max={max} step={10} ticks value={shown}
              onValueChange={setHeld}
              onValueCommit={(v) => {
                setHeld(null);
                setScale(v / 100);
              }}
            />
            <Value>{shown}%</Value>
            <Button size="sm" variant="soft" disabled={scale === 1} onClick={() => setScale(1)}>
              Reset
            </Button>
          </span>
        }
      />
    </SettingsGroup>
  );
}
