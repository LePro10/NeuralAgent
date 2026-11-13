/**
 * Disclosure and InlinePicker in the fluid design (D94), same props as ours.
 *
 * Disclosure is one item of Fluid Goo's Accordion (its markup and classes: `fg-accordion__trigger`,
 * accent symbol, `__meta` for the value, the chevron that turns, the panel that opens on
 * `grid-template-rows`). The package's Accordion is not used itself because ours is a single,
 * optionally controlled row with a value and a detail line. While open the value wears the accent.
 * Content mounts while open (and while it closes), as in the neural twin.
 *
 * InlinePicker: chips are Fluid Goo buttons (`soft`, the chosen one `primary`); the list is
 * Fluid Goo's inline list (`fg-list--inline` rows, checkmark trailing).
 */
import { CheckmarkIcon, ChevronRightIcon } from 'fluid-goo';
import type { LucideIcon } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import type { PickerOption } from './Disclosure';
import { usePresence } from './fluidParts';

export function FluidDisclosure({ title, value, Icon, detail, open: controlled, onOpenChange, defaultOpen = false, children, className }: {
  title: ReactNode;
  value?: ReactNode;
  Icon?: LucideIcon;
  detail?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const open = controlled ?? own;
  const id = useId();
  const set = (v: boolean) => { haptic('select'); if (controlled === undefined) setOwn(v); onOpenChange?.(v); };
  const { mounted } = usePresence(open, 420);
  return (
    <div className={cn('fg-accordion fg-accordion--plain', className)} data-lead={Icon ? '' : undefined}>
      <div className={cn('fg-accordion__item', Icon && 'has-icon', open && 'is-open')}>
        <button type="button" id={`${id}-t`} className="fg-accordion__trigger !min-h-[46px]" aria-expanded={open} aria-controls={id} onClick={() => set(!open)}>
          {Icon && <span className="fg-accordion__icon" aria-hidden="true"><Icon strokeWidth={1.75} /></span>}
          <span className="fg-accordion__title min-w-0">
            <span className="block truncate">{title}</span>
            {detail && <span className="block truncate" style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-footnote)', fontWeight: 'var(--fg-weight-regular)' }}>{detail}</span>}
          </span>
          {value !== undefined && (
            <span className="fg-accordion__meta shrink-0" style={{ color: open ? 'var(--fg-accent)' : undefined, transition: 'color .3s var(--fg-ease-out)' }}>{value}</span>
          )}
          <span className="fg-accordion__chevron" aria-hidden="true"><ChevronRightIcon size={13} weight="bold" /></span>
        </button>
        <div id={id} role="region" aria-labelledby={`${id}-t`} className="fg-accordion__panel" inert={!open || undefined}>
          <div className="fg-accordion__inner">
            <div className="fg-accordion__content">{mounted && children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function FluidInlinePicker<T extends string>({ title, value, options, onChange, Icon, kind = 'chips', format, open, onOpenChange, className }: {
  title: ReactNode;
  value: T;
  options: PickerOption<T>[];
  onChange: (v: T) => void;
  Icon?: LucideIcon;
  kind?: 'chips' | 'list';
  format?: (v: T) => ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}) {
  const [own, setOwn] = useState(false);
  const isOpen = open ?? own;
  const setOpen = (v: boolean) => { if (open === undefined) setOwn(v); onOpenChange?.(v); };
  const pick = (v: T) => {
    haptic('select');
    onChange(v);
    window.setTimeout(() => setOpen(false), 180);
  };
  const current = options.find((o) => o.value === value);
  return (
    <FluidDisclosure title={title} Icon={Icon} value={format ? format(value) : current?.label} open={isOpen} onOpenChange={setOpen} className={className}>
      {kind === 'chips' ? (
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          {options.map((o) => {
            const on = o.value === value;
            return (
              <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => pick(o.value)}
                className={cn('fg-button fg-button--sm tabular-nums', on ? 'fg-button--primary' : 'fg-button--soft')}>
                {o.label}
              </button>
            );
          })}
        </div>
      ) : (
        <div role="radiogroup" className="fg-list fg-list--inline">
          {options.map((o) => {
            const on = o.value === value;
            return (
              <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => pick(o.value)}
                className="fg-list__row w-full border-0 bg-transparent text-left font-[inherit] hover:bg-[var(--fg-fill-quaternary)]">
                <span className="fg-list__text"><span className="fg-list__label truncate">{o.label}</span></span>
                {o.detail && <span className="fg-list__trailing">{o.detail}</span>}
                <span className="grid w-4 shrink-0 place-items-center" style={{ color: 'var(--fg-accent)' }}>{on && <CheckmarkIcon size={13} weight="bold" />}</span>
              </button>
            );
          })}
        </div>
      )}
    </FluidDisclosure>
  );
}
