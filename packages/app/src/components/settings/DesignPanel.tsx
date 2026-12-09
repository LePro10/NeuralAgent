// Settings → Appearance: the look of the app (accent, how clear the glass is, how strong the
// window's tint is). Saved on this device (packages/ui/ui/lib/design.ts, D96).
import { FLUID_ACCENTS, fluidAccentColor, haptic, setFluidPrefs, useFluidPrefs } from "@neuralagent/ui";
import { ColorPicker, SegmentedControl, SettingRow, SettingsGroup, Slider } from "fluid-goo";
import type { ReactNode } from "react";

const SWATCHES = FLUID_ACCENTS.map((id) => ({ value: fluidAccentColor(id), label: id.charAt(0).toUpperCase() + id.slice(1) }));

const CLARITY = [
  { value: "0.15", label: "Frosted" },
  { value: "0.5", label: "Regular" },
  { value: "0.85", label: "Clear" },
];
/** The clarity step nearest to a saved value (older versions saved any percentage). */
const clarityOf = (t: number) => CLARITY.reduce((best, o) => (Math.abs(Number(o.value) - t) < Math.abs(Number(best.value) - t) ? o : best)).value;

/** A titled settings block. */
export function Group({ title, footer, className, children }: { title: string; footer?: string; bare?: boolean; className?: string; children: ReactNode }) {
  return (
    <SettingsGroup title={title} footer={footer}>
      <div className={className}>{children}</div>
    </SettingsGroup>
  );
}

/** Accent, glass and tint. */
export function FluidLook() {
  const { accent, translucency, tint } = useFluidPrefs();
  return (
    <>
      <SettingsGroup title="Accent">
        <div className="px-4 py-3.5">
          {/* Fluid Goo's default accent is blue, so "blue" stands for the default. */}
          <ColorPicker
            aria-label="Accent"
            allowCustom={false}
            swatches={SWATCHES}
            value={fluidAccentColor(accent ?? "blue")}
            onValueChange={(v) => {
              haptic("select");
              const id = FLUID_ACCENTS.find((a) => fluidAccentColor(a) === v) ?? null;
              setFluidPrefs({ accent: id === "blue" ? null : id });
            }}
          />
        </div>
      </SettingsGroup>
      <SettingsGroup title="Glass" footer="Saved on this device only.">
        <SettingRow
          label="Clarity"
          description="How much of what lies behind shows through bars, menus and sheets"
          control={<SegmentedControl aria-label="Clarity" size="sm" options={CLARITY} value={clarityOf(translucency)} onValueChange={(v) => setFluidPrefs({ translucency: Number(v) })} />}
        />
        <SettingRow
          label="Tint"
          description="How much of the accent colours the window"
          control={<Slider aria-label="Tint" min={0} max={100} step={5} value={Math.round(tint * 100)} onValueChange={(v) => setFluidPrefs({ tint: v / 100 })} />}
        />
      </SettingsGroup>
    </>
  );
}
