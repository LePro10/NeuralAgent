/**
 * Progress ring in the fluid design (D94): Fluid Goo's `ProgressRing` (round caps on a track
 * tinted with its own colour, sweeping in on the goo spring).
 *
 * `value` 0–1 → 0–100 % (clamped at full, like ours). `stroke` → `thickness`; without one the
 * ring takes Fluid Goo's own proportion (size × 0.115). A gradient (`colors` list) has no Fluid
 * Goo counterpart: the ring takes its last colour. The default colour is Fluid Goo's accent.
 * `track`, `immediate` and `duration` are Fluid Goo's to decide. Centre content and caption
 * keep our type scale in Fluid Goo's rounded face.
 */
import { ProgressRing as GooProgressRing } from 'fluid-goo';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export function FluidRing({ value, size = 64, stroke, colors, track: _track, children, caption, immediate: _immediate, duration: _duration, className, label }: {
  value: number; size?: number; stroke?: number; colors?: string | string[]; track?: string; children?: ReactNode; caption?: string;
  immediate?: boolean; duration?: number; className?: string; label?: string;
}) {
  const list = colors === undefined ? [] : Array.isArray(colors) ? colors : [colors];
  const v = Math.max(0, Math.min(1, value));
  return (
    <GooProgressRing value={v * 100} max={100} size={size} thickness={stroke} color={list.at(-1)} aria-label={label ?? 'Progress'} className={cn('shrink-0', className)}>
      {(children !== undefined || caption) && (
        <span className="text-center leading-tight" style={{ fontFamily: 'var(--fg-font-rounded)' }}>
          {children !== undefined && <span className="block tabular-nums" style={{ fontSize: Math.max(11, size * 0.22), fontWeight: 600, color: 'var(--fg-label)' }}>{children}</span>}
          {caption && <span className="block" style={{ fontSize: Math.max(9, size * 0.12), color: 'var(--fg-label-secondary)' }}>{caption}</span>}
        </span>
      )}
    </GooProgressRing>
  );
}
