// Settings → Appearance: which design the app is drawn in (D94, docs/notes/fluid-design.md), and
// the look of the Fluid Goo design (accent, background, translucency, glass). The design is saved
// on this device; switching reloads the window into the other one (agents keep running).
import { DESIGN, FLUID, FLUID_ACCENTS, FLUID_BACKGROUNDS, FluidBackdropPreview, List, Row, Slider, Switch, cn, fluidAccentColor, haptic, setDesign, setFluidPrefs, useFluidPrefs, type Design } from "@neuralagent/ui";
import { ColorPicker, SettingsGroup } from "fluid-goo";
import { Check } from "lucide-react";
import type { ReactNode } from "react";

const DESIGNS: { id: Design; name: string; detail: string }[] = [
  { id: "neural", name: "NeuralAgent", detail: "The design you know" },
  { id: "fluid", name: "Fluid Goo", detail: "Liquid glass that moves like liquid" },
];

const SWATCHES = FLUID_ACCENTS.map((id) => ({ value: fluidAccentColor(id), label: id.charAt(0).toUpperCase() + id.slice(1) }));

const title = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** A drawn stand-in for each design: the neural one is lit surfaces, the fluid one glass drops. */
function DesignMini({ id }: { id: Design }) {
  return (
    <div className="flex h-full flex-col justify-end gap-1.5 bg-bg p-2.5">
      <div className={cn("h-1.5 w-1/2 bg-fill-4", id === "fluid" ? "rounded-full" : "rounded-xs")} />
      <div className={cn("flex items-center gap-1.5 p-1.5", id === "fluid" ? "glass rounded-full" : "rounded-item bg-card shadow-edge")}>
        <div className="h-1.5 flex-1 rounded-full bg-fill-3" />
        <div className={cn("bg-accent", id === "fluid" ? "h-3 w-5 rounded-full" : "size-2.5 rounded-full")} />
      </div>
    </div>
  );
}

/** A titled block: our heading + `surface` card, or Fluid Goo's `SettingsGroup` in the fluid design. */
export function Group({ title, footer, bare, className, children }: { title: string; footer?: string; bare?: boolean; className?: string; children: ReactNode }) {
  if (FLUID)
    return (
      <SettingsGroup title={title} footer={footer}>
        <div className={className}>{children}</div>
      </SettingsGroup>
    );
  return (
    <section>
      <div className="mb-2 px-4 text-footnote text-dim uppercase">{title}</div>
      <div className={cn(!bare && "surface rounded-list", className)}>{children}</div>
      {footer && <p className="mt-2 px-4 text-footnote text-dim">{footer}</p>}
    </section>
  );
}

export function DesignChoice() {
  return (
    <Group title="Design" footer="Switching reloads this window. Agents keep running. Saved on this device only." className="grid grid-cols-2 gap-3 p-4">
      <div className="contents" role="radiogroup" aria-label="Design">
        {DESIGNS.map((d) => {
          const on = DESIGN === d.id;
          return (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                if (on) return;
                haptic("select");
                setDesign(d.id);
              }}
              className="pressable flex min-w-0 flex-col items-center gap-2"
            >
              <div className={cn("h-20 w-full overflow-hidden rounded-tile transition-shadow", on ? "ring-2 ring-accent" : "shadow-edge")}>
                <DesignMini id={d.id} />
              </div>
              <span className={cn("text-subhead", on ? "text-bright" : "text-dim")}>{d.name}</span>
              <span className="max-w-full truncate text-caption text-dim">{d.detail}</span>
            </button>
          );
        })}
      </div>
    </Group>
  );
}

/** Accent, background, translucency and glass of the Fluid Goo design. */
export function FluidLook() {
  const { accent, background, translucency, glass } = useFluidPrefs();
  return (
    <>
      {FLUID ? (
        <SettingsGroup title="Accent">
          <div className="px-4 py-3.5">
            {/* Fluid Goo's swatch row; its default accent is blue, so "blue" stands for the default. */}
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
      ) : (
      <section>
        <div className="mb-2 px-4 text-footnote text-dim uppercase">Accent</div>
        <div className="surface grid grid-cols-6 gap-y-4 rounded-list px-2 py-4" role="radiogroup" aria-label="Accent">
          {[null, ...FLUID_ACCENTS].map((id) => {
            const on = accent === id;
            const name = id === null ? "Default" : title(id);
            return (
              <button
                key={id ?? "default"}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={name}
                title={name}
                onClick={() => {
                  haptic("select");
                  setFluidPrefs({ accent: id });
                }}
                className="pressable flex min-w-0 flex-col items-center gap-1.5"
              >
                <span
                  className={cn("grid size-10 place-items-center rounded-full transition-shadow", on && "ring-2 ring-accent ring-offset-2 ring-offset-card")}
                  style={{ background: id === null ? "var(--fg-system-blue)" : fluidAccentColor(id) }}
                >
                  {on && <Check className="size-4 text-on-color" strokeWidth={3} />}
                </span>
                <span className={cn("max-w-full truncate text-caption", on ? "text-bright" : "text-dim")}>{name}</span>
              </button>
            );
          })}
        </div>
      </section>
      )}

      <Group title="Background" bare className="p-0">
        <div className={cn("grid grid-cols-3 gap-2.5 md:grid-cols-4", FLUID && "p-3.5")} role="radiogroup" aria-label="Background">
          {FLUID_BACKGROUNDS.map((id) => {
            const on = background === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  haptic("select");
                  setFluidPrefs({ background: id });
                }}
                className="pressable flex min-w-0 flex-col gap-1.5 text-left"
              >
                <FluidBackdropPreview background={id} className={cn("aspect-video w-full rounded-tile transition-shadow", on ? "ring-2 ring-accent" : "shadow-edge")} />
                <span className={cn("flex items-center justify-between px-1 text-caption", on ? "text-bright" : "text-dim")}>
                  {title(id)}
                  {on && <Check className="size-3.5 text-accent" strokeWidth={2.4} />}
                </span>
              </button>
            );
          })}
        </div>
      </Group>

      <section className={cn(FLUID && "flex flex-col gap-3")}>
        <Group title="Glass" className={cn("px-4 pt-3 pb-4", FLUID && "w-full")}>
          <div className="mb-2 flex items-center justify-between text-subhead">
            <span className="text-ink">Translucency</span>
            <span className="tabular text-dim">{Math.round(translucency * 100)}%</span>
          </div>
          <Slider label="Translucency" value={Math.round(translucency * 100)} onChange={(v) => setFluidPrefs({ translucency: v / 100 })} min={0} max={100} step={5} format={(v) => `${v}%`} />
          <div className="mt-1 flex justify-between text-caption text-dim">
            <span>Frosted</span>
            <span>Clear</span>
          </div>
        </Group>
        <List className={cn(!FLUID && "mt-3")} footer={FLUID ? "Saved on this device only." : undefined}>
          <Row
            title="Glass everywhere"
            detail="Cards, fields and switches become glass too (experimental)"
            chevron={false}
            trailing={<Switch label="Glass everywhere" checked={glass} onChange={(v) => setFluidPrefs({ glass: v })} />}
          />
        </List>
        {!FLUID && <p className="mt-2 px-4 text-footnote text-dim">Saved on this device only.</p>}
      </section>
    </>
  );
}
