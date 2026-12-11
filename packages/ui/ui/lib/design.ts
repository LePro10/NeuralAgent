/**
 * The look of the app (D96). NeuralAgent is drawn with Fluid Goo (the `fluid-goo` package); the
 * older "neural" design is gone as a choice. What a person can still tune is saved per device:
 * the accent, how clear the glass is, how much of the accent tints the window, and when the AI
 * light shows.
 *
 * `FluidApp` (see `fluid/DesignRoot.tsx`) applies these to <html>; nothing here touches the DOM.
 *
 * `DESIGN`, `FLUID` and `byDesign` remain only until the neural halves of the components are
 * deleted (docs/notes/redesign.md, last stage). New code must not use them.
 */
import type { IntelligenceSettings } from 'fluid-goo';
import { useSyncExternalStore } from 'react';

export type Design = 'neural' | 'fluid';

/** Accent choices: Fluid Goo's system colours. `null` is the package default (blue). */
export const FLUID_ACCENTS = ['blue', 'cyan', 'teal', 'mint', 'green', 'yellow', 'orange', 'red', 'pink', 'brown', 'gray'] as const;
export type FluidAccent = (typeof FLUID_ACCENTS)[number];
/** The CSS colour behind an accent choice (for swatches and for `--fg-accent`). */
export const fluidAccentColor = (accent: FluidAccent) => `var(--fg-system-${accent})`;

/**
 * When the AI light shows (Fluid Goo's light around the composer, a pane's or the window's edge
 * and the run bar). `alerts` is the library's default (`DEFAULT_INTELLIGENCE`, as in its Claude
 * Code example): the prompt bar and the run bar wear the light while Claude works, and a pane's
 * edge lights only when its agent needs you (orange) or failed (red), so a wall of panes stays
 * calm. `always`: every working agent's pane edge glows too. `off`: never.
 */
export const AI_LIGHTS = ['alerts', 'always', 'off'] as const;
export type AiLight = (typeof AI_LIGHTS)[number];

export interface FluidPrefs {
  accent: FluidAccent | null;
  /** 0 (frosted) … 1 (clear). */
  translucency: number;
  /** 0 … 1: strength of the window light and of the accent in every neutral. */
  tint: number;
  light: AiLight;
}

export const FLUID_DEFAULTS: FluidPrefs = { accent: null, translucency: 0.5, tint: 0.4, light: 'alerts' };

/** The choice as Fluid Goo's settings: pass it as `light` to `AgentShell` / `MobileShell`, or read a part of it. */
export function aiLightSettings(light: AiLight): Required<IntelligenceSettings> {
  switch (light) {
    case 'always':
      return { composer: true, window: 'always', runBar: 'lit', pull: true, palette: 'spectrum' };
    case 'off':
      return { composer: false, window: 'off', runBar: 'plain', pull: false, palette: 'spectrum' };
    default:
      // = fluid-goo's DEFAULT_INTELLIGENCE (spelled out: this module is also loaded by plain Node tests)
      return { composer: true, window: 'alerts', runBar: 'lit', pull: true, palette: 'spectrum' };
  }
}

/** Kept from the time of two designs, so saved accents and translucency carry over. */
const KEY = 'neuralagent.design';

export type SavedFluidPrefs = Partial<Record<keyof FluidPrefs, unknown>>;
type Saved = SavedFluidPrefs;

function load(): Saved {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Saved) : {};
  } catch {
    return {};
  }
}

const unit = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback);

/** Saved values made safe: unknown accents and lights fall back, numbers are held to 0 … 1. */
export function prefsOf(saved: Saved): FluidPrefs {
  return {
    accent: FLUID_ACCENTS.includes(saved.accent as FluidAccent) ? (saved.accent as FluidAccent) : null,
    translucency: unit(saved.translucency, FLUID_DEFAULTS.translucency),
    tint: unit(saved.tint, FLUID_DEFAULTS.tint),
    light: AI_LIGHTS.includes(saved.light as AiLight) ? (saved.light as AiLight) : FLUID_DEFAULTS.light,
  };
}

const browser = typeof document !== 'undefined';

/** @deprecated Always "fluid". */
export const DESIGN: Design = 'fluid';
/** @deprecated Always true. */
export const FLUID = true as boolean;
/** @deprecated Always "fluid". */
export const useDesign = (): Design => DESIGN;
/** @deprecated Returns the second argument. Import the component you mean instead. */
export function byDesign<C>(_neural: C, fluid: NoInfer<C>): C {
  return fluid;
}

let prefs = prefsOf(browser ? load() : {});
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
const emit = () => listeners.forEach((fn) => fn());

export const fluidPrefs = () => prefs;
export const useFluidPrefs = (): FluidPrefs => useSyncExternalStore(subscribe, fluidPrefs, fluidPrefs);

/** The AI light as Fluid Goo's settings, live: every shell and composer reads the same choice. */
export const useAiLight = (): Required<IntelligenceSettings> => aiLightSettings(useFluidPrefs().light);

export function setFluidPrefs(patch: Partial<FluidPrefs>) {
  prefs = prefsOf({ ...prefs, ...patch });
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* private mode: the choice lasts for this page */
  }
  emit();
}

/** Light or dark as shown right now (`data-appearance` on <html>, set by the app's theme). */
const appearanceNow = (): 'light' | 'dark' => (browser && document.documentElement.dataset.appearance === 'light' ? 'light' : 'dark');
const watchAppearance = (fn: () => void) => {
  const mo = new MutationObserver(fn);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-appearance'] });
  return () => mo.disconnect();
};
export const useShownAppearance = (): 'light' | 'dark' => useSyncExternalStore(watchAppearance, appearanceNow, () => 'dark' as const);

if (browser) {
  document.documentElement.dataset.design = DESIGN;
  // Another window of the app (the voice HUD, a second tab) changed the look: follow it.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    prefs = prefsOf(load());
    emit();
  });
}
