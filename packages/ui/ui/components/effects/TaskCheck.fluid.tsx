/**
 * TaskCheck in the fluid design (D94). Fluid Goo's Checkbox has no strike-through, so this keeps
 * our three-step "done" (fill, tick, strike) and takes Fluid Goo's colours and type:
 *
 *  ours                         Fluid Goo
 *  ring white 26%            →  `--fg-separator-strong`
 *  fill (default the place)  →  `--fg-accent` (or `color`), tick in `--fg-on-accent`
 *  text bright → dim         →  `--fg-label` → `--fg-label-secondary`, body / footnote sizes
 *  row hover / press         →  `--fg-fill-quaternary` / `--fg-fill-tertiary`, `--fg-radius-md`
 */
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { EASE } from '../../lib/motion';
import type { TaskCheckProps } from './TaskCheck';

export function FluidTaskCheck({ done, onChange, children, detail, color = 'var(--fg-accent)', className }: TaskCheckProps) {
  const reduce = useReducedMotion();
  const t = (duration: number, delay: number) => (reduce || !done ? { duration: reduce ? 0 : 0.12 } : { duration, delay, ease: EASE.outSoft });
  return (
    <button type="button" role="checkbox" aria-checked={done} onClick={() => { haptic(done ? 'tick' : 'success'); onChange(!done); }}
      className={cn('flex min-h-11 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[var(--fg-fill-quaternary)] active:bg-[var(--fg-fill-tertiary)]', className)}
      style={{ borderRadius: 'var(--fg-radius-md)' }}>
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 overflow-visible" aria-hidden="true">
        <circle cx="12" cy="12" r="10" fill="none" stroke="var(--fg-separator-strong)" strokeWidth="1.4" />
        <motion.circle cx="12" cy="12" r="10.6" style={{ fill: color, transformOrigin: '12px 12px' }} initial={false}
          animate={{ opacity: done ? 1 : 0, scale: done ? 1 : 0.55 }} transition={t(0.16, 0)} />
        <motion.path d="M7.4 12.4l3.1 3.1 6.1-6.6" fill="none" stroke="var(--fg-on-accent)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
          initial={false} animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }} transition={t(0.24, 0.12)} />
      </svg>
      <span className="min-w-0 flex-1">
        <span className="relative inline-block max-w-full">
          <motion.span className="block truncate" style={{ fontSize: 'var(--fg-text-body)' }} initial={false} animate={{ color: done ? 'var(--fg-label-secondary)' : 'var(--fg-label)' }} transition={t(0.26, 0.26)}>{children}</motion.span>
          <motion.i aria-hidden="true" className="absolute top-[54%] -right-0.5 -left-0.5 h-px origin-left" style={{ background: 'var(--fg-label-secondary)' }} initial={false}
            animate={{ scaleX: done ? 1 : 0 }} transition={t(0.26, 0.26)} />
        </span>
        {detail && <span className="mt-px block truncate" style={{ fontSize: 'var(--fg-text-footnote)', color: 'var(--fg-label-tertiary)' }}>{detail}</span>}
      </span>
    </button>
  );
}
