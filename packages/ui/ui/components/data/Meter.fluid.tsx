/**
 * Usage meter in the fluid design (D94): Fluid Goo's `Progress` (a thin capsule whose fill eases
 * to the value without overshoot, its leading edge swelling like a bead).
 *
 * Sizes: sm → sm (3 px), md → md (4 px). `label` → its label, `detail` → its value slot. The
 * colour still follows the fill: below `warn` accent (tab) or the secondary label (mono), from
 * `warn` Fluid Goo's warning, at 100 % its danger. A tiny value still shows a sliver.
 */
import { Progress as GooProgress } from 'fluid-goo';
import type { ReactNode } from 'react';

export function FluidMeter({ value, max = 1, warn = 0.8, variant = 'tab', size = 'md', label, detail, className }: {
  value: number; max?: number; warn?: number; variant?: 'tab' | 'mono'; size?: 'sm' | 'md'; label?: ReactNode; detail?: ReactNode; className?: string;
}) {
  const share = max > 0 ? value / max : 0;
  const shown = share <= 0 ? 0 : Math.min(1, Math.max(0.015, share));
  const color = share >= 1 ? 'var(--fg-danger)'
    : share >= warn ? 'var(--fg-warning)'
    : variant === 'mono' ? 'var(--fg-label-secondary)'
    : undefined;
  return (
    <GooProgress value={shown * 100} max={100} size={size} color={color} label={label} valueLabel={detail ?? undefined}
      aria-label={typeof label === 'string' ? label : undefined} className={className} />
  );
}
