/**
 * Tick ring in the fluid design (D94). Fluid Goo has no dial, so it is built from its tokens:
 * 60 round-capped ticks in `--fg-fill-secondary` that light up in `--fg-label` one after another,
 * the last lit one in `--fg-accent`; the readout in Fluid Goo's rounded face with tabular
 * figures, the caption as a footnote in the secondary label colour. Same timing as the neural
 * ring (lights once in view, then follows `value`; reduced motion jumps).
 */
import { useInView } from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { prefersReducedMotion } from '../../lib/motion';

export function FluidTickRing({ value, size = 168, ticks = 60, step = 12, readout, caption, label, className }: {
  value: number; size?: number; ticks?: number; step?: number; readout?: (share: number) => ReactNode; caption?: string; label?: string; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, margin: '-10% 0px' });
  const target = Math.round(Math.max(0, Math.min(1, value)) * ticks);
  const [lit, setLit] = useState(0);
  const litRef = useRef(0);

  useEffect(() => {
    if (!seen) return;
    if (prefersReducedMotion()) { litRef.current = target; setLit(target); return; }
    let raf = 0, last = performance.now(), acc = 0;
    const tick = (t: number) => {
      acc += t - last; last = t;
      while (acc >= step && litRef.current !== target) { acc -= step; litRef.current += litRef.current < target ? 1 : -1; }
      setLit(litRef.current);
      if (litRef.current !== target) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, target, step]);

  const c = size / 2, r1 = size * 0.41, rMinor = size * 0.455, rMajor = size * 0.475;
  const share = lit / ticks;
  return (
    <div ref={ref} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}
      className={cn('relative grid shrink-0 place-items-center', className)} style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0" aria-hidden="true">
        {Array.from({ length: ticks }, (_, i) => {
          const a = (i / ticks) * Math.PI * 2 - Math.PI / 2, r2 = i % 5 === 0 ? rMajor : rMinor;
          const on = i < lit;
          return (
            <line key={i} x1={c + Math.cos(a) * r1} y1={c + Math.sin(a) * r1} x2={c + Math.cos(a) * r2} y2={c + Math.sin(a) * r2}
              strokeWidth={size / 90} strokeLinecap="round"
              style={{ stroke: on ? (i === lit - 1 ? 'var(--fg-accent)' : 'var(--fg-label)') : 'var(--fg-fill-secondary)', transition: 'stroke .25s' }} />
          );
        })}
      </svg>
      <div className="relative text-center">
        <div className="leading-none tabular-nums" style={{ fontFamily: 'var(--fg-font-rounded)', fontWeight: 600, fontSize: size * 0.19, letterSpacing: '-.02em', color: 'var(--fg-label)' }}>
          {readout ? readout(share) : Math.round(share * 100)}
        </div>
        {caption && <div className="mt-1.5" style={{ fontSize: Math.max(10, size * 0.065), color: 'var(--fg-label-secondary)', fontWeight: 600 }}>{caption}</div>}
      </div>
    </div>
  );
}
