/**
 * ConnectionPill in the fluid design (D94): a Fluid Goo `Glass` capsule with its activity
 * `Spinner`, dropping in under the status bar on the same spring as the neural one.
 */
import { Glass as GooGlass, Spinner as GooSpinner } from 'fluid-goo';
import { AnimatePresence, motion } from 'motion/react';
import { SPRING } from '../../lib/motion';

export function FluidConnectionPill({ show, label = 'Reconnecting…' }: { show: boolean; label?: string }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="conn"
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-x-0 z-[var(--z-toast)] flex justify-center"
          style={{ top: 'calc(var(--safe-top) + 6px)' }}
          initial={{ opacity: 0, y: -16, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10, scale: 0.94, transition: { duration: 0.2 } }}
          transition={SPRING.pop}
        >
          <GooGlass radius="full" className="flex h-8 items-center gap-2"
            style={{ padding: '0 14px 0 12px', color: 'var(--fg-label)', fontSize: 'var(--fg-text-footnote)' }}>
            <GooSpinner size="sm" aria-hidden />
            {label}
          </GooGlass>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
