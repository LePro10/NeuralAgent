/**
 * A small tile showing one Fluid Goo backdrop (Settings → Appearance in the fluid design).
 * The backdrop is the package's own `Aurora`, so the tile is the real thing in miniature.
 */
import { Aurora } from 'fluid-goo';
import { cn } from '../lib/cn';
import type { FluidBackground } from '../lib/design';

export function FluidBackdropPreview({ background, className }: { background: FluidBackground; className?: string }) {
  return (
    <div className={cn('relative isolate overflow-hidden', className)} style={{ background: 'var(--fg-bg)' }}>
      {background !== 'plain' && <Aurora variant={background} />}
    </div>
  );
}
