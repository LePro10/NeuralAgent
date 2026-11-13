/**
 * The NeuralAgent mark in the fluid design (D94). It stays our brand mark (same geometry, same
 * hop on hover); only its colours come from Fluid Goo's tokens so it reads in light and dark:
 *
 *  ours                               Fluid Goo
 *  stroke white → grey             →  `--fg-label` → `--fg-label-secondary`
 *  white dot, accent glow and ring →  `--fg-label` dot, `--fg-accent` glow, halo and ring
 *
 * The geometry is read from Logo.tsx at render time only (no import cycle at load).
 */
import { useEffect, useId, useRef } from 'react';
import { prefersReducedMotion } from '../../lib/motion';
import { N_DOT, N_PATH } from './Logo';

const HOP: Keyframe[] = [
  { transform: 'none', offset: 0 },
  { transform: 'translateY(6%) scale(1.28, .72)', offset: .14 },
  { transform: 'translateY(-190%) scale(.88, 1.14)', offset: .42 },
  { transform: 'translateY(0) scale(1.32, .68)', offset: .66 },
  { transform: 'translateY(-32%) scale(.96, 1.05)', offset: .8 },
  { transform: 'none', offset: 1 },
];
const RING: Keyframe[] = [
  { opacity: .9, transform: 'scale(.6)' },
  { opacity: 0, transform: 'scale(3.2)' },
];

export function FluidMarkDefs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`ink${id}`} gradientUnits="userSpaceOnUse" x1="36" y1="12" x2="13" y2="40">
        <stop offset="0" style={{ stopColor: 'var(--fg-label)' }} />
        <stop offset="1" style={{ stopColor: 'var(--fg-label-secondary)' }} />
      </linearGradient>
      <radialGradient id={`halo${id}`} cx=".5" cy=".5" r=".5">
        <stop offset="0" style={{ stopColor: 'var(--fg-accent)', stopOpacity: .75 }} />
        <stop offset=".45" style={{ stopColor: 'var(--fg-accent)', stopOpacity: .18 }} />
        <stop offset="1" style={{ stopColor: 'var(--fg-accent)', stopOpacity: 0 }} />
      </radialGradient>
    </defs>
  );
}

export function FluidLogoMark({ size = 24, className = '' }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  const ref = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current, dot = dotRef.current, ring = ringRef.current;
    if (!el || !dot || !ring) return;
    const trigger = el.closest<HTMLElement>('.group') ?? el;
    let hop: Animation | null = null;
    const play = () => {
      if (hop?.playState === 'running' || prefersReducedMotion()) return;
      hop = dot.animate(HOP, { duration: 850, easing: 'cubic-bezier(.3,0,.3,1)' });
      ring.animate(RING, { duration: 700, delay: 520, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' });
    };
    const onFocus = (e: FocusEvent) => { if ((e.target as HTMLElement).matches(':focus-visible')) play(); };
    trigger.addEventListener('pointerenter', play);
    trigger.addEventListener('focusin', onFocus);
    return () => {
      trigger.removeEventListener('pointerenter', play);
      trigger.removeEventListener('focusin', onFocus);
    };
  }, []);

  const box = { left: `${((N_DOT.cx - N_DOT.r) / 48) * 100}%`, top: `${((N_DOT.cy - N_DOT.r) / 48) * 100}%`, width: `${((2 * N_DOT.r) / 48) * 100}%`, height: `${((2 * N_DOT.r) / 48) * 100}%` };
  return (
    <span ref={ref} className={`relative block shrink-0 ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full overflow-visible">
        <FluidMarkDefs id={id} />
        <circle cx={N_DOT.cx} cy={N_DOT.cy} r="10" fill={`url(#halo${id})`} />
        <path d={N_PATH} fill="none" stroke={`url(#ink${id})`} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span ref={ringRef} className="absolute rounded-full opacity-0" style={{ ...box, border: '0.5px solid color-mix(in oklab, var(--fg-accent) 80%, transparent)' }} />
      <span ref={dotRef} className="absolute rounded-full" style={{ ...box, transformOrigin: '50% 100%', background: 'var(--fg-label)', boxShadow: '0 0 6px color-mix(in oklab, var(--fg-accent) 60%, transparent)' }} />
    </span>
  );
}
