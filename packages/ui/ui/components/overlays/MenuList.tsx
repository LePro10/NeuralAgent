/**
 * Menu rows: Fluid Goo's menu list (`fg-list`), same props as ours.
 *
 * Rows are `fg-list__row` (icon leading as in the package, label, detail/shortcut trailing),
 * sections `fg-list__heading`, dividers `fg-list__separator`, destructive rows `is-danger`. The
 * highlight is the package's liquid drop (`fg-list__drop`, moved with `useLiquidEdges`): it
 * follows the pointer and keyboard focus and turns the row's text white, as in Fluid Goo.
 * Rows stay <button role="menuitem…"> so `menuKeys` (arrows, Home/End, letters) works unchanged.
 * Touch rows are 44px.
 */
import { useState, useLayoutEffect, useRef } from 'react';
import { cn } from '../../lib/cn';
import type { MenuEntry } from './Menu';
import { CheckmarkIcon, squashFor, useLiquidEdges } from 'fluid-goo';

/** Approximate height of a list, for placing it above or below its trigger. */
export function menuHeight(items: MenuEntry[], touch: boolean) {
  const rich = items.some((e) => e.glyph && e.detail);
  const rowH = rich ? (touch ? 52 : 40) : touch ? 44 : 30;
  return items.length * rowH + items.filter((e) => e.divider && !e.section).length * 9 + items.filter((e) => e.section).length * 24 + 8;
}

/**
 * Surface of small menus: Fluid Goo's list card (corners, rim, shadow, padding of `fg-list`) on its
 * raised surface colour. No `fg-material`: that class sets `position: relative`, which would beat
 * the callers' `absolute` (Composer, ModelPill), since Fluid Goo's CSS is unlayered.
 */
export const MENU_SURFACE = 'fg-list !min-w-0 bg-[var(--fg-surface-raised)]';

export function MenuItems({ items, touch, onChoose }: {
  items: MenuEntry[];
  touch: boolean;
  onChoose: (e: MenuEntry) => void;
  animate?: boolean;
}) {
  const choices = items.some((e) => e.checked !== undefined);
  const [hot, setHot] = useState<number | null>(null);
  const rows = useRef<(HTMLButtonElement | null)[]>([]);
  const drop = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const edges = useLiquidEdges((start, end, stretch) => {
    const el = drop.current;
    if (!el) return;
    el.style.height = `${end - start}px`;
    el.style.translate = `0 ${start}px`;
    el.style.transform = `scaleX(${squashFor(stretch, 0.08, 0.05)})`;
  });
  useLayoutEffect(() => {
    const el = drop.current;
    const row = hot === null ? null : rows.current[hot];
    if (!el) return;
    el.style.opacity = row ? '1' : '0';
    if (!row) return;
    edges.moveTo(row.offsetTop, row.offsetTop + row.offsetHeight, { immediate: !placed.current });
    placed.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hot]);
  const danger = hot !== null && items[hot]?.destructive;

  return (
    <div className="relative" onPointerLeave={() => setHot(null)}>
      <span ref={drop} aria-hidden="true" className="fg-list__drop !inset-x-0" style={{ opacity: 0, ...(danger ? { background: 'var(--fg-danger)' } : {}) }} />
      {items.map((e, i) => (
        <div key={`${e.id ?? e.label}-${i}`} role="none">
          {e.divider && !e.section && i > 0 && <div className="fg-list__separator" role="separator" />}
          {e.section && <div className={cn('fg-list__heading', i > 0 && 'mt-1')} role="presentation">{e.section}</div>}
          <button
            ref={(n) => { rows.current[i] = n; }}
            type="button"
            disabled={e.disabled}
            role={e.checked === undefined ? 'menuitem' : e.kind === 'check' ? 'menuitemcheckbox' : 'menuitemradio'}
            aria-checked={e.checked}
            onClick={() => onChoose(e)}
            onPointerMove={(ev) => { if (ev.pointerType === 'mouse' && !e.disabled && hot !== i) setHot(i); }}
            onFocus={() => setHot(i)}
            onBlur={() => setHot((h) => (h === i ? null : h))}
            className={cn('fg-list__row w-full border-0 bg-transparent text-left font-[inherit] outline-none',
              touch && '!min-h-11', e.destructive && 'is-danger', e.disabled && 'is-disabled', hot === i && 'is-active')}
          >
            {choices && <span className="grid w-4 shrink-0 place-items-center">{e.checked && <CheckmarkIcon size={13} weight="bold" />}</span>}
            {e.glyph ? <span className="fg-list__icon">{e.glyph}</span> : e.Icon && <span className="fg-list__icon"><e.Icon strokeWidth={1.75} /></span>}
            <span className="fg-list__text">
              <span className="fg-list__label truncate">{e.label}</span>
              {e.detail && e.glyph && <span className="fg-list__description truncate">{e.detail}</span>}
            </span>
            {e.detail && !e.glyph && <span className="fg-list__trailing max-w-[45%] truncate">{e.detail}</span>}
            {!touch && e.shortcut && <kbd className="fg-list__trailing fg-list__kbd">{e.shortcut}</kbd>}
          </button>
        </div>
      ))}
    </div>
  );
}
