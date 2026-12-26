/**
 * Menu: Fluid Goo's pull-down (`fg-popover fg-list`), same props as ours.
 *
 * Desktop: the glass list card grows out of the trigger with the package's own open/close
 * transition (`data-state`), placed by our geometry (below, flips above, 12px from the surface
 * edges) inside our portal. Phones: the entries rise as the ActionSheet, as in the neural
 * design. Layer stack, focus return, keyboard (`menuKeys`) and "scroll or resize closes it" are
 * the neural behaviour. Fluid Goo's own `Menu` is not used: it portals to <body>, takes no
 * checked/sections/keepOpen and closes on Escape outside our layer stack.
 */
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { haptic } from '../../lib/haptics';
import { useLayer } from '../../lib/layers';
import { useLayoutMode, usePortalTarget } from '../../lib/surface';
import { frameOf, toLocal, type Box } from './geometry';
import { MenuItems, menuHeight } from './MenuList';
import { ActionSheet } from './ActionSheet';
import { FgPortal, usePresence } from './fluidParts';

export interface MenuEntry {
  label: string;
  /** Unique key when two entries share a label. */
  id?: string;
  /** Shown at the right of the row. */
  Icon?: LucideIcon;
  /** Something richer than an icon, at the left: avatar, colour dot, app icon. */
  glyph?: ReactNode;
  /** Right-aligned hint, or a second line when the row has a glyph. */
  detail?: string;
  /** Keyboard shortcut hint, pointer only ("⌘D"). */
  shortcut?: string;
  /** Radio-style selection; `kind: 'check'` for independent toggles. */
  checked?: boolean;
  kind?: 'radio' | 'check';
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  /** Starts a group with a hairline above. */
  divider?: boolean;
  /** Starts a group with a small label above. */
  section?: string;
  /** Keep the menu open after choosing (multi-select filters). */
  keepOpen?: boolean;
}

/** Arrow keys, Home/End and first letters inside a menu list — like an OS menu. */
export function menuKeys(e: React.KeyboardEvent<HTMLElement>, close: () => void) {
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not([disabled])')];
  if (!items.length) return;
  const i = items.indexOf(document.activeElement as HTMLButtonElement);
  const to = (n: number) => { e.preventDefault(); items[(n + items.length) % items.length]?.focus(); };
  if (e.key === 'ArrowDown') to(i + 1);
  else if (e.key === 'ArrowUp') to(i < 0 ? -1 : i - 1);
  else if (e.key === 'Home' || e.key === 'PageUp') to(0);
  else if (e.key === 'End' || e.key === 'PageDown') to(-1);
  else if (e.key === 'Tab') { e.preventDefault(); close(); }
  else if (e.key.length === 1 && /\S/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
    const k = e.key.toLowerCase();
    for (let n = 1; n <= items.length; n++) {
      const c = items[(i + n) % items.length];
      if (c.textContent?.trim().toLowerCase().startsWith(k)) { to((i + n) % items.length); break; }
    }
  }
}

interface MenuProps {
  trigger: (open: () => void, isOpen: boolean) => ReactNode;
  items: MenuEntry[];
  title?: string;
  align?: 'start' | 'end';
  width?: number;
  block?: boolean;
}

const EDGE = 12;

export function Menu({ trigger, items, title, align = 'end', width = 220, block }: MenuProps) {
  const target = usePortalTarget();
  const phone = useLayoutMode() === 'phone';
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<Box | null>(null);
  const open = () => {
    const el = ref.current?.firstElementChild ?? ref.current;
    if (!el) return;
    haptic('select');
    setAt(toLocal(el.getBoundingClientRect(), target));
  };
  const close = useCallback(() => setAt(null), []);
  const choose = (e: MenuEntry) => { if (!e.keepOpen) close(); haptic('select'); e.onSelect(); };

  return (
    <span ref={ref} className={block ? 'relative flex w-full min-w-0 [&>*]:w-full' : 'relative inline-flex'}>
      {trigger(open, !!at)}
      {phone
        ? <ActionSheet open={!!at} onClose={close} title={title} items={items} onChoose={choose} />
        : <PullDown at={at} align={align} width={width} items={items} title={title} onClose={close} onChoose={choose} target={target} />}
    </span>
  );
}

function PullDown({ at: live, align, width, items, title, onClose, onChoose, target }: {
  at: Box | null; align: 'start' | 'end'; width: number; items: MenuEntry[]; title?: string;
  onClose: () => void; onChoose: (e: MenuEntry) => void; target: HTMLElement;
}) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(!!live, onClose);
  const { mounted, state } = usePresence(!!live, 200);
  // Keep the last place while it closes.
  const last = useRef<Box | null>(null);
  if (live) last.current = live;
  const at = live ?? last.current;

  useEffect(() => {
    if (!live) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const menu = box.current;
    const scroll = (e: Event) => { if (!box.current?.contains(e.target as Node)) onClose(); };
    const f = requestAnimationFrame(() => {
      const el = box.current;
      (el?.querySelector<HTMLElement>('[aria-checked="true"]') ?? el?.querySelector<HTMLElement>('[role^="menuitem"]'))?.focus({ preventScroll: true });
    });
    window.addEventListener('resize', onClose);
    window.addEventListener('scroll', scroll, true);
    return () => {
      cancelAnimationFrame(f);
      window.removeEventListener('resize', onClose); window.removeEventListener('scroll', scroll, true);
      const now = document.activeElement;
      if ((!now || now === document.body || menu?.contains(now)) && before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [live, onClose]);

  if (!mounted || !at) return null;
  const frame = frameOf(target);
  const w = Math.max(200, Math.min(width, frame.w - EDGE * 2));
  const h = menuHeight(items, false) + items.length * 4;
  const left = Math.max(EDGE, Math.min(frame.w - w - EDGE, align === 'end' ? at.right - w : at.left));
  const below = at.bottom + 6 + h < frame.h - EDGE || at.top < h + EDGE + 6;
  const originX = Math.max(14, Math.min(w - 14, at.left + at.width / 2 - left));

  return (
    <FgPortal target={target}>
      {live && <div className="fixed inset-0" style={{ zIndex: 'var(--z-popover)' }} onPointerDown={(e) => { e.preventDefault(); onClose(); }} />}
      <div
        ref={box}
        role="menu"
        aria-label={title}
        data-state={state}
        onKeyDown={(e) => menuKeys(e, onClose)}
        className="fg-popover fg-list fg-material !max-w-none"
        style={{
          zIndex: 'var(--z-popover)',
          left, width: w,
          maxHeight: below ? frame.h - at.bottom - EDGE - 6 : at.top - EDGE - 6,
          ...(below ? { top: at.bottom + 6 } : { top: 'auto', bottom: frame.h - at.top + 6 }),
          transformOrigin: `${originX}px ${below ? '0%' : '100%'}`,
          pointerEvents: live ? undefined : 'none',
        }}
      >
        <MenuItems items={items} touch={false} onChoose={onChoose} />
      </div>
    </FgPortal>
  );
}
