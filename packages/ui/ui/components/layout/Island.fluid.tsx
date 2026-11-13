/**
 * Island and IslandPanel in the fluid design (D94), same props as ours. Fluid Goo's own "island"
 * is a toast variant (`toast.island`), not a header, so both are built from its parts:
 *
 *  Island       → a full-radius `fg-material` glass capsule with the package's rim; back is
 *                 Fluid Goo's chevron symbol; title `--fg-label` subhead, subtitle caption1
 *                 `--fg-label-secondary`; the "another agent needs you" dot in the accent
 *  IslandPanel  → a `fg-material` sheet with continuous 2xl corners (`--fg-translucency` .18, like
 *                 the package's dialog panel) over its dialog scrim, pouring out of the capsule
 *  tone "cv"    → unchanged: the Claude view's warm surface is its own look in both designs
 *
 * Swipe, tap, minimise/hide, layer stack (Back, Escape), focus trap and keeping focus in the
 * panel are the neural behaviour.
 */
import { animate, AnimatePresence, motion, useMotionValue, useTransform } from 'motion/react';
import { ChevronLeftIcon } from 'fluid-goo';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/cn';
import { useFocusTrap } from '../../lib/focus-trap';
import { haptic } from '../../lib/haptics';
import { useLayer } from '../../lib/layers';
import { SPRING } from '../../lib/motion';
import { usePortalTarget } from '../../lib/surface';
import type { IslandTone } from './Island';

const SWIPE = 56;
const CV = 'border-hair border-cv-line bg-cv-surface/90 shadow-cv-pill backdrop-blur-xl backdrop-saturate-150';
const GLASS_RIM: CSSProperties = { boxShadow: 'inset 0 0 0 1px var(--fg-glass-edge), inset 0 0 14px 0 var(--fg-glass-glow), inset 0 -1px 1px 0 var(--fg-glass-lowlight), var(--fg-shadow-lg)' };

export function FluidIsland({ title, subtitle, mark, trailing, onBack, backLabel = 'Back', backDot, onOpen, open, onSwipe, minimised, hidden, tone = 'app', className }: {
  title: ReactNode;
  subtitle?: ReactNode;
  mark?: ReactNode;
  trailing?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  backDot?: boolean;
  onOpen?: () => void;
  open?: boolean;
  onSwipe?: (dir: -1 | 1) => void;
  minimised?: boolean;
  hidden?: boolean;
  tone?: IslandTone;
  className?: string;
}) {
  const dx = useMotionValue(0);
  const titleX = useTransform(dx, (v) => v * 0.35);
  const titleOpacity = useTransform(dx, [-SWIPE * 2, 0, SWIPE * 2], [0.35, 1, 0.35]);
  const g = useRef<{ id: number; x0: number; y0: number; on: boolean; swiped: boolean } | null>(null);
  const suppress = useRef(false);
  const cv = tone === 'cv';
  const ink = cv ? undefined : { color: 'var(--fg-label)' };

  return (
    <motion.div
      className={cn('pointer-events-none absolute inset-x-drop z-[var(--z-island)] flex justify-center', className)}
      initial={false}
      animate={hidden ? { y: -72, opacity: 0, scale: 0.9 } : minimised ? { y: -4, opacity: 1, scale: 0.86 } : { y: 0, opacity: 1, scale: 1 }}
      transition={SPRING.snap}
      style={{ top: 'calc(var(--safe-top, 0px) + 4px)', transformOrigin: '50% 0%' }}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
    >
      <div className={cn('pointer-events-auto relative flex h-island w-full max-w-[560px] items-center rounded-full pr-1', cv ? CV : 'fg-material')} style={cv ? undefined : GLASS_RIM}>
        {onBack ? (
          <button type="button" onClick={onBack} aria-label={`Back to ${backLabel}${backDot ? ' (another agent needs you)' : ''}`}
            className={cn('relative grid h-island w-11 shrink-0 place-items-center rounded-full transition-transform active:scale-90', cv && 'text-cv-text')} style={ink}>
            <ChevronLeftIcon size={20} weight="semibold" />
            {backDot && <i aria-hidden="true" className="activity-pulse absolute top-2 right-1.5 size-2 rounded-full" style={{ background: 'var(--fg-accent)' }} />}
          </button>
        ) : <span className="w-3 shrink-0" />}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open || undefined}
          className="flex h-full min-w-0 flex-1 touch-pan-y items-center gap-2.5 rounded-full pr-1 text-left outline-offset-[-2px]"
          onClick={() => { if (suppress.current) { suppress.current = false; return; } haptic('select'); onOpen?.(); }}
          onPointerDown={(e) => {
            if (!onSwipe || e.button !== 0) return;
            g.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, on: false, swiped: false };
          }}
          onPointerMove={(e) => {
            const s = g.current;
            if (!s || s.id !== e.pointerId) return;
            const x = e.clientX - s.x0, y = e.clientY - s.y0;
            if (!s.on) {
              if (Math.abs(y) > 10 && Math.abs(y) > Math.abs(x)) { g.current = null; return; }
              if (Math.abs(x) < 8) return;
              s.on = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }
            dx.set(x);
            if (!s.swiped && Math.abs(x) > SWIPE) { s.swiped = true; haptic('tick'); }
          }}
          onPointerUp={(e) => {
            const s = g.current;
            g.current = null;
            if (!s || !s.on) return;
            suppress.current = true;
            const x = e.clientX - s.x0;
            animate(dx, 0, SPRING.snap);
            if (Math.abs(x) > SWIPE) onSwipe?.(x < 0 ? 1 : -1);
            window.setTimeout(() => { suppress.current = false; }, 300);
          }}
          onPointerCancel={() => { g.current = null; animate(dx, 0, SPRING.snap); }}
        >
          {mark && <span className="relative grid shrink-0 place-items-center">{mark}</span>}
          <motion.span className="flex min-w-0 flex-1 flex-col justify-center" style={{ x: titleX, opacity: titleOpacity }}>
            <span className={cn('truncate leading-tight', cv && 'text-cv-text')}
              style={{ ...ink, fontSize: 'var(--fg-text-subhead)', fontWeight: 'var(--fg-weight-semibold)', letterSpacing: 'var(--fg-tracking-subhead)' }}>{title}</span>
            {subtitle && (
              <motion.span className={cn('truncate leading-tight', cv && 'text-cv-muted')}
                style={{ ...(cv ? {} : { color: 'var(--fg-label-secondary)' }), fontSize: 'var(--fg-text-caption1)', letterSpacing: 'var(--fg-tracking-caption1)' }}
                initial={false} animate={{ opacity: minimised ? 0 : 1 }} transition={{ duration: 0.16 }}>
                {subtitle}
              </motion.span>
            )}
          </motion.span>
        </button>
        {trailing && <span className="grid h-9 min-w-9 shrink-0 place-items-center">{trailing}</span>}
      </div>
    </motion.div>
  );
}

