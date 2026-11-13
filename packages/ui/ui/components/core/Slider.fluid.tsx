/**
 * Slider in the fluid design (D94): Fluid Goo's `Slider` (a drop for a thumb that stretches the
 * way it moves and turns to glass while dragged; arrows, PageUp/Down, Home/End).
 *
 * Our value bubble (shown while dragging) becomes Fluid Goo's value readout at the end of the
 * row (`showValue` with our `format`), which also gives the thumb its `aria-valuetext`. A haptic
 * tick marks every step. `ticks` (step dots) have no Fluid Goo counterpart and are not drawn.
 * The row is padded to a 44 px target.
 */
import { Slider as GooSlider } from 'fluid-goo';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';

export function FluidSlider({ value, onChange, min = 0, max = 100, step = 1, label, format = (v) => String(v), bubble = true, ticks: _ticks, className }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; label: string;
  format?: (v: number) => string; bubble?: boolean; ticks?: boolean; className?: string;
}) {
  return (
    <div data-no-swipe className={cn('select-none py-2', className)}>
      <GooSlider
        aria-label={label}
        value={value}
        min={min}
        max={max}
        step={step}
        showValue={bubble ? format : undefined}
        onValueChange={(v) => { if (v !== value) { haptic('tick'); onChange(v); } }}
        onValueCommit={() => haptic('select')}
      />
    </div>
  );
}
