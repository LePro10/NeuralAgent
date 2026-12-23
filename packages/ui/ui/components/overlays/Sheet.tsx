/**
 * Sheet: Fluid Goo's Drawer and Dialog, same props as ours.
 *
 *  phone            → Fluid Goo bottom drawer (`fg-drawer--bottom`, grabber, drag down to close)
 *  desktop panel    → Fluid Goo side drawer (`fg-drawer`, right, clear backdrop: the page stays readable)
 *  desktop dialog   → Fluid Goo dialog (`fg-dialog`, centred, dimmed)
 *  size sm/md/lg    → drawer 360/440/600, dialog 340/460/640 (lg widened to 1000 like ours)
 *  glass            → a clearer material (`--fg-translucency`)
 *
 * The package's own Drawer/Dialog portal to <body> and close on Escape themselves, so this renders
 * their markup inside our portal (Surface target) and keeps our layer stack (Escape, Android back),
 * focus trap, keyboard inset and safe areas. Detents: the sheet opens at `snaps[0]`; a flick up
 * moves to the next detent, a drag down to the previous one or closes it. Without snaps it fits its
 * content (Fluid Goo's `auto` size) up to just under the status bar.
 */
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { cn } from '../../lib/cn';
import { useFocusTrap } from '../../lib/focus-trap';
import { haptic } from '../../lib/haptics';
import { useLayer } from '../../lib/layers';
import { useKeyboardInset, useLayoutMode, usePortalTarget, useSurfaceHeight } from '../../lib/surface';
import { FgClose, FgPortal, usePresence } from './fluidParts';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  eyebrow?: string;
  /** Fractions of the surface height; the first is where it opens. Default: fits its content. Presets in `SNAPS`. */
  snaps?: readonly number[];
  children: ReactNode;
  /** Primary action at the top right (a small Button: "Add", "Send"). */
  action?: ReactNode;
  /** Pinned under the content (secondary tools: attach, formatting). */
  footer?: ReactNode;
  /** Desktop width: side panel 340 / 420 / 560px, dialog 380 / 500 / 1000px. */
  size?: 'sm' | 'md' | 'lg';
  /** Desktop form. `panel` (default): a glass panel floating in from the right, the page stays in view.
   *  `dialog`: centred and modal — only for special cases (confirm the irreversible). */
  desktop?: 'panel' | 'dialog';
  /** Translucent glass instead of the solid sheet colour (over photos, maps, video). */
  glass?: boolean;
  /** Hide the round close button (sheets with their own Cancel/Done). */
  hideClose?: boolean;
  /** Extra classes on the content scroller. */
  bodyClassName?: string;
}

type Inner = SheetProps & { boxRef: RefObject<HTMLDivElement | null>; target: HTMLElement; state: 'open' | 'closed' };

export function Sheet(props: SheetProps) {
  const mode = useLayoutMode();
  const target = usePortalTarget();
  const { open, onClose } = props;
  useLayer(open, onClose);
  const boxRef = useRef<HTMLDivElement>(null);
  useFocusTrap(open, boxRef);
  const { mounted, state } = usePresence(open, 380);
  const inner = { ...props, boxRef, target, state };
  // Always a portal; empty while closed.
  return FgPortal({
    target,
    children: mounted && (mode === 'desktop'
      ? props.desktop === 'dialog' ? <Dialog {...inner} /> : <SidePanel {...inner} />
      : <Bottom {...inner} />),
  });
}

function Header({ title, eyebrow, onClose, hideClose, action, grabber, dragProps }: {
  title?: string; eyebrow?: string; onClose: () => void; hideClose?: boolean; action?: ReactNode; grabber?: boolean;
  dragProps?: Record<string, unknown>;
}) {
  if (!title && !eyebrow && hideClose && !action && !grabber) return null;
  return (
    <div className={cn('fg-drawer__header !items-center', grabber && 'is-draggable')} {...dragProps}>
      {grabber && <span className="fg-drawer__grabber" aria-hidden="true" />}
      <div className="fg-drawer__heading">
        {eyebrow && <p className="fg-drawer__description">{eyebrow}</p>}
        {title && <h2 className="fg-drawer__title">{title}</h2>}
      </div>
      {action && <div className="flex shrink-0 items-center" onPointerDown={(e) => e.stopPropagation()}>{action}</div>}
      {!hideClose && <FgClose onClose={onClose} />}
    </div>
  );
}

