/**
 * Odometer in the fluid design (D94): Fluid Goo's `AnimatedNumber` (the value rolls on the
 * gentle spring, tabular figures). Our `format` formats every frame; for whole numbers the
 * frames are rounded so no decimals flash mid-roll. String values (e.g. "12:40") have nothing
 * to roll and are set as they are. `stagger` has no counterpart (one spring, not reels).
 */
import { AnimatedNumber } from 'fluid-goo';
import { cn } from '../../lib/cn';
import type { OdometerProps } from './Odometer';

export function FluidOdometer({ value, format = (v) => v.toLocaleString('en-US'), unit, className }: OdometerProps) {
  const text = typeof value === 'number' ? format(value) : value;
  const whole = typeof value === 'number' && Number.isInteger(value);
  return (
    <span className={cn('relative inline-flex items-baseline leading-none tabular-nums', className)} aria-label={text} role="img">
      {typeof value === 'number'
        ? <AnimatedNumber aria-hidden="true" value={value} format={(v) => format(whole ? Math.round(v) : v)} />
        : <span aria-hidden="true">{value}</span>}
      {unit && <span aria-hidden="true" className="ml-[.18em] text-[.42em] tracking-normal" style={{ color: 'var(--fg-label-secondary)' }}>{unit}</span>}
    </span>
  );
}
