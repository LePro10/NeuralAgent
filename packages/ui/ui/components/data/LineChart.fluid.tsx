/**
 * Line chart and Sparkline in the fluid design (D94).
 *
 *  LineChart → Fluid Goo's line-chart parts: the smooth monotone line (`smoothPath`, never
 *              overshoots the data) in `--fg-chart-color`, its liquid gradient underneath, the
 *              dashed secondary series (`fg-line-chart__compare`), the crosshair and the point
 *              with its halo. Built from the parts rather than Fluid Goo's `LineChart` because ours
 *              scrubs with the headline above, skips gaps (null), shades a target band and spreads
 *              sparse axis labels. Band in Fluid Goo's success colour.
 *  Sparkline → Fluid Goo `Sparkline` (smooth, the line draws in, last point marked), in a box of
 *              our width and height; `area` stays off unless asked, as ours.
 *
 * Default colour: Fluid Goo's accent; a caller colour is kept.
 */
import { Sparkline as GooSparkline, smoothPath } from 'fluid-goo';
import { motion } from 'motion/react';
import { useId, useMemo, type CSSProperties } from 'react';
import { cn } from '../../lib/cn';
import { num, useScrub } from './scrub';

export function FluidLineChart({ points, labels, title, format = (v) => (v === null ? '–' : num(v)), color, band, secondary, area = true, height = 160, className }: {
  points: (number | null)[]; labels: string[]; title?: (i: number) => string; format?: (v: number | null, i: number) => string; color?: string;
  band?: [number, number]; secondary?: (number | null)[]; area?: boolean; height?: number; className?: string;
}) {
  const gid = useId().replace(/:/g, '');
  const all = [...points, ...(secondary ?? []), ...(band ?? [])].filter((v): v is number => v !== null);
  const min = all.length ? Math.min(...all) : 0, max = all.length ? Math.max(...all) : 1;
  const pad = (max - min) * 0.12 || 1;
  const lo = min - pad, hi = max + pad;
  const n = points.length;
  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - ((v - lo) / (hi - lo)) * 100;
  /** One smooth path per run without gaps. */
  const path = (row: (number | null)[]) => {
    const runs: [number, number][][] = [[]];
    row.forEach((v, i) => { if (v === null) { if (runs.at(-1)!.length) runs.push([]); } else runs.at(-1)!.push([x(i), y(v)]); });
    return runs.filter((r) => r.length).map((r) => (r.length === 1 ? `M${r[0][0]},${r[0][1]}h0` : smoothPath(r))).join('');
  };
  const lastIdx = useMemo(() => { for (let i = n - 1; i >= 0; i--) if (points[i] !== null) return i; return n - 1; }, [points, n]);
  const firstIdx = points.findIndex((v) => v !== null);
  const { active, handlers } = useScrub(n, true);
  const i = active ?? lastIdx;
  const v = points[i] ?? null;
  const line = path(points);
  const scope = (color ? { ['--fg-chart-color' as string]: color } : {}) as CSSProperties;
  return (
    <div className={cn('fg-chart fg-line-chart', className)} style={{ ...scope, gap: 0 }}>
      <div className="fg-stat__value fg-number" style={{ fontSize: 'var(--fg-text-title2)' }}>{format(v, i)}</div>
      {title && <div className="mt-0.5" style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-footnote)' }}>{title(i)}</div>}
      <div data-no-swipe className="relative mt-4 touch-pan-y select-none" style={{ height }} {...handlers}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <defs>
            <linearGradient id={`fla${gid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="var(--fg-chart-color)" stopOpacity="0.32" />
              <stop offset="1" stopColor="var(--fg-chart-color)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {band && <rect x="0" width="100" y={y(band[1])} height={Math.max(0, y(band[0]) - y(band[1]))} style={{ fill: 'color-mix(in oklab, var(--fg-success) 10%, transparent)' }} />}
          {band && band.map((b) => <line key={b} x1="0" x2="100" y1={y(b)} y2={y(b)} style={{ stroke: 'color-mix(in oklab, var(--fg-success) 45%, transparent)' }} strokeDasharray="4 5" vectorEffect="non-scaling-stroke" strokeWidth="1" />)}
          {secondary && <path d={path(secondary)} className="fg-line-chart__compare" vectorEffect="non-scaling-stroke" />}
          {area && firstIdx >= 0 && !points.includes(null) && (
            <motion.path d={`${line}L${x(lastIdx)},100L${x(firstIdx)},100Z`} fill={`url(#fla${gid})`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.4 }} />
          )}
          <motion.path d={line} className="fg-line-chart__line" vectorEffect="non-scaling-stroke"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
          <line x1={x(i)} x2={x(i)} y1="0" y2="100" className="fg-line-chart__crosshair" vectorEffect="non-scaling-stroke" />
        </svg>
        {v !== null && (
          <span className="pointer-events-none absolute grid size-4 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full transition-[left,top] duration-150"
            style={{ left: `${x(i)}%`, top: `${y(v)}%`, background: 'color-mix(in oklab, var(--fg-chart-color) 22%, transparent)' }}>
            <i className="block size-2 rounded-full" style={{ background: 'var(--fg-chart-color)', boxShadow: '0 0 0 2px var(--fg-surface)' }} />
          </span>
        )}
      </div>
      <div className="fg-chart__axis mt-2 flex justify-between">{labels.map((l, k) => <span key={k}>{l}</span>)}</div>
    </div>
  );
}

export function FluidSparkline({ values, width = 88, height = 28, color, area, className }: { values: number[]; width?: number; height?: number; color?: string; area?: boolean; className?: string }) {
  if (values.length < 2) return <span className={cn('block', className)} style={{ width, height }} />;
  return (
    <span className={cn('block shrink-0', className)} style={{ width }} aria-hidden="true">
      <GooSparkline data={values} height={height} color={color} area={!!area} />
    </span>
  );
}