const glassStyle = (glass?: boolean) => (glass ? ({ ['--fg-translucency' as string]: 0.6 }) : undefined);

/** Phones: Fluid Goo's bottom drawer, floating 8px off the edges, above the keyboard. */
function Bottom({ onClose, title, eyebrow, snaps, children, footer, action, boxRef, target, glass, hideClose, bodyClassName, state }: Inner) {
  const vh = useSurfaceHeight(target);
  const kb = useKeyboardInset(target);
  const [step, setStep] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const cap = 'calc(100% - var(--safe-top) - 16px)';
  const height = snaps ? Math.round(vh * snaps[Math.min(step, snaps.length - 1)]) : undefined;

  // A field under the sheet would otherwise keep focus and the keyboard open.
  useEffect(() => {
    const a = document.activeElement as HTMLElement | null;
    if (a && a !== document.body && !panel.current?.contains(a) && a.matches('input, textarea, [contenteditable="true"]')) a.blur();
  }, []);
  // A focused field scrolls into the visible part of the card.
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let t = 0;
    const onFocus = (e: FocusEvent) => {
      const f = e.target as HTMLElement;
      if (!f.matches?.('input, textarea, select, [contenteditable="true"]')) return;
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const sc = scroll.current;
        if (!sc || !sc.contains(f)) return;
        const a = f.getBoundingClientRect(), b = sc.getBoundingClientRect();
        if (a.bottom > b.bottom - 12) sc.scrollBy({ top: a.bottom - b.bottom + 24, behavior: 'smooth' });
        else if (a.top < b.top + 8) sc.scrollBy({ top: a.top - b.top - 16, behavior: 'smooth' });
      }, 320);
    };
    el.addEventListener('focusin', onFocus);
    return () => { el.removeEventListener('focusin', onFocus); window.clearTimeout(t); };
  }, []);

  // Fluid Goo's drawer drag: the panel follows the finger, a pull up stretches it (rubber band).
  const drag = useRef<{ id: number; y0: number; last: number; t: number; v: number; dy: number } | null>(null);
  const paint = (dy: number) => {
    const el = panel.current;
    if (!el) return;
    if (dy >= 0) { el.style.translate = `0 ${dy}px`; el.style.scale = ''; return; }
    const s = 1 + (60 * (1 - 1 / (-dy / 60 + 1))) / (el.offsetHeight || 1);
    el.style.translate = '';
    el.style.scale = `${1 / Math.sqrt(s)} ${s}`;
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || state === 'closed') return;
    if ((e.target as HTMLElement).closest('button, a, input, textarea, select, [role="button"], [contenteditable]')) return;
    const el = panel.current;
    if (!el) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, y0: e.clientY, last: e.clientY, t: e.timeStamp, v: 0, dy: 0 };
    el.style.transition = 'none';
    el.style.transformOrigin = '50% 100%';
    el.classList.add('is-dragging');
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = d.v * 0.4 + ((e.clientY - d.last) / dt) * 1000 * 0.6;
    d.last = e.clientY; d.t = e.timeStamp;
    d.dy = e.clientY - d.y0;
    paint(d.dy);
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    const el = panel.current;
    if (!d || d.id !== e.pointerId || !el) return;
    drag.current = null;
    el.classList.remove('is-dragging');
    el.style.transition = '';
    el.style.translate = '';
    el.style.scale = '';
    const h = el.offsetHeight || 1;
    const flickDown = d.dy > 24 && d.v > 650;
    if (snaps && step > 0 && (flickDown || d.dy > h * 0.2)) { haptic('tick'); setStep(step - 1); return; }
    if (flickDown || d.dy > h * 0.33) { onClose(); return; }
    if (snaps && step < snaps.length - 1 && (d.v < -500 || d.dy < -48)) { haptic('tick'); setStep(step + 1); }
  };
  const dragProps = { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up };

  return (
    <div className="fg-drawer fg-drawer--bottom" data-state={state}
      style={{ zIndex: 'var(--z-sheet)', paddingBottom: kb ? kb.bottom + 8 : 'max(8px, calc(var(--safe-bottom) - 12px))' }}>
      <div className="fg-drawer__backdrop" aria-hidden="true" onClick={onClose} />
      <div
        ref={(n) => { panel.current = n; boxRef.current = n; }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn('fg-drawer__panel fg-material fg-continuous', !snaps && 'fg-drawer__panel--auto')}
        style={{
          ...glassStyle(glass),
          maxHeight: kb ? `min(${cap}, ${kb.h - 16}px)` : cap,
          ...(height !== undefined ? { height: kb ? Math.min(height, kb.h - 16) : height } : {}),
          ...(snaps && state === 'open' ? { transition: 'opacity .18s var(--fg-ease-out), translate var(--fg-duration-goo) var(--fg-ease-goo), scale var(--fg-duration-goo) var(--fg-ease-goo), height var(--fg-duration-soft) var(--fg-ease-soft)' } : {}),
        }}
      >
        <Header title={title} eyebrow={eyebrow} onClose={onClose} hideClose={hideClose} action={action} grabber dragProps={dragProps} />
        <div ref={scroll} className={cn('fg-drawer__body overscroll-contain !px-4', bodyClassName)}>{children}</div>
        {footer && <div className="fg-drawer__footer !justify-stretch !px-3 !pt-2.5 !pb-3 [&>*]:flex-1">{footer}</div>}
      </div>
    </div>
  );
}

