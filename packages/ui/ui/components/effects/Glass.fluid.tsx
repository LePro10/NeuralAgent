/**
 * Glass surfaces in the fluid design (D94): Fluid Goo's `Glass` (Liquid Glass material).
 *
 *  ours                       Fluid Goo
 *  GlassPanel level        →  translucency: subtle → frosted, default → inherited (Settings),
 *                             strong → 0.2, clear → clear; `rim` → the material's own glass edge
 *  GlassPanel rounded-card →  radius "lg"
 *  LiquidGlass             →  Glass with `interactive` (the specular highlight follows the pointer);
 *                             `radius` (px) kept; `shine` scales the highlight; `tilt` is dropped —
 *                             Fluid Goo's glass does not lean
 */
import { Glass, type GlassProps } from 'fluid-goo';
import type { CSSProperties, ReactNode } from 'react';
import type { GlassLevel } from '../../lib/tokens';

const TRANSLUCENCY: Record<GlassLevel, GlassProps['translucency']> = { subtle: 'frosted', default: undefined, strong: 0.2, clear: 'clear' };

export function FluidGlassPanel({ level, children, className, style }: { level?: GlassLevel; rim?: boolean; children: ReactNode; className?: string; style?: CSSProperties }) {
  return <Glass translucency={level ? TRANSLUCENCY[level] : undefined} radius="lg" className={className} style={style}>{children}</Glass>;
}

export function FluidLiquidGlass({ children, level, shine = 0.4, radius = 20, className }: {
  children: ReactNode; level?: GlassLevel; tilt?: number; shine?: number; radius?: number; className?: string;
}) {
  return (
    <div className={className}>
      <Glass interactive={shine > 0} translucency={level ? TRANSLUCENCY[level] : undefined} className="relative overflow-hidden" style={{ borderRadius: radius }}>
        {children}
      </Glass>
    </div>
  );
}
