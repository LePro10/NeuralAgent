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
 * Where the AI light shows (Fluid Goo's light around the composer, a pane's or the window's edge
 * and the run bar), each place on its own (owner, 2026-12-11: "make everything configurable").
 * The light depends only on the agent's state and these choices, never on which pane has the
 * keyboard: if it glows, it keeps glowing when you click elsewhere.
 * - `runBar` (the run bar over a chat, the phone's island): `lit` while it works and when it
 *   failed, `alerts` only for needs you / failed, `plain` no light (the bar still says the step).
 * - `composer`: the message field's rim while Claude works, poured from the send button.
 * - `window` (a pane's edge, the phone's screen edge): `always` while it works (Intelligence
 *   colours), orange when it needs you, red when it failed; `alerts` only orange / red; `off`.
 * Default: all of it on; on a phone the screen's edge and the island only for needs you / failed (D108).
 * There the edge is the whole screen, and one agent working is the normal case.
 */
export type RunBarLight = 'lit' | 'alerts' | 'plain';
export type EdgeLight = 'always' | 'alerts' | 'off';
export interface AiLight {
  runBar: RunBarLight;
  composer: boolean;
  window: EdgeLight;
}
export const RUN_BAR_LIGHTS = ['lit', 'alerts', 'plain'] as const satisfies readonly RunBarLight[];
export const EDGE_LIGHTS = ['always', 'alerts', 'off'] as const satisfies readonly EdgeLight[];
export const AI_LIGHT_DEFAULT: AiLight = { runBar: 'lit', composer: true, window: 'always' };
export const AI_LIGHT_PHONE: AiLight = { runBar: 'alerts', composer: true, window: 'alerts' };
const AI_LIGHT_KEYS = ['runBar', 'composer', 'window'] as const;
export const AI_LIGHT_OFF: AiLight = { runBar: 'plain', composer: false, window: 'off' };

/** What was chosen in Settings; `chosen` tells it from the default that older versions saved along. */
export type ChosenLight = AiLight & { chosen: true };

/**
 * The chosen light made safe, or null: nothing chosen, the device's default counts. Versions up to
 * 2026-12-11 saved one word: `alerts` (then the default, so it says nothing about a choice) and `always`
 * are no choice, `off` stays off. Later ones saved the default with every change of the accent: no choice either.
 */
export function aiLightOf(saved: unknown): ChosenLight | null {
  if (saved === 'off') return { ...AI_LIGHT_OFF, chosen: true };
  if (!saved || typeof saved !== 'object') return null;
  const v = saved as Partial<Record<keyof ChosenLight, unknown>>;
  if (!v.chosen && AI_LIGHT_KEYS.every((k) => v[k] === AI_LIGHT_DEFAULT[k])) return null;
  return {
    chosen: true,
    runBar: RUN_BAR_LIGHTS.includes(v.runBar as RunBarLight) ? (v.runBar as RunBarLight) : AI_LIGHT_DEFAULT.runBar,
    composer: typeof v.composer === 'boolean' ? v.composer : AI_LIGHT_DEFAULT.composer,
    window: EDGE_LIGHTS.includes(v.window as EdgeLight) ? (v.window as EdgeLight) : AI_LIGHT_DEFAULT.window,
  };
}

export interface FluidPrefs {
  accent: FluidAccent | null;
  /** 0 (frosted) … 1 (clear). */
  translucency: number;
  /** 0 … 1: strength of the window light and of the accent in every neutral. */
  tint: number;
  /** null: never chosen (`useLight` in aiLight.ts gives the device's default). */
  light: ChosenLight | null;
}

export const FLUID_DEFAULTS: FluidPrefs = { accent: null, translucency: 0.5, tint: 0.4, light: null };

/** The choice as Fluid Goo's settings: pass it as `light` to `AgentShell` / `MobileShell`, or read a part of it. */
export function aiLightSettings(light: AiLight): Required<IntelligenceSettings> {
  // `pull` (the content's push wave) and `palette` are the library's defaults (DEFAULT_INTELLIGENCE;
  // spelled out: this module is also loaded by plain Node tests).
  return { composer: light.composer, window: light.window, runBar: light.runBar, pull: true, palette: 'spectrum' };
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
    light: aiLightOf(saved.light),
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

/** The light as chosen in Settings, all three places. */
export const setAiLight = (light: AiLight) => setFluidPrefs({ light: { ...light, chosen: true } });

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
