/**
 * AuroraField in the fluid design (D94): Fluid Goo's own backdrop, `Aurora`, fixed behind the
 * whole app, in the variant chosen in Settings → Appearance (`useFluidPrefs().background`).
 * `plain` draws no backdrop, only the page colour (`--fg-bg`).
 */
import { Aurora } from 'fluid-goo';
import { cn } from '../../lib/cn';
import { useFluidPrefs } from '../../lib/design';

export function FluidAuroraField({ className }: { className?: string }) {
  const { background } = useFluidPrefs();
  if (background === 'plain') return <div aria-hidden="true" className={cn('pointer-events-none fixed inset-0 -z-10', className)} style={{ background: 'var(--fg-bg)' }} />;
  return <Aurora fixed variant={background} className={className} />;
}
