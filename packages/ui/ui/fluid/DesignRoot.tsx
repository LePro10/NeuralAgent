/**
 * Root of the app (D96): Fluid Goo's `FluidApp`. It carries the theme (from our light/dark
 * choice), the accent, the glass clarity and the tint to every Fluid Goo component below, draws
 * the window surface with its one soft light, and keeps the browser's theme colour on it.
 * Toasts are mounted by the app (`Toaster`), so they are off here.
 */
import { FluidApp } from 'fluid-goo';
import type { ReactNode } from 'react';
import { fluidAccentColor, useFluidPrefs, useShownAppearance } from '../lib/design';

export function DesignRoot({ children }: { children: ReactNode }) {
  const { accent, translucency, tint } = useFluidPrefs();
  const theme = useShownAppearance();
  return (
    <FluidApp theme={theme} storageKey={false} accent={accent ? fluidAccentColor(accent) : undefined} translucency={translucency} tint={tint} toaster={false}>
      {children}
    </FluidApp>
  );
}
