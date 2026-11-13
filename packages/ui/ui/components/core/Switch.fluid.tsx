/**
 * Switch and Check in the fluid design (D94).
 *
 *  Switch → Fluid Goo `Switch` (the liquid thumb). sm → sm (50 × 24), md → md (64 × 28). The
 *           hit area grows to 44 px tall around the track. Clicks stop at the switch, so a
 *           pressable Row around it does not fire too.
 *  Check  → Fluid Goo `Checkbox` (the accent drop swells in, then the tick draws). Round by
 *           default like ours (the drop's corners follow the box); `square` keeps Fluid Goo's
 *           rounded square. `color` tints the fill. `display` (inside another button) draws the
 *           same parts as a plain span, since a button cannot sit in a button. The 40 px target
 *           keeps a 20 px footprint, as in the neural Check.
 */
import { Checkbox as GooCheckbox, Switch as GooSwitch } from 'fluid-goo';
import type { CSSProperties } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';

const HIT_SWITCH = 'after:absolute after:-inset-x-1 after:-inset-y-2 after:content-[""]';

export function FluidSwitch({ checked, onChange, label, size = 'md', disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; size?: 'sm' | 'md'; disabled?: boolean }) {
  return (
    <GooSwitch
      checked={checked}
      size={size}
      aria-label={label}
      disabled={disabled}
      className={HIT_SWITCH}
      onClick={(e) => e.stopPropagation()}
      onCheckedChange={(v) => { haptic('select'); onChange(v); }}
    />
  );
}

/** The checkbox look: round unless `square`, the fill in `color` when given. */
const lookOf = (square?: boolean, color?: string): CSSProperties => ({
  ...(square ? {} : { borderRadius: '50%' }),
  ...(color ? { ['--fg-accent' as string]: color } : {}),
});

export function FluidCheck({ checked, onChange, label, color, square, indeterminate, display }: {
  checked: boolean; onChange?: (v: boolean) => void; label: string; color?: string; square?: boolean; indeterminate?: boolean; display?: boolean;
}) {
  if (display) {
    const on = checked || indeterminate;
    return (
      <span aria-hidden="true" className={cn('fg-checkbox fg-checkbox--md shrink-0', on && 'is-checked')} style={{ ...lookOf(square, color), marginTop: 0 }}>
        <span className="fg-checkbox__fill" />
        <svg className="fg-checkbox__mark" viewBox="0 0 16 16">
          {indeterminate ? <path d="M4.6 8h6.8" pathLength={1} /> : <path d="m4.1 8.3 2.6 2.7 5.2-5.9" pathLength={1} />}
        </svg>
      </span>
    );
  }
  return (
    <GooCheckbox
      checked={indeterminate ? 'indeterminate' : checked}
      aria-label={label}
      className={cn('shrink-0', 'after:absolute after:-inset-2.5 after:content-[""]')}
      style={{ ...lookOf(square, color), marginTop: 0 }}
      onClick={(e) => e.stopPropagation()}
      onCheckedChange={(v) => { haptic(checked ? 'tick' : 'select'); onChange?.(v); }}
    />
  );
}
