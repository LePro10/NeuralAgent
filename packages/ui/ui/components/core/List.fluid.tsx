/**
 * Inset grouped list in the fluid design (D94), after Fluid Goo's `SettingsGroup` / `SettingRow`.
 *
 *  List     → Fluid Goo's group: `fg-settings-group` with its header, the solid rounded rows
 *             container (`fg-settings-group__rows--solid`) and footnote. The `action` sits at the
 *             end of the header row. Hairlines (`--fg-separator`) go between any children, inset
 *             to the text when the lower row has a leading tile, as in the neural list.
 *  Row      → Fluid Goo's row parts (`fg-setting__hit` / `fg-setting__body`, `__label`,
 *             `__description`, `__detail`, `__icon` tile, the semibold chevron). Built from the
 *             parts rather than `SettingRow` because our row has more slots (leading node,
 *             value + trailing, wrap, selection, activity) and must keep one line on phones,
 *             where `SettingRow` drops its control under the label.
 *  IconTile → Fluid Goo's settings tile: white glyph on `--fg-system-<colour>-solid`.
 */
import { ChevronRightIcon } from 'fluid-goo';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { FluidActivityMark } from './Activity.fluid';
import type { Activity } from './Activity';
import type { RowProps, SysColor } from './List';
import { FLUID_SYS, fgTint } from './fluidKit';

type LucideIcon = NonNullable<RowProps['Icon']>;

const TILE = 28;
const tileStyle = (background: string, color = 'var(--fg-on-solid)'): CSSProperties => ({ ['--fg-setting-icon' as string]: `${TILE}px`, background, color });

export function FluidIconTile({ Icon, color = 'blue', activity, className, children }: { Icon?: LucideIcon; color?: SysColor; activity?: Activity; className?: string; children?: ReactNode }) {
  const tile = (
    <span aria-hidden="true" className={cn('fg-setting__icon relative shrink-0', className)} style={tileStyle(`var(--fg-system-${FLUID_SYS[color]}-solid)`)}>
      {Icon ? <Icon size={17} strokeWidth={2} /> : children}
    </span>
  );
  return activity ? <span className="relative shrink-0">{tile}<FluidActivityMark activity={activity} shape="tile" size={10} corner="-top-1 -right-1" edge="ring-[color:var(--fg-background-grouped-secondary)]" /></span> : tile;
}

/** Hairlines between the group's children; inset past the tile when the lower row has one. */
const SEPARATORS = cn(
  '[&>*]:relative',
  "[&>*+*]:before:pointer-events-none [&>*+*]:before:absolute [&>*+*]:before:top-0 [&>*+*]:before:right-0 [&>*+*]:before:left-4 [&>*+*]:before:z-[1] [&>*+*]:before:h-px [&>*+*]:before:bg-[var(--fg-separator)] [&>*+*]:before:content-['']",
  '[&>*+[data-lead]]:before:left-[56px]',
);

export function FluidList({ children, label, action, footer, className }: { children: ReactNode; label?: string; action?: ReactNode; footer?: ReactNode; className?: string }) {
  return (
    <section className={cn('fg-settings-group', className)}>
      {(label || action) && (
        <header className="fg-settings-group__header" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 24 }}>
          {label && <h3 className="fg-settings-group__title">{label}</h3>}
          {action}
        </header>
      )}
      <div className={cn('fg-settings-group__rows fg-settings-group__rows--solid fg-continuous', SEPARATORS)}>{children}</div>
      {footer && <p className="fg-settings-group__footer">{footer}</p>}
    </section>
  );
}

/** A text value longer than this goes under the title (second line) instead of squeezing it. */
const LONG_VALUE = 16;

export function FluidRow({ Icon, leading, title, detail: detailProp, value: valueProp, trailing, onClick, href, danger, selected, tint, tile, wrap, chevron, activity }: RowProps) {
  const moved = !detailProp && typeof valueProp === 'string' && valueProp.length > LONG_VALUE;
  const detail = moved ? valueProp : detailProp;
  const value = moved ? undefined : valueProp;
  const interactive = !!(onClick || href);
  const Tag = href ? 'a' : onClick ? 'button' : 'div';
  const lead = Icon || leading;
  const tileLook = danger
    ? tileStyle(fgTint('var(--fg-danger)'), 'var(--fg-danger-text)')
    : tint ? tileStyle(fgTint('var(--color-tab)'), 'var(--color-tab)')
    : tileStyle(selected ? 'var(--fg-fill-primary)' : 'var(--fg-fill-tertiary)', selected ? 'var(--fg-label)' : 'var(--fg-label-secondary)');
  return (
    <Tag
      {...(href ? { href } : {})}
      type={Tag === 'button' ? 'button' : undefined}
      onClick={onClick}
      aria-current={selected || undefined}
      data-lead={lead ? '' : undefined}
      className={interactive ? 'fg-setting__hit' : 'fg-setting__body'}
      style={{
        ['--fg-setting-px' as string]: 'var(--fg-space-4)',
        display: 'flex', alignItems: 'center', width: '100%', textAlign: 'start',
        minHeight: detail ? 58 : 44,
        ...(selected ? { background: 'var(--fg-fill-tertiary)' } : {}),
      } as CSSProperties}
    >
      {lead && (
        leading ?? (tile && !danger ? <FluidIconTile Icon={Icon} color={tile} activity={activity} /> : (
          <span className="fg-setting__icon relative shrink-0" style={tileLook}>
            {Icon && <Icon size={16} strokeWidth={1.75} />}
            <FluidActivityMark activity={activity} shape="tile" size={10} corner="-top-1 -right-1" edge="ring-[color:var(--fg-background-grouped-secondary)]" />
          </span>
        ))
      )}
      <span className="fg-setting__text flex-1">
        <span className={cn('fg-setting__label', !wrap && 'truncate')} style={danger ? { color: 'var(--fg-danger-text)' } : undefined}>{title}</span>
        {detail && <span className={cn('fg-setting__description', !wrap && 'truncate')}>{detail}</span>}
      </span>
      {value !== undefined && <span className="fg-setting__detail line-clamp-2 max-w-[45%] shrink-0 text-right">{value}</span>}
      {trailing}
      {(chevron ?? (interactive && !trailing)) && <ChevronRightIcon weight="semibold" className="fg-setting__chevron shrink-0" style={{ color: 'var(--fg-label-tertiary)' }} />}
    </Tag>
  );
}
