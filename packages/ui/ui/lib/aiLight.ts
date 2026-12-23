/**
 * The AI light for this surface (design.ts): what was chosen in Settings, else the default of the desktop or
 * the phone. A file of its own, so that design.ts stays loadable in plain Node tests.
 */
import type { IntelligenceSettings } from 'fluid-goo';
import { AI_LIGHT_DEFAULT, AI_LIGHT_PHONE, aiLightSettings, useFluidPrefs, type AiLight } from './design';
import { useLayoutMode } from './surface';

export function useLight(): AiLight {
  const phone = useLayoutMode() === 'phone';
  return useFluidPrefs().light ?? (phone ? AI_LIGHT_PHONE : AI_LIGHT_DEFAULT);
}

const settings = new WeakMap<AiLight, Required<IntelligenceSettings>>();
/** The same as Fluid Goo's settings, live: every shell and composer reads the same choice (one object per choice). */
export function useAiLight(): Required<IntelligenceSettings> {
  const light = useLight();
  if (!settings.has(light)) settings.set(light, aiLightSettings(light));
  return settings.get(light)!;
}
