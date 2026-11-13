/**
 * ContextMenu in the fluid design (D94), same props as ours.
 *
 * Mouse: right-click pours Fluid Goo's glass menu list (`fg-popover fg-list`, liquid highlight)
 * out of the pointer, no dimming, as the package's ContextMenu does. Touch: a long-press (420ms)
 * lifts the item onto a Fluid Goo glass card over the package's dialog scrim and shows the list
 * next to it (iOS). Gestures, layer stack (Back, Escape), focus return and placement are the
 * neural behaviour; Fluid Goo's own ContextMenu is not used because it portals to <body>, takes a
 * single child element and knows no lifted preview.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { useLayer } from '../../lib/layers';
import { usePortalTarget } from '../../lib/surface';
import { FgPortal, usePresence } from './fluidParts';
import { frameOf, pointToLocal, toLocal, type Box } from './geometry';
import { menuKeys, type MenuEntry } from './Menu';
import { MenuItems, menuHeight } from './MenuList';

interface Props {
  items: MenuEntry[];
  children: ReactNode;
  onTap?: () => void;
  className?: string;
  preview?: ReactNode;
  selectable?: boolean;
  disabled?: boolean;
  radius?: number;
  onOpenChange?: (open: boolean) => void;
}

const HOLD_MS = 420;
type At = { rect: Box; at?: { x: number; y: number } };

export function FluidContextMenu({ items, children, onTap, className, preview, selectable, disabled, radius = 16, onOpenChange }: Props) {
  const target = usePortalTarget();
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<At | null>(null);
  const timer = useRef(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const close = () => setOpen(null);
  useLayer(!!open, close);
  const changed = useRef(onOpenChange);
  changed.current = onOpenChange;
  useEffect(() => changed.current?.(!!open), [open]);
  const { mounted, state } = usePresence(!!open, 220);
  const last = useRef<At | null>(null);
  if (open) last.current = open;

  const openAt = (at?: { x: number; y: number }) => {
    if (!ref.current) return;
    fired.current = true;
    haptic('heavy');
    setOpen({ rect: toLocal(ref.current.getBoundingClientRect(), target), at: at && pointToLocal(at.x, at.y, target) });
  };

  if (disabled) return <div className={className} onClick={onTap}>{children}</div>;

  return (
    <>
      <div
        ref={ref}
        className={cn(selectable ? 'touch-noselect' : 'select-none [-webkit-touch-callout:none]', className)}
        // The element the menu opened on keeps an accent ring until it closes (Finder, Fluid Goo).
        style={open?.at ? { outline: '2px solid var(--fg-accent)', outlineOffset: -2, borderRadius: radius } : undefined}
        onPointerDown={(e) => {
          fired.current = false;
          if (e.pointerType === 'mouse') return;
          start.current = { x: e.clientX, y: e.clientY };
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => openAt(), HOLD_MS);
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 8) { window.clearTimeout(timer.current); start.current = null; }
        }}
        onPointerUp={() => { window.clearTimeout(timer.current); start.current = null; }}
        onPointerCancel={() => { window.clearTimeout(timer.current); start.current = null; }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (fired.current) return;
          const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch';
          openAt(touch ? undefined : { x: e.clientX, y: e.clientY });
        }}
        onClickCapture={(e) => { if (fired.current) { e.stopPropagation(); e.preventDefault(); fired.current = false; } }}
        onClick={onTap}
      >
        {children}
      </div>
      {mounted && last.current && (
        <FgPortal target={target}>
          <Overlay state={last.current} phase={state} live={!!open} items={items} onClose={close} target={target} radius={radius}>{preview ?? children}</Overlay>
        </FgPortal>
      )}
    </>
  );
}

function Overlay({ state, phase, live, items, onClose, children, target, radius }: {
  state: At; phase: 'open' | 'closed'; live: boolean; items: MenuEntry[]; onClose: () => void; children: ReactNode; target: HTMLElement; radius: number;
}) {
  const { rect, at } = state;
  const list = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const menu = list.current;
    const f = requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true }));
    const gone = () => closeRef.current();
    window.addEventListener('resize', gone);
    return () => {
      cancelAnimationFrame(f);
      window.removeEventListener('resize', gone);
      const now = document.activeElement;
      if ((!now || now === document.body || menu?.contains(now)) && before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);

  const shown = phase === 'open';
  const { w: vw, h: vh } = frameOf(target);
  const menuH = menuHeight(items, !at) + items.length * 4;
  const menuW = at ? 220 : 240;
  const lift = Math.min(rect.height, vh * 0.4);
  let top = Math.max(60, Math.min(rect.top, vh - lift - menuH - 40));
  const below = top + lift + 10 + menuH < vh - 20;
  if (!below) top = Math.max(60, rect.top);
  const menuTop = at ? Math.min(at.y, vh - menuH - 16) : below ? top + lift + 10 : top - menuH - 10;
  const menuLeft = at ? Math.min(at.x, vw - menuW - 16) : Math.min(Math.max(16, rect.left), vw - menuW - 16);

  return (
    <div className="fixed inset-0" style={{ zIndex: 'var(--z-context)', pointerEvents: live ? undefined : 'none' }} onContextMenu={(e) => e.preventDefault()}>
      <div aria-hidden="true" className="absolute inset-0" onClick={onClose}
        style={at ? undefined : {
          background: 'light-dark(rgb(0 0 0 / .2), rgb(0 0 0 / .6))',
          backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
          opacity: shown ? 1 : 0, transition: 'opacity .24s var(--fg-ease-out)',
        }} />
      {!at && (
        <div aria-hidden="true" className="pointer-events-none absolute overflow-hidden"
          style={{
            left: rect.left, width: rect.width, height: lift, borderRadius: radius,
            top: shown ? top : rect.top, scale: shown ? 1.02 : 1, opacity: live ? 1 : 0,
            transition: 'top var(--fg-duration-goo) var(--fg-ease-goo), scale var(--fg-duration-goo) var(--fg-ease-goo), opacity .16s var(--fg-ease-out)',
          }}>
          <div className="fg-material" style={{ borderRadius: radius, boxShadow: 'inset 0 0 0 1px var(--fg-glass-edge), var(--fg-shadow-xl)' }}>{children}</div>
        </div>
      )}
      <div
        ref={list}
        role="menu"
        data-state={phase}
        onKeyDown={(e) => menuKeys(e, onClose)}
        className="fg-popover fg-list fg-material !min-w-0 !max-h-none"
        style={{ position: 'absolute', top: menuTop, left: menuLeft, width: menuW, zIndex: 1, transformOrigin: below || at ? 'top left' : 'bottom left' }}
      >
        <MenuItems items={items} touch={!at} onChoose={(e) => { onClose(); e.onSelect(); }} />
      </div>
    </div>
  );
}
