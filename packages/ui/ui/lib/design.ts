/**
 * Two designs, one app (D94). "neural" is the NeuralHub design this library was built as;
 * "fluid" renders the same components with Fluid Goo (the `fluid-goo` package).
 *
 * The design is fixed for the lifetime of a page: it is read once when this module loads, and
 * `setDesign` saves the choice and reloads. That keeps every component a plain pick between two
 * implementations (`byDesign`), with no wrapper, no context and no remount of the tree.
 *
 * Fluid Goo's own look has three knobs (accent, background, translucency) plus the experimental
 * "glass everywhere"; they are saved next to the design and applied live.
 */
import { useSyncExternalStore } from 'react';

export type Design = 'neural' | 'fluid';

/** Fluid Goo backdrops (`BackdropVariant` of the package) and a flat page. */
export const FLUID_BACKGROUNDS = ['aurora', 'subtle', 'ribbons', 'panels', 'chrome', 'bloom', 'sunrise', 'prism', 'horizon', 'arcs', 'graphite', 'plain'] as const;
export type FluidBackground = (typeof FLUID_BACKGROUNDS)[number];

/** Accent choices: Fluid Goo's system colours. `null` is the package default (blue). */
export const FLUID_ACCENTS = ['blue', 'cyan', 'teal', 'mint', 'green', 'yellow', 'orange', 'red', 'pink', 'brown', 'gray'] as const;
export type FluidAccent = (typeof FLUID_ACCENTS)[number];
/** The CSS colour behind an accent choice (for swatches and for `--fg-accent`). */
export const fluidAccentColor = (accent: FluidAccent) => `var(--fg-system-${accent})`;

export interface FluidPrefs {
  accent: FluidAccent | null;
  background: FluidBackground;
  /** 0 (frosted) … 1 (clear). */
  translucency: number;
  /** Experimental: solid surfaces (cards, fields, tracks) become glass too. */
  glass: boolean;
}

export const FLUID_DEFAULTS: FluidPrefs = { accent: null, background: 'aurora', translucency: 0.5, glass: false };

const KEY = 'neuralagent.design';
/** Dev and screenshots: `#…&design=fluid` picks a design for this tab only. */
const OVERRIDE = 'neuralagent.design.override';

interface Saved extends Partial<FluidPrefs> {
  design?: Design;
}

const isDesign = (v: unknown): v is Design => v === 'neural' || v === 'fluid';

function load(): Saved {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? (v as Saved) : {};
  } catch {
    return {};
  }
}

function save(next: Saved) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: the choice lasts for this page */
  }
}

function override(): Design | null {
  try {
    const hash = new URLSearchParams(location.hash.replace(/^#\/?/, '')).get('design') ?? new URLSearchParams(location.search).get('design');
    if (isDesign(hash)) sessionStorage.setItem(OVERRIDE, hash);
    const kept = sessionStorage.getItem(OVERRIDE);
    return isDesign(kept) ? kept : null;
  } catch {
    return null;
  }
}

function prefsOf(saved: Saved): FluidPrefs {
  return {
    accent: FLUID_ACCENTS.includes(saved.accent as FluidAccent) ? (saved.accent as FluidAccent) : null,
    background: FLUID_BACKGROUNDS.includes(saved.background as FluidBackground) ? (saved.background as FluidBackground) : FLUID_DEFAULTS.background,
    translucency: typeof saved.translucency === 'number' ? Math.min(1, Math.max(0, saved.translucency)) : FLUID_DEFAULTS.translucency,
    glass: saved.glass === true,
  };
}

const browser = typeof document !== 'undefined';
const initial = browser ? load() : {};

/** The design of this page. Constant until the page reloads. */
export const DESIGN: Design = browser ? (override() ?? (isDesign(initial.design) ? initial.design : 'neural')) : 'neural';
export const FLUID = DESIGN === 'fluid';

/** For symmetry with other hooks; the value never changes while the page lives. */
export const useDesign = (): Design => DESIGN;

/**
 * Picks the implementation of a component for this page's design. Both must take the same
 * props, so callers never know which one they got.
 */
export function byDesign<C>(neural: C, fluid: NoInfer<C>): C {
  return FLUID ? fluid : neural;
}

/** Saves the design and reloads the page into it. */
export function setDesign(design: Design) {
  if (design === DESIGN) return;
  save({ ...load(), design });
  try {
    sessionStorage.removeItem(OVERRIDE);
  } catch {
    /* nothing to clear */
  }
  location.reload();
}

/* ── Fluid Goo look: a tiny store, applied to <html> ─────────────────────── */

let prefs = prefsOf(initial);
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));

export const fluidPrefs = () => prefs;
export const useFluidPrefs = (): FluidPrefs => useSyncExternalStore(subscribe, fluidPrefs, fluidPrefs);

export function setFluidPrefs(patch: Partial<FluidPrefs>) {
  prefs = prefsOf({ ...prefs, ...patch });
  save({ ...load(), ...prefs });
  applyFluid();
  listeners.forEach((fn) => fn());
}

/** What Fluid Goo's provider would put on <html>, kept in step with our appearance. */
function applyFluid() {
  if (!FLUID || !browser) return;
  const html = document.documentElement;
  html.dataset.fgTheme = html.dataset.appearance === 'light' ? 'light' : 'dark';
  html.classList.add('fg-root');
  if (prefs.accent) html.style.setProperty('--fg-accent', fluidAccentColor(prefs.accent));
  else html.style.removeProperty('--fg-accent');
  html.style.setProperty('--fg-translucency', String(prefs.translucency));
  if (prefs.glass) html.dataset.fgGlass = 'on';
  else delete html.dataset.fgGlass;
}

/** Light or dark as shown right now (`data-appearance` on <html>, set by the app's theme). */
const appearanceNow = (): 'light' | 'dark' => (browser && document.documentElement.dataset.appearance === 'light' ? 'light' : 'dark');
const watchAppearance = (fn: () => void) => {
  const mo = new MutationObserver(fn);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-appearance'] });
  return () => mo.disconnect();
};
export const useShownAppearance = (): 'light' | 'dark' => useSyncExternalStore(watchAppearance, appearanceNow, () => 'dark' as const);

/** Resolves once Fluid Goo's stylesheet is in (at once in the neural design). */
export let designReady: Promise<unknown> = Promise.resolve();

if (browser) {
  document.documentElement.dataset.design = DESIGN;
  if (FLUID) {
    // Only this design pays for the stylesheet (≈ 0.5 MB before compression).
    designReady = import('../styles/fluid-goo.css').catch(() => {});
    applyFluid();
    watchAppearance(applyFluid);
    window.addEventListener('storage', (e) => {
      if (e.key !== KEY) return;
      const saved = load();
      // Another window switched the design: follow it.
      if (isDesign(saved.design) && saved.design !== DESIGN && !override()) return location.reload();
      prefs = prefsOf(saved);
      applyFluid();
      listeners.forEach((fn) => fn());
    });
  } else {
    window.addEventListener('storage', (e) => {
      if (e.key === KEY && load().design === 'fluid' && !override()) location.reload();
    });
  }
}
