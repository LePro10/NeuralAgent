/**
 * Chips, ToggleChip and Pill in the fluid design (D94).
 *
 *  Chips / ToggleChip → Fluid Goo `Button`: off = `soft` (gray fill), on = `primary` (accent),
 *                       sm (30) on desktop, md (38) on phones for the touch target. Fluid Goo
 *                       has no filter chip; its own filters are buttons or a segmented control.
 *  Pill               → Fluid Goo `Badge` (soft capsule). Tones: neutral/accent/success/warning/
 *                       danger 1:1, live → blue, ember → orange, tab → the place's colour.
 *
 * The row keeps our rail (bleeds to the screen edge and scrolls on phones, wraps when wide).
 */
import { Badge as GooBadge, Button as GooButton } from 'fluid-goo';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { useLayoutMode } from '../../lib/surface';
import type { ChipOption, Tone } from './Chips';
import { FLUID_TONE } from './fluidKit';

function Chip({ on, label, count, dot, Icon, onClick }: { on: boolean; label: string; count?: number; dot?: string; Icon?: ChipOption<string>['Icon']; onClick: () => void }) {
  const phone = useLayoutMode() === 'phone';
  return (
    <GooButton type="button" aria-pressed={on} variant={on ? 'primary' : 'soft'} size={phone ? 'md' : 'sm'} onClick={onClick} className="shrink-0 whitespace-nowrap"
      leadingIcon={Icon ? <Icon size={13} strokeWidth={1.75} /> : dot ? <i className="block h-1.5 w-1.5 rounded-full" style={{ background: dot }} /> : undefined}>
      {label}
      {count !== undefined && <span className="tabular-nums" style={{ opacity: 0.6 }}>{count}</span>}
    </GooButton>
  );
}

export function FluidChips<T extends string>({ value, options, onChange, lead, nowrap, className }: {
  value: T; options: ChipOption<T>[]; onChange: (v: T) => void; lead?: ReactNode; nowrap?: boolean; className?: string;
}) {
  return (
    <div data-no-swipe className={cn('rail -mx-4 gap-1.5 px-4 @[700px]:mx-0 @[700px]:px-0', !nowrap && '@[700px]:flex-wrap', className)}>
      {lead && <>{lead}<span aria-hidden="true" className="mx-1 w-px shrink-0 self-stretch [scroll-snap-align:none]" style={{ background: 'var(--fg-separator)' }} /></>}
      {options.map((o) => {
        const on = o.value === value;
        return <Chip key={o.value} on={on} label={o.label} count={o.count} dot={o.dot} Icon={o.Icon} onClick={() => { if (!on) { haptic('select'); onChange(o.value); } }} />;
      })}
    </div>
  );
}

export function FluidToggleChip({ on, onChange, label, count, Icon }: { on: boolean; onChange: (v: boolean) => void; label: string; count?: number; Icon?: ChipOption<string>['Icon'] }) {
  return <Chip on={on} label={label} count={count} Icon={Icon} onClick={() => { haptic('select'); onChange(!on); }} />;
}

export function FluidPill({ children, tone = 'neutral', Icon, dot, size = 'md', className }: { children: ReactNode; tone?: Tone; Icon?: ChipOption<string>['Icon']; dot?: boolean; size?: 'sm' | 'md'; className?: string }) {
  const t = FLUID_TONE[tone];
  return (
    <GooBadge variant="soft" tone={t.tone} color={t.color} size={size} dot={dot} icon={Icon ? <Icon size={size === 'sm' ? 10 : 11} strokeWidth={2} /> : undefined}
      className={cn('shrink-0 whitespace-nowrap', className)}
      style={t.custom ? ({ ['--fg-chip-color' as string]: t.custom, ['--fg-chip-text' as string]: t.custom } as CSSProperties) : undefined}>
      {children}
    </GooBadge>
  );
}
