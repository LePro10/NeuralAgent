/**
 * Bar chart in the fluid design (D94), from Fluid Goo's bar-chart parts: `fg-chart`,
 * `fg-bar-chart__bars/__slot/__bar` (rounded liquid bars fading toward the baseline, rising on
 * the goo curve one after another, the others dimming while one is shown) and the axis labels.
 *
 * Built from the parts rather than Fluid Goo's `BarChart` because ours scrubs (finger or
 * pointer, tap pins), keeps the headline above (value of the shown bar, its title line), stacks
 * series, draws future bars as ghosts, a dashed average and an `action` slot; Fluid Goo's chart
 * has a tooltip, a y grid and one series. The headline is set like Fluid Goo's stat value.
 *
 * Colours: one series in `--fg-chart-color` (Fluid Goo's accent); stacked series keep their
 * colours, or take Fluid Goo's chart palette (`--fg-chart-1…8`), and get the Fluid legend.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { FluidLegend } from './Legend.fluid';
import type { Series } from './Legend';
import { num, useScrub } from './scrub';

const palette = (s: number) => `var(--fg-chart-${(s % 8) + 1})`;

export function FluidBarChart({ values, labels, title, series, unit = '', format = num, highlight, future = Infinity, average = true, height = 140, action, className }: {
  values: number[] | number[][]; labels: string[]; title?: (i: number) => string; series?: Series[]; unit?: string; format?: (v: number) => string;
  highlight?: number; future?: number; average?: boolean; height?: number; action?: (i: number) => ReactNode; className?: string;
}) {
  const rows: number[][] = values.map((v) => (Array.isArray(v) ? v : [v]));
  const n = rows.length;
  const sums = rows.map((r) => r.reduce((a, b) => a + b, 0));
  const max = Math.max(1, ...sums);
  const past = sums.filter((_, i) => i < future);
  const avg = past.filter(Boolean).length ? past.reduce((a, b) => a + b, 0) / past.filter(Boolean).length : 0;
  const { active, handlers } = useScrub(n);
  const i = Math.max(0, Math.min(n - 1, active ?? highlight ?? Math.min(n, future) - 1));
  const stacked = rows.some((r) => r.length > 1) || (series?.length ?? 0) > 1;
  const colorOf = (s: number) => series?.[s]?.color ?? palette(s);
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => setGrown(true)));
    return () => cancelAnimationFrame(raf);
  }, []);
  const gap: CSSProperties = n > 40 ? { gap: 1 } : {};

  return (
    <div className={cn('fg-chart fg-bar-chart', active !== null && 'has-active', className)} style={{ gap: 0 }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="fg-stat__figure" style={{ marginTop: 0 }}>
            <span className="fg-stat__value fg-number" style={{ fontSize: 'var(--fg-text-title1)' }}>{i >= future ? '–' : format(sums[i] ?? 0)}</span>
            {unit && <span className="fg-stat__unit">{unit}</span>}
          </div>
          {title && (
            <div className="mt-0.5 truncate" style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-footnote)' }}>
              {title(i)}{stacked && series && (sums[i] ?? 0) > 0 && <span> · {series.map((s, k) => `${s.name} ${format(rows[i][k] ?? 0)}`).join(' · ')}</span>}
            </div>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          {average && avg > 0 && (
            <span className="flex items-center gap-1.5" style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-caption1)' }}>
              <i className="w-3.5 border-t border-dashed" style={{ borderColor: 'var(--fg-label-tertiary)' }} />
              avg {format(sums.every(Number.isInteger) ? Math.round(avg) : Math.round(avg * 10) / 10)}
            </span>
          )}
          {action?.(i)}
        </div>
      </div>
      <div className="fg-chart__plot mt-4" style={{ height }}>
        <div data-no-swipe className="fg-bar-chart__bars touch-pan-y select-none" style={gap} {...handlers}>
          {average && avg > 0 && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t border-dashed" style={{ bottom: `${(avg / max) * 100}%`, borderColor: 'var(--fg-separator-strong)' }} />}
          {rows.map((r, k) => {
            const ahead = k >= future;
            const h = `${grown ? Math.max(sums[k] ? 3 : 1.5, (sums[k] / max) * 100) : 0}%`;
            const delay = { ['--fg-bar-delay' as string]: `${k * Math.min(28, 350 / n)}ms` } as CSSProperties;
            return (
              <div key={k} className={cn('fg-bar-chart__slot', k === i && 'is-active')}>
                {stacked && !ahead ? (
                  <span className="fg-bar-chart__bar flex flex-col-reverse overflow-hidden" style={{ ...delay, height: h, background: 'none', gap: 2 }}>
                    {r.map((v, s) => v > 0 && <span key={s} className="block w-full shrink-0" style={{ flexGrow: v, flexBasis: 0, minHeight: 2, background: colorOf(s) }} />)}
                  </span>
                ) : (
                  <span className="fg-bar-chart__bar" style={{ ...delay, height: h, ...(ahead ? { background: 'var(--fg-fill-quaternary)', boxShadow: 'none' } : {}) }} />
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div className="fg-chart__axis fg-bar-chart__labels" style={{ marginTop: 8, ...gap }} aria-hidden="true">
        {labels.map((l, k) => <span key={k} style={k === i ? { color: 'var(--fg-label)' } : undefined}>{l}</span>)}
      </div>
      {stacked && series && <div className="mt-3"><FluidLegend series={series} /></div>}
    </div>
  );
}
