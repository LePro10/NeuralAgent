/**
 * Menu in the fluid design (D94): Fluid Goo's pull-down (`fg-popover fg-list`), same props as ours.
 *
 * Desktop: the glass list card grows out of the trigger with the package's own open/close
 * transition (`data-state`), placed by our geometry (below, flips above, 12px from the surface
 * edges) inside our portal. Phones: the entries rise as the (fluid) ActionSheet, as in the neural
 * design. Layer stack, focus return, keyboard (`menuKeys`) and "scroll or resize closes it" are
 * the neural behaviour. Fluid Goo's own `Menu` is not used: it portals to <body>, takes no
 * checked/sections/keepOpen and closes on Escape outside our layer stack.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { haptic } from '../../lib/haptics';
import { useLayer } from '../../lib/layers';
import { useLayoutMode, usePortalTarget } from '../../lib/surface';
import { ActionSheet } from './ActionSheet';
import { FgPortal, usePresence } from './fluidParts';
import { frameOf, toLocal, type Box } from './geometry';
import { menuKeys, type MenuEntry } from './Menu';
import { MenuItems, menuHeight } from './MenuList';

import type { ReactNode } from 'react';

/** Same props as the neural Menu (see Menu.tsx). */
interface MenuProps {
  trigger: (open: () => void, isOpen: boolean) => ReactNode;
  items: MenuEntry[];
  title?: string;
  align?: 'start' | 'end';
  width?: number;
  block?: boolean;
}

const EDGE = 12;

export function FluidMenu({ trigger, items, title, align = 'end', width = 220, block }: MenuProps) {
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
