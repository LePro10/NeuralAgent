/**
 * ConfirmButton in the fluid design (D94), same props and states as ours (idle → armed → busy →
 * done, Undo). Fluid Goo has no two-tap button, so it is built from its button classes:
 *
 *  tone danger   idle → `fg-button--tinted` in the danger colour   armed → `fg-button--danger`
 *  tone neutral  idle → `fg-button--soft`                          armed → `fg-button--primary`
 *  done          → `fg-button--soft`                                Undo  → `fg-button--plain`
 *  size sm/md    → `fg-button--sm` / `fg-button--md`
 *
 * The width change and the label swap keep the neural motion (layout spring, rising crossfade);
 * the spinner is Fluid Goo's.
 */
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import { Spinner } from 'fluid-goo';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { SPRING } from '../../lib/motion';

type State = 'idle' | 'armed' | 'busy' | 'done';

const WIDTH = { ...SPRING.snap, damping: 40 };
const DANGER_TINT = { ['--fg-button-bg' as string]: 'color-mix(in oklab, var(--fg-danger) 14%, transparent)', ['--fg-button-fg' as string]: 'var(--fg-danger-text)' };

export function FluidConfirmButton({ label, confirmLabel = 'Tap again to confirm', doneLabel, onConfirm, onUndo, Icon, tone = 'danger', size = 'md', timeout = 3000, className }: {
  label: string;
  confirmLabel?: string;
  doneLabel?: string;
  onConfirm: () => void | Promise<void>;
  onUndo?: () => void;
  Icon?: LucideIcon;
  tone?: 'danger' | 'neutral';
  size?: 'sm' | 'md';
  timeout?: number;
  className?: string;
}) {
  const [state, setState] = useState<State>('idle');
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const later = (ms: number, to: State) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setState(to), ms); };

  const tap = async () => {
    if (state === 'idle') { haptic('tick'); setState('armed'); later(timeout, 'idle'); return; }
    if (state !== 'armed') return;
    window.clearTimeout(timer.current);
    setState('busy');
    try {
      await onConfirm();
      haptic('heavy');
      if (doneLabel) { setState('done'); later(onUndo ? 4000 : 1600, 'idle'); } else setState('idle');
    } catch { haptic('warning'); setState('idle'); }
  };

  const text = state === 'armed' ? confirmLabel : state === 'done' ? doneLabel : label;
  const sz = size === 'sm' ? 'fg-button--sm' : 'fg-button--md';
  const variant = state === 'done' ? 'fg-button--soft'
    : tone === 'danger' ? (state === 'idle' ? 'fg-button--tinted' : 'fg-button--danger')
    : state === 'idle' ? 'fg-button--soft' : 'fg-button--primary';

  return (
    <LayoutGroup>
      <span className={cn('inline-flex items-center gap-1.5', className)}>
        <motion.button
          layout
          type="button"
          onClick={tap}
          disabled={state === 'busy' || state === 'done'}
          aria-live="polite"
          transition={{ layout: WIDTH }}
          style={{ borderRadius: 999, ...(tone === 'danger' && state === 'idle' ? DANGER_TINT : {}) }}
          className={cn('fg-button overflow-hidden whitespace-nowrap', variant, sz)}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={state === 'busy' ? 'busy' : text}
              layout="position"
              className="inline-flex items-center gap-1.5"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ opacity: 0, y: -6, transition: { duration: 0.12 } }}
            >
              {state === 'busy'
                ? <Spinner size="sm" />
                : <>{state === 'idle' && Icon && <Icon size={14} strokeWidth={1.75} />}{text}</>}
            </motion.span>
          </AnimatePresence>
        </motion.button>
        <AnimatePresence>
          {state === 'done' && onUndo && (
            <motion.button
              layout
              key="undo"
              type="button"
              onClick={() => { window.clearTimeout(timer.current); haptic('select'); onUndo(); setState('idle'); }}
              className={cn('fg-button fg-button--plain', sz)}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0, transition: { duration: 0.2, delay: 0.08 } }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
            >
              Undo
            </motion.button>
          )}
        </AnimatePresence>
      </span>
    </LayoutGroup>
  );
}
