/**
 * Root of the app (D96): Fluid Goo's `FluidApp`. It carries the theme (from our light/dark
 * choice), the accent, the glass clarity, the tint and the side of Allow to every Fluid Goo component below, draws
 * the window surface with its one soft light, and keeps the browser's theme colour on it.
 * It mounts the one toast stack (`toast()` from overlays/Toast.tsx), at the top: the app's
 * toasts.css moves it to the top trailing corner on the desktop and under the bar on a phone.
 */
import { FluidApp, FluidProvider } from 'fluid-goo';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Wallpaper } from './Wallpaper';
import { fluidAccentColor, useFluidPrefs, useShownAppearance } from '../lib/design';
import { holdPresses } from '../lib/holdPresses';

const TOASTER = { position: 'top' } as const;

/** `bare`: no window surface (a transparent window such as the voice HUD draws its own shape). */
export function DesignRoot({ children, bare }: { children: ReactNode; bare?: boolean }) {
  const { accent, translucency, tint, yes } = useFluidPrefs();
  const actionsOrder = yes === 'left' ? 'action-first' : 'cancel-first';
  const theme = useShownAppearance();
  // (For the one row whose places are worked out in CSS: a request with "Always allow" in it, ask.css.)
  useLayoutEffect(() => void (document.documentElement.dataset.yes = yes), [yes]);
  const was = useRef(yes);
  useLayoutEffect(() => {
    if (was.current === yes) return;
    was.current = yes;
    return holdPresses(window);
  }, [yes]);
  if (bare)
    return (
      <FluidProvider theme={theme} storageKey={false} accent={accent ? fluidAccentColor(accent) : undefined} translucency={translucency} tint={tint} actionsOrder={actionsOrder}>
        {children}
      </FluidProvider>
    );
  return (
    <FluidApp theme={theme} storageKey={false} accent={accent ? fluidAccentColor(accent) : undefined} translucency={translucency} tint={tint} actionsOrder={actionsOrder} toaster={TOASTER}>
      <Wallpaper />
      {children}
    </FluidApp>
  );
}
