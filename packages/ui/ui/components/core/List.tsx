/**
 * Inset grouped list, after Fluid Goo's `SettingsGroup` / `SettingRow`.
 *
 *  List     → Fluid Goo's group: `fg-settings-group` with its header, the solid rounded rows
 *             container (`fg-settings-group__rows--solid`) and footnote. The `action` sits at the
 *             end of the header row. Hairlines (`--fg-separator`) go between any children, inset
 *             to the text when the lower row has a leading tile.
 *  Row      → Fluid Goo's row parts (`fg-setting__hit` / `fg-setting__body`, `__label`,
 *             `__description`, `__detail`, `__icon` tile, the semibold chevron). Built from the
 *             parts rather than `SettingRow` because our row has more slots (leading node,
 *             value + trailing, wrap, selection, activity) and must keep one line on phones,
 *             where `SettingRow` drops its control under the label.
 *  IconTile → Fluid Goo's settings tile: white glyph on `--fg-system-<colour>-solid`.
 */
import type { LucideIcon } from 'lucide-react';
import type { ReactNode, CSSProperties } from 'react';
import { cn } from '../../lib/cn';
import { ActivityMark, type Activity } from './Activity';
import { ChevronRightIcon } from 'fluid-goo';
import { FLUID_SYS, fgTint } from './fluidKit';

/** iOS system colours, for coloured icon tiles and semantic accents. */
export type SysColor = 'blue' | 'green' | 'orange' | 'red' | 'yellow' | 'purple' | 'pink' | 'teal' | 'indigo' | 'gray';

export interface RowProps {
  Icon?: LucideIcon;
  /** Anything instead of an icon: an avatar, an app icon, a colour dot. */
  leading?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  /** Right-aligned value in dim ("On", "3", "English"). */
  value?: ReactNode;
  /** Replaces the chevron (a Switch, a Check, a Pill). */
  trailing?: ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  selected?: boolean;
  /** Icon tile in the place's signal colour. */
  tint?: boolean;
  /** iOS coloured icon tile (white glyph on a system colour). */
  tile?: SysColor;
  /** Two-line titles instead of truncation. */
  wrap?: boolean;
  /** Agent activity on the icon tile: light ring (working) or dot (waiting/done/error). */
  activity?: Activity;
  /** Navigation chevron; default: shown when the row is pressable and has no `trailing`. */
  chevron?: boolean;
}

const TILE = 28;
const tileStyle = (background: string, color = 'var(--fg-on-solid)'): CSSProperties => ({ ['--fg-setting-icon' as string]: `${TILE}px`, background, color });

export function IconTile({ Icon, color = 'blue', activity, className, children }: { Icon?: LucideIcon; color?: SysColor; activity?: Activity; className?: string; children?: ReactNode }) {
  const tile = (
    <span aria-hidden="true" className={cn('fg-setting__icon relative shrink-0', className)} style={tileStyle(`var(--fg-system-${FLUID_SYS[color]}-solid)`)}>
      {Icon ? <Icon size={17} strokeWidth={2} /> : children}
    </span>
  );
  return activity ? <span className="relative shrink-0">{tile}<ActivityMark activity={activity} shape="tile" size={10} corner="-top-1 -right-1" edge="ring-[color:var(--fg-background-grouped-secondary)]" /></span> : tile;
}

/** Hairlines between the group's children; inset past the tile when the lower row has one. */
const SEPARATORS = cn(
  '[&>*]:relative',
  "[&>*+*]:before:pointer-events-none [&>*+*]:before:absolute [&>*+*]:before:top-0 [&>*+*]:before:right-0 [&>*+*]:before:left-4 [&>*+*]:before:z-[1] [&>*+*]:before:h-px [&>*+*]:before:bg-[var(--fg-separator)] [&>*+*]:before:content-['']",
  '[&>*+[data-lead]]:before:left-[56px]',
);

export function List({ children, label, action, footer, className }: { children: ReactNode; label?: string; action?: ReactNode; footer?: ReactNode; className?: string }) {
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

export function Row({ Icon, leading, title, detail: detailProp, value: valueProp, trailing, onClick, href, danger, selected, tint, tile, wrap, chevron, activity }: RowProps) {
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
        leading ?? (tile && !danger ? <IconTile Icon={Icon} color={tile} activity={activity} /> : (
          <span className="fg-setting__icon relative shrink-0" style={tileLook}>
            {Icon && <Icon size={16} strokeWidth={1.75} />}
            <ActivityMark activity={activity} shape="tile" size={10} corner="-top-1 -right-1" edge="ring-[color:var(--fg-background-grouped-secondary)]" />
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
