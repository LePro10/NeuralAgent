/**
 * ActionSheet and ActionRows in the fluid design (D94). Fluid Goo has no action sheet, so this is
 * built from its parts: two glass cards (`fg-material`, continuous corners `--fg-radius-2xl`), the
 * choice card and Cancel, rising on the goo curve over Fluid Goo's dialog scrim. Rows follow the
 * package's list rows: 56px, a leading symbol tile (`fg-list__icon`), label + detail, a check for
 * the chosen entry (Fluid Goo's checkmark), destructive rows in `--fg-danger-text`.
 * Layer stack (Back, Escape), focus trap, safe area and `menuKeys` are the neural behaviour.
 */
import { CheckmarkIcon } from 'fluid-goo';
import { useRef, type CSSProperties } from 'react';
import { cn } from '../../lib/cn';
import { useFocusTrap } from '../../lib/focus-trap';
import { haptic } from '../../lib/haptics';
import { useLayer } from '../../lib/layers';
import { usePortalTarget } from '../../lib/surface';
import { FgPortal, usePresence } from './fluidParts';
import { menuKeys, type MenuEntry } from './Menu';

const CARD = 'fg-material fg-continuous overflow-hidden';
/** Fluid Goo's sheet material: 2xl corners, a little denser glass, the dialog rim and shadow. */
const CARD_STYLE = {
  ['--fg-corner-radius' as string]: 'var(--fg-radius-2xl)',
  ['--fg-translucency' as string]: 0.2,
  boxShadow: 'inset 0 0 0 1px var(--fg-glass-edge), inset 0 0 14px 0 var(--fg-glass-glow), var(--fg-shadow-xl)',
} as CSSProperties;

export function FluidActionSheet({ open, onClose, title, message, items, onChoose, cancelLabel = 'Cancel' }: {
  open: boolean;
  onClose: () => void;
  title?: string;
  message?: string;
  items: MenuEntry[];
  onChoose?: (e: MenuEntry) => void;
  cancelLabel?: string;
}) {
  const target = usePortalTarget();
  const box = useRef<HTMLDivElement>(null);
  useLayer(open, onClose);
  useFocusTrap(open, box);
  const { mounted, state } = usePresence(open, 320);
  if (!mounted) return FgPortal({ target, children: null });
  const choose = onChoose ?? ((e: MenuEntry) => { if (!e.keepOpen) onClose(); haptic('select'); e.onSelect(); });
  const shown = state === 'open';
  return FgPortal({
    target,
    children: (
      <div className="fixed inset-0" style={{ zIndex: 'var(--z-popover)' }}>
        <div aria-hidden="true" className="absolute inset-0" onClick={onClose}
          style={{ background: 'light-dark(rgb(0 0 0 / .2), rgb(0 0 0 / .6))', opacity: shown ? 1 : 0, transition: 'opacity .28s var(--fg-ease-out)' }} />
        <div
          ref={box}
          className="absolute inset-x-2 flex flex-col gap-2 outline-none"
          style={{
            bottom: 'max(8px, var(--safe-bottom))',
            maxHeight: 'calc(100% - var(--safe-top) - 24px)',
            translate: shown ? '0 0' : '0 calc(100% + 24px)',
            transition: shown ? 'translate var(--fg-duration-goo) var(--fg-ease-goo)' : 'translate .26s cubic-bezier(.4,0,.2,1)',
          }}
        >
          <div role="menu" aria-label={title} onKeyDown={(e) => menuKeys(e, onClose)} className={cn(CARD, 'flex min-h-0 flex-col')} style={CARD_STYLE}>
            {(title || message) && (
              <div className="shrink-0 px-5 py-3 text-center" style={{ boxShadow: '0 1px 0 0 var(--fg-separator)' }}>
                {title && <div style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-footnote)', fontWeight: 'var(--fg-weight-semibold)' }}>{title}</div>}
                {message && <div className="mt-0.5" style={{ color: 'var(--fg-label-tertiary)', fontSize: 'var(--fg-text-footnote)' }}>{message}</div>}
              </div>
            )}
            <div className="min-h-0 overflow-y-auto overscroll-contain">
              <FluidActionRows items={items} onChoose={choose} />
            </div>
          </div>
          <button type="button" onClick={onClose} className={cn(CARD, 'h-14 shrink-0 border-0 outline-none active:scale-[.98]')}
            style={{ ...CARD_STYLE, color: 'var(--fg-accent)', fontSize: 'var(--fg-text-headline)', fontWeight: 'var(--fg-weight-semibold)', transition: 'scale var(--fg-duration-goo) var(--fg-ease-goo)' }}>
            {cancelLabel}
          </button>
        </div>
      </div>
    ),
  });
}

export function FluidActionRows({ items, onChoose }: { items: MenuEntry[]; onChoose: (e: MenuEntry) => void }) {
  const choices = items.some((e) => e.checked !== undefined);
  return (
    <div>
      {items.map((e, i) => (
        <div key={`${e.id ?? e.label}-${i}`} role="none">
          {e.divider && i > 0 && <div className="h-1.5" style={{ background: 'var(--fg-fill-quaternary)' }} />}
          {e.section && <div className="fg-list__heading !px-5">{e.section}</div>}
          <button
            type="button"
            disabled={e.disabled}
            role={e.checked === undefined ? 'menuitem' : e.kind === 'check' ? 'menuitemcheckbox' : 'menuitemradio'}
            aria-checked={e.checked}
            onClick={() => onChoose(e)}
            className="flex min-h-14 w-full items-center gap-3.5 border-0 bg-transparent px-5 py-2 text-left outline-none transition-colors duration-100 hover:bg-[var(--fg-fill-quaternary)] focus-visible:bg-[var(--fg-fill-tertiary)] active:bg-[var(--fg-fill-tertiary)] disabled:opacity-40"
            style={{ color: e.destructive ? 'var(--fg-danger-text)' : 'var(--fg-label)', boxShadow: i > 0 && !e.divider && !e.section ? 'inset 0 .5px 0 0 var(--fg-separator)' : undefined }}
          >
            {(e.glyph || e.Icon) && (
              <span className="grid size-[30px] shrink-0 place-items-center rounded-lg [&_svg]:size-[17px]"
                style={{ background: 'var(--fg-fill-tertiary)', color: e.destructive ? 'var(--fg-danger-text)' : 'var(--fg-accent)' }}>
                {e.glyph ?? (e.Icon && <e.Icon strokeWidth={1.75} />)}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block truncate" style={{ fontSize: 'var(--fg-text-body)' }}>{e.label}</span>
              {e.detail && <span className="block truncate" style={{ fontSize: 'var(--fg-text-footnote)', color: 'var(--fg-label-secondary)' }}>{e.detail}</span>}
            </span>
            {choices && <span className="grid w-5 shrink-0 place-items-center" style={{ color: 'var(--fg-accent)' }}>{e.checked && <CheckmarkIcon size={17} weight="bold" />}</span>}
          </button>
        </div>
      ))}
    </div>
  );
}