const DRAWER_SIZE = { sm: 'fg-drawer__panel--sm', md: 'fg-drawer__panel--md', lg: 'fg-drawer__panel--lg' } as const;

/** Desktop default: Fluid Goo's side drawer from the right; clicking beside it closes it, nothing dims. */
function SidePanel({ onClose, title, eyebrow, children, footer, action, size = 'md', boxRef, glass, hideClose, bodyClassName, state }: Inner) {
  return (
    <div className="fg-drawer" data-state={state} style={{ zIndex: 'var(--z-sheet)', padding: 8 }}>
      <div className="fg-drawer__backdrop is-clear" aria-hidden="true" onClick={onClose} />
      <div ref={boxRef} role="dialog" aria-label={title} tabIndex={-1} className={cn('fg-drawer__panel fg-material fg-continuous', DRAWER_SIZE[size])} style={glassStyle(glass)}>
        <Header title={title} eyebrow={eyebrow} onClose={onClose} hideClose={hideClose} action={action} />
        <div className={cn('fg-drawer__body', bodyClassName)}>{children}</div>
        {footer && <div className="fg-drawer__footer">{footer}</div>}
      </div>
    </div>
  );
}

const DIALOG_SIZE = { sm: 'fg-dialog__panel--sm', md: undefined, lg: 'fg-dialog__panel--lg !max-w-[1000px]' } as const;

/** `desktop="dialog"`: Fluid Goo's centred dialog over a dimmed page. */
function Dialog({ onClose, title, eyebrow, children, footer, action, size = 'md', boxRef, glass, hideClose, bodyClassName, state }: Inner) {
  return (
    <div className="fg-dialog" data-state={state} style={{ zIndex: 'var(--z-sheet)' }}>
      <div className="fg-dialog__backdrop" aria-hidden="true" onClick={onClose} />
      <div ref={boxRef} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        className={cn('fg-dialog__panel fg-material fg-continuous !max-h-[86%]', DIALOG_SIZE[size])} style={glassStyle(glass)}>
        <Header title={title} eyebrow={eyebrow} onClose={onClose} hideClose={hideClose} action={action} />
        <div className={cn('fg-drawer__body', bodyClassName)}>{children}</div>
        {footer && <div className="fg-drawer__footer">{footer}</div>}
      </div>
    </div>
  );
}
