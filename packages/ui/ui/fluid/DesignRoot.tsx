/**
 * Root of the app for the chosen design (D94). In the neural design it adds nothing. In the
 * fluid design it is Fluid Goo's provider: theme (from our light/dark), accent, translucency and
 * "glass everywhere", so every Fluid Goo component below reads the same settings.
 * The backdrop is drawn by `AuroraField`, the toast stack by `Toaster`, as in the neural design.
 */
import { FluidProvider } from 'fluid-goo';
import type { ReactNode } from 'react';
import { FLUID, fluidAccentColor, useFluidPrefs, useShownAppearance } from '../lib/design';

function FluidRoot({ children }: { children: ReactNode }) {
  const { accent, translucency, glass } = useFluidPrefs();
  const theme = useShownAppearance();
  return (
    <FluidProvider theme={theme} storageKey={false} accent={accent ? fluidAccentColor(accent) : undefined} translucency={translucency} glass={glass}>
      {children}
    </FluidProvider>
  );
}

export function DesignRoot({ children }: { children: ReactNode }) {
  return FLUID ? <FluidRoot>{children}</FluidRoot> : <>{children}</>;
}
