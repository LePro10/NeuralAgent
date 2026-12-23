/**
 * Segmented control: Fluid Goo's `SegmentedControl` (the liquid drop
 * thumb that stretches and wobbles, and can be dragged).
 *
 * Sizes: sm → sm (30), md → md (38). Our `label` is the accessible name (Fluid Goo's `label`
 * would print a visible field label, so it goes to `aria-label`). `iconOnly` passes the icon
 * alone with the label as its name. It fills its container and the
 * segments share the width; with `scroll` it hugs its segments and runs sideways on phones.
 * Fluid Goo's control is a radiogroup; callers only use the value.
 */
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { SegmentedControl as GooSegmentedControl } from 'fluid-goo';

export interface SegmentedOption<T extends string> { value: T; label: string; Icon?: LucideIcon; }

export function Segmented<T extends string>({ value, options, onChange, size = 'md', scroll, className, label, iconOnly }: {
  value: T; options: SegmentedOption<T>[]; onChange: (v: T) => void; size?: 'sm' | 'md'; scroll?: boolean; className?: string; label?: string; iconOnly?: boolean;
}) {
  const sm = size === 'sm';
  const control = (
    <GooSegmentedControl<T>
      aria-label={label}
      value={value}
      size={size}
      onValueChange={(v) => { if (v !== value) { haptic('select'); onChange(v); } }}
      options={options.map((o) => ({
        value: o.value,
        label: iconOnly ? undefined : o.label,
        icon: o.Icon ? <o.Icon size={sm ? 13 : 15} strokeWidth={1.75} /> : undefined,
        'aria-label': iconOnly ? o.label : undefined,
      }))}
      // Fluid Goo's stylesheet is unlayered: display and min-width go inline to win over `.fg-segmented`.
      style={scroll ? { minWidth: '100%' } : { display: 'flex' }}
      className={cn(!scroll && '[&>[role=radio]]:flex-1', !scroll && className)}
    />
  );
  if (!scroll) return control;
  return <div data-no-swipe className={cn('scroll-x -mx-4 px-4', className)}>{control}</div>;
}
