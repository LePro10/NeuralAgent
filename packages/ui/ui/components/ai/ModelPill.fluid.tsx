/**
 * ModelPill in the fluid design (D94): a soft capsule button (Fluid Goo `fg-button--soft`, sm)
 * that opens Fluid Goo's `Menu` (glass panel, liquid highlight, arrow keys, Esc, outside tap).
 *
 *  ours                         Fluid Goo
 *  align left/center/right   →  placement bottom-start / bottom / bottom-end
 *  check on the chosen model →  checkmark symbol in the row's icon slot
 *  badge                     →  Badge soft accent, sm
 *  detail                    →  a secondary line under the label
 *  fallback warning          →  orange dot on the pill + a heading row in the menu
 */
import { Badge, CheckmarkIcon, ChevronDownIcon, Menu, type MenuEntry } from 'fluid-goo';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import type { ModelPillProps } from './ModelPill';

const PLACEMENT = { left: 'bottom-start', center: 'bottom', right: 'bottom-end' } as const;

export function FluidModelPill({ models, value, onChange, fallback, align = 'left', className }: ModelPillProps) {
  const current = models.find((m) => m.id === value);
  const items: MenuEntry[] = [
    ...(fallback ? [{ heading: <span style={{ color: 'var(--fg-system-orange)' }}>{current?.label} is unavailable. {fallback} answers for now.</span> }] : []),
    ...models.map((m) => ({
      label: (
        <span className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5">{m.label}{m.badge && <Badge size="sm" tone="accent">{m.badge}</Badge>}</span>
          {m.detail && <span className="truncate" style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-footnote)' }}>{m.detail}</span>}
        </span>
      ),
      icon: m.id === value ? <CheckmarkIcon weight="semibold" /> : <span aria-hidden="true" />,
      disabled: m.disabled,
      onSelect: () => { haptic('select'); onChange(m.id); },
    })),
  ];
  return (
    <span className={cn('relative inline-block', className)}>
      <Menu aria-label="Model" placement={PLACEMENT[align]} items={items}
        trigger={
          <button type="button" onClick={() => haptic('select')} title={fallback ? `${current?.label} unavailable — ${fallback} is answering` : undefined}
            className="fg-button fg-button--soft fg-button--sm relative max-w-[52vw] after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']">
            <span className="truncate">{fallback ?? current?.label ?? 'Model'}</span>
            <ChevronDownIcon size={11} weight="semibold" />
            {fallback && <i className="absolute top-0 right-0 h-2 w-2 rounded-full" style={{ background: 'var(--fg-system-orange)', boxShadow: '0 0 0 1.5px var(--fg-bg)' }} />}
          </button>
        } />
    </span>
  );
}
