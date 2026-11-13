/**
 * Figures in the fluid design (D94), from Fluid Goo's `Stat` parts.
 *
 *  Stat  → Fluid Goo's compact solid stat tile (`Glass` + `fg-stat fg-stat--solid
 *          fg-stat--compact`: footnote label, rounded tabular value, secondary unit, the change
 *          capsule). Built from the parts because our value is any node ("3h 4m", "$1.20"),
 *          while Fluid Goo's `Stat` animates a number. Label above the value, as in Fluid Goo.
 *  Trend → Fluid Goo's change capsule (`fg-stat__delta`: arrow, sign, green/red tint).
 */
import { ArrowDownIcon, ArrowUpIcon, Glass as GooGlass, MinusIcon } from 'fluid-goo';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

export function FluidStat({ value, label, unit, trend, children, className }: { value: ReactNode; label: string; unit?: string; trend?: number; children?: ReactNode; className?: string }) {
  return (
    <GooGlass padding={4} radius="xl" className={cn('fg-stat fg-stat--solid fg-stat--compact', className)}>
      <div className="fg-stat__top"><span className="fg-stat__label">{label}</span></div>
      <div className="fg-stat__figure">
        <span className="fg-stat__value fg-number">{value}</span>
        {unit && <span className={cn('fg-stat__unit', unit === '%' && 'is-tight')}>{unit}</span>}
      </div>
      {trend !== undefined && <div className="fg-stat__meta"><FluidTrend value={trend} /></div>}
      {children && <div className="mt-2.5">{children}</div>}
    </GooGlass>
  );
}

export function FluidTrend({ value, inverse, className }: { value: number; inverse?: boolean; className?: string }) {
  const flat = Math.abs(value) < 0.05;
  const up = value > 0;
  const good = inverse ? !up : up;
  const Arrow = flat ? MinusIcon : up ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className={cn('fg-stat__delta', className)} data-tone={flat ? 'neutral' : good ? 'good' : 'bad'} data-good={flat ? undefined : good}
      style={{ fontSize: 'var(--fg-text-caption1)' }}>
      <Arrow size="0.95em" weight="bold" />
      <span className="fg-number">{flat ? '' : up ? '+' : '−'}{Math.abs(value)}%</span>
    </span>
  );
}