export function FluidIslandPanel({ open, onClose, label, children, tone = 'app' }: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  tone?: IslandTone;
}) {
  const portal = usePortalTarget();
  const ref = useRef<HTMLDivElement>(null);
  useLayer(open, onClose);
  useFocusTrap(open, ref);
  useEffect(() => {
    if (!open) return;
    const back = (e: FocusEvent) => {
      const el = ref.current, t = e.target;
      if (!el || !(t instanceof Element) || el.contains(t) || t.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]')) return;
      el.focus({ preventScroll: true });
    };
    document.addEventListener('focusin', back);
    return () => document.removeEventListener('focusin', back);
  }, [open]);
  const y = useMotionValue(0);
  const g = useRef<{ id: number; y0: number } | null>(null);
  const cv = tone === 'cv';
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fg-portal">
          <div className="fixed inset-0 z-[var(--z-sheet)]">
            <motion.div aria-hidden="true" className="absolute inset-0" style={{ background: 'light-dark(rgb(0 0 0 / .2), rgb(0 0 0 / .6))' }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.14 } }} onClick={onClose} />
            <motion.div
              ref={ref}
              role="dialog"
              aria-modal="true"
              aria-label={label}
              tabIndex={-1}
              className={cn('!absolute inset-x-drop mx-auto flex max-h-[min(78dvh,640px)] max-w-[560px] flex-col overflow-hidden outline-none',
                cv ? 'rounded-sheet border-hair border-cv-line bg-cv-surface text-cv-text shadow-menu' : 'fg-material fg-continuous')}
              style={{
                top: 'calc(var(--safe-top) + 4px)', y, transformOrigin: '50% 0%',
                ...(cv ? {} : { ...GLASS_RIM, ['--fg-corner-radius' as string]: 'var(--fg-radius-2xl)', ['--fg-translucency' as string]: 0.18, color: 'var(--fg-label)' }),
              }}
              initial={{ opacity: 0, scaleX: 0.5, scaleY: 0.35 }}
              animate={{ opacity: 1, scaleX: 1, scaleY: 1 }}
              exit={{ opacity: 0, scaleX: 0.7, scaleY: 0.5, transition: { duration: 0.14 } }}
              transition={SPRING.pop}
            >
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
              <div
                aria-hidden="true"
                className="grid h-6 shrink-0 touch-none place-items-center"
                onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); g.current = { id: e.pointerId, y0: e.clientY }; }}
                onPointerMove={(e) => { const s = g.current; if (s && s.id === e.pointerId) y.set(Math.min(0, e.clientY - s.y0)); }}
                onPointerUp={(e) => { const s = g.current; g.current = null; if (s && e.clientY - s.y0 < -48) onClose(); else animate(y, 0, SPRING.snap); }}
                onPointerCancel={() => { g.current = null; animate(y, 0, SPRING.snap); }}
              >
                {/* Fluid Goo's grabber: 36 × 5, tertiary label. */}
                <span className="h-[5px] w-9 rounded-full" style={{ background: 'var(--fg-label-tertiary)' }} />
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>,
    portal,
  );
}
