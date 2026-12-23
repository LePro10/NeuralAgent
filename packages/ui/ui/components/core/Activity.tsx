/**
 * ActivityMark. Fluid Goo has no activity mark, so it is built from
 * its tokens: the working ring is a light in `--fg-accent` running round a faint accent rim
 * (still with reduced motion), the dots are Fluid Goo's accent / orange / danger, and `waiting`
 * breathes like Fluid Goo's pulsing badge dot.
 */
import { cn } from '../../lib/cn';
import type { CSSProperties } from 'react';

export type Activity = 'working' | 'waiting' | 'done' | 'error';

export const ACTIVITY_LABEL: Record<Activity, string> = {
  working: 'Working',
  waiting: 'Needs input',
  done: 'Finished',
  error: 'Error',
};

/** Which one wins when several agents disagree: you are needed > broke > busy > finished. */
export const ACTIVITY_RANK: Activity[] = ['waiting', 'error', 'working', 'done'];
export function topActivity(list: (Activity | null | undefined)[]): Activity | undefined {
  return ACTIVITY_RANK.find((a) => list.includes(a));
}

const DOT: Record<Exclude<Activity, 'working'>, string> = {
  waiting: 'var(--fg-accent)',
  done: 'var(--fg-system-orange)',
  error: 'var(--fg-danger)',
};

const RING: CSSProperties = {
  padding: 2,
  background: 'color-mix(in srgb, var(--fg-accent) 26%, transparent)',
  WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  WebkitMaskComposite: 'xor',
  mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
  maskComposite: 'exclude',
};

export function ActivityMark({ activity, shape = 'round', edge = 'ring-bg', size = 8, corner = '-top-0.5 -right-1', className }: {
  activity?: Activity | null; shape?: 'round' | 'tile'; edge?: string; size?: number; corner?: string; className?: string;
}) {
  if (!activity) return null;
  if (activity === 'working') {
    return (
      <i aria-hidden="true" className={cn('pointer-events-none absolute overflow-hidden', className)}
        style={{ ...RING, inset: shape === 'tile' ? -3.5 : -5, borderRadius: shape === 'tile' ? 10 : 999 }}>
        <i className="absolute -inset-[60%] animate-spin motion-reduce:hidden"
          style={{ animationDuration: '1.5s', background: 'conic-gradient(from 0deg, transparent 0 50%, color-mix(in srgb, var(--fg-accent) 40%, transparent) 70%, var(--fg-accent) 90%, color-mix(in srgb, var(--fg-accent) 40%, white) 97%, transparent 100%)' }} />
      </i>
    );
  }
  return (
    <i aria-hidden="true" className={cn('absolute rounded-full ring-2', corner, edge, className)} style={{ width: size, height: size, background: DOT[activity] }}>
      {activity === 'waiting' && <i className="absolute inset-0 animate-ping rounded-full motion-reduce:hidden" style={{ background: 'inherit', animationDuration: '1.6s' }} />}
    </i>
  );
}
