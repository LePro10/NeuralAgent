/**
 * The Dock (phone tab bar) in the fluid design (D94), same props as ours. Fluid Goo has no tab bar,
 * so this is its floating glass tab bar built from the package's parts:
 *
 *  capsule    → `fg-material`, full radius, the package's glass rim and shadow
 *  selection  → a liquid drop moved by `useLiquidEdges` (lead on goo, tail drags; squashed with
 *               `squashFor`), filled `--fg-fill-tertiary` like NavList's neutral selection
 *  tabs       → 24px symbol + caption2 label; active in the accent (or the place's signal),
 *               the rest `--fg-label-secondary`
 *  marks      → activity ring/dot (core/Activity), count capsule in system red, red dot
 *
 * `minimised`, `hidden`, keyboard arrows, `--dock-h` and the 44px+ targets are the neural behaviour.
 */
import { motion } from 'motion/react';
import { squashFor, useLiquidEdges } from 'fluid-goo';
import { useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { prefersReducedMotion, SPRING } from '../../lib/motion';
import { ACTIVITY_LABEL, ActivityMark } from '../core/Activity';
import { signalOf, type TabItem } from './Dock';

const PAD = 5;

const describe = (t: TabItem) =>
  [t.count ? `${t.count} new` : '', t.activity ? ACTIVITY_LABEL[t.activity] : typeof t.badge === 'string' ? t.badge : ''].filter(Boolean).join(', ') || undefined;

export function FluidDock<T extends string>({ items, value, onChange, minimised = false, hidden = false, floating = true, className }: {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  minimised?: boolean;
  hidden?: boolean;
  floating?: boolean;
  className?: string;
}) {
  const n = items.length;
  const index = Math.max(0, items.findIndex((t) => t.id === value));
  const row = useRef<HTMLDivElement>(null);
  const drop = useRef<HTMLSpanElement>(null);
  const [cell, setCell] = useState(0);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCell((el.clientWidth - PAD * 2) / n));
    ro.observe(el);
    return () => ro.disconnect();
  }, [n]);

  const edges = useLiquidEdges((start, end, stretch) => {
    const el = drop.current;
    if (!el) return;
    el.style.width = `${Math.max(0, end - start)}px`;
    el.style.translate = `${start}px 0`;
    el.style.transform = `scaleY(${squashFor(stretch, 0.1, 0.07)})`;
  });
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (!cell) return;
    edges.moveTo(PAD + index * cell, PAD + (index + 1) * cell, { immediate: !placed.current || prefersReducedMotion() });
    placed.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, cell]);

  const pick = (i: number) => {
    haptic('select');
    onChange(items[i]!.id);
  };

  return (
    <motion.nav
      aria-label="Main"
      className={cn(floating ? 'absolute inset-x-0 bottom-0' : 'relative', 'pointer-events-none z-[var(--z-tabbar)] px-drop', className)}
      style={{ paddingBottom: 'max(8px, var(--safe-bottom))' }}
      initial={false}
      animate={{ y: hidden ? 'calc(100% + 24px)' : 0, opacity: hidden ? 0 : 1 }}
      transition={SPRING.sheet}
      aria-hidden={hidden || undefined}
      inert={hidden || undefined}
    >
      <motion.div
        className="fg-material pointer-events-auto relative mx-auto overflow-hidden rounded-full"
        style={{ boxShadow: 'inset 0 0 0 1px var(--fg-glass-edge), inset 0 0 14px 0 var(--fg-glass-glow), inset 0 -1px 1px 0 var(--fg-glass-lowlight), var(--fg-shadow-lg)' }}
        initial={false}
        animate={{ height: minimised ? 'var(--spacing-dock-min)' : 'var(--spacing-dock)', maxWidth: minimised ? 300 : 440 }}
        transition={SPRING.sheet}
      >
        <div
          ref={row}
          role="tablist"
          aria-orientation="horizontal"
          className="relative flex h-full select-none"
          style={{ padding: PAD }}
          onKeyDown={(e) => {
            const go = (i: number) => { e.preventDefault(); pick(i); requestAnimationFrame(() => row.current?.querySelectorAll<HTMLElement>('[role="tab"]')[i]?.focus()); };
            if (e.key === 'ArrowRight' && index < n - 1) go(index + 1);
            else if (e.key === 'ArrowLeft' && index > 0) go(index - 1);
            else if (e.key === 'Home') go(0);
            else if (e.key === 'End') go(n - 1);
          }}
        >
          <span ref={drop} aria-hidden="true" className="pointer-events-none absolute left-0 rounded-full"
            style={{ top: PAD, bottom: PAD, width: 0, background: 'var(--fg-fill-tertiary)', opacity: cell ? 1 : 0 }} />
          {items.map((t, i) => (
            <Tab key={t.id} item={t} active={i === index} minimised={minimised} onPick={() => pick(i)} />
          ))}
        </div>
      </motion.div>
    </motion.nav>
  );
}

function Tab({ item, active, minimised, onPick }: { item: TabItem; active: boolean; minimised: boolean; onPick: () => void }) {
  const { Icon, label, badge, count, activity } = item;
  const signal = signalOf(item);
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      aria-label={label}
      aria-description={describe(item)}
      tabIndex={active ? 0 : -1}
      onClick={onPick}
      className="relative z-10 flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full outline-none transition-[color,scale] duration-200 active:scale-[.92] focus-visible:shadow-[var(--fg-focus-ring)]"
      style={{ color: active ? (signal ? `var(--color-signal-${signal})` : 'var(--fg-accent)') : 'var(--fg-label-secondary)' }}
    >
      <span className="relative">
        <Icon size={minimised ? 22 : 24} strokeWidth={active ? 1.9 : 1.65} />
        {activity && !count ? (
          <ActivityMark activity={activity} edge="ring-popover" />
        ) : count ? (
          <i aria-hidden="true" className="absolute -top-1.5 left-1/2 ml-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full px-1 not-italic tabular-nums"
            style={{ background: 'var(--fg-system-red)', color: '#fff', fontSize: 'var(--fg-text-caption2)', fontWeight: 'var(--fg-weight-semibold)', lineHeight: 1 }}>
            {count > 99 ? '99+' : count}
          </i>
        ) : (
          badge && <i aria-hidden="true" className="absolute -top-0.5 -right-1 size-2 rounded-full" style={{ background: 'var(--fg-system-red)' }} />
        )}
      </span>
      <motion.span
        className="overflow-hidden whitespace-nowrap"
        style={{ fontSize: 'var(--fg-text-caption2)', fontWeight: active ? 'var(--fg-weight-semibold)' : 'var(--fg-weight-medium)', letterSpacing: 'var(--fg-tracking-caption2)', lineHeight: 1.2 }}
        initial={false}
        animate={{ opacity: minimised ? 0 : 1, height: minimised ? 0 : 'auto' }}
        transition={SPRING.sheet}
        aria-hidden="true"
      >
        {label}
      </motion.span>
    </button>
  );
}
