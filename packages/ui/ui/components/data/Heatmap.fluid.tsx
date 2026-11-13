/**
 * Heatmaps in the fluid design (D94), from Fluid Goo's calendar-heatmap parts: `fg-heat` (its
 * five-step accent ramp over `--fg-fill-tertiary`), `fg-heat__cell` with `data-level` (rounded
 * squares that fade in week by week, the shown one outlined in the label colour) and the
 * "Less ··· More" legend (`fg-heat__legend`, `fg-heat__swatch`).
 *
 * Built from the parts rather than Fluid Goo's `CalendarHeatmap` because ours takes a list of
 * days with a `detail` line, shows the tapped or hovered day in the headline (no tooltip that a
 * finger would cover) and also draws any matrix (`GridHeatmap`). Cells fill the width as ours;
 * the calendar starts scrolled to the newest week. A caller `color` replaces the accent of the
 * ramp; the default is Fluid Goo's accent.
 */
import { useState, type CSSProperties } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import type { HeatDay } from './Heatmap';

const level = (v: number, max: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
const ramp = (color?: string) => (color ? ({ ['--fg-accent' as string]: color } as CSSProperties) : undefined);
const LABEL: CSSProperties = { color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-caption2)', lineHeight: 'var(--fg-leading-caption2)' };
const HEAD: CSSProperties = { color: 'var(--fg-label)', fontSize: 'var(--fg-text-subhead)' };
const DETAIL: CSSProperties = { color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-footnote)' };
/** Fluid Goo sizes cells from --fg-heat-cell; ours fill their grid track. */
const fill = (extra?: CSSProperties): CSSProperties => ({ width: '100%', height: 'auto', aspectRatio: '1', ...extra });

function Legend() {
  return (
    <div className="fg-heat__legend" aria-hidden="true">
      <span>Less</span>{[0, 1, 2, 3, 4].map((k) => <i key={k} className="fg-heat__swatch" data-level={k} />)}<span>More</span>
    </div>
  );
}

export function FluidHeatLegend({ color, className }: { color: string; className?: string }) {
  return <div className={cn('fg-heat', className)} style={ramp(color)}><Legend /></div>;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['Mon', '', 'Wed', '', 'Fri', '', ''];

export function FluidCalendarHeatmap({ days, color, empty = 'Nothing logged', className }: { days: HeatDay[]; color?: string; empty?: string; className?: string }) {
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.value));
  const first = days[0] ? (new Date(`${days[0].date}T12:00:00`).getDay() + 6) % 7 : 0;
  const cells: ({ d: HeatDay; idx: number } | null)[] = [...Array<null>(first).fill(null), ...days.map((d, idx) => ({ d, idx }))];
  const cols = Math.ceil(cells.length / 7);
  const months: { col: number; name: string }[] = [];
  for (let c = 0; c < cols; c++) {
    const d = cells.slice(c * 7, c * 7 + 7).find(Boolean)?.d;
    if (!d) continue;
    const m = MONTHS[Number(d.date.slice(5, 7)) - 1];
    if (months.at(-1)?.name !== m) months.push({ col: c, name: m });
  }
  const shown = sel !== null ? days[sel] : days.at(-1);
  return (
    <div className={cn('fg-heat', className)} style={{ ...ramp(color), gap: 8 }}>
      <div className="flex items-baseline justify-between gap-3">
        <span style={HEAD}>{shown ? new Date(`${shown.date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''}</span>
        <span className="truncate text-right" style={DETAIL}>{shown ? (shown.value ? shown.detail ?? shown.value : empty) : ''}</span>
      </div>
      {/* rtl: the scroller starts at the newest week; the grid inside reads ltr. */}
      <div data-no-swipe className="fg-heat__scroll" dir="rtl" style={{ margin: 0, padding: '2px 2px 4px' }}>
        <div dir="ltr" className="grid w-full" style={{ gap: 'var(--fg-heat-gap)', gridTemplateColumns: `22px repeat(${cols}, minmax(11px, 1fr))`, minWidth: 22 + cols * 14 }}>
          <span />
          {Array.from({ length: cols }, (_, c) => <span key={`m${c}`} className="overflow-visible whitespace-nowrap" style={LABEL}>{months.find((m) => m.col === c)?.name ?? ''}</span>)}
          {Array.from({ length: 7 }, (_, r) => (
            <div key={`r${r}`} className="contents">
              <span className="self-center pr-1" style={{ ...LABEL, color: 'var(--fg-label-tertiary)' }}>{WD[r]}</span>
              {Array.from({ length: cols }, (_, c) => {
                const cell = cells[c * 7 + r];
                if (!cell) return <span key={c} />;
                return (
                  <button key={c} type="button" onClick={() => { haptic('tick'); setSel(cell.idx); }} onMouseEnter={() => setSel(cell.idx)}
                    aria-label={`${cell.d.date}: ${cell.d.value ? cell.d.detail ?? cell.d.value : empty}`}
                    className={cn('fg-heat__cell', sel === cell.idx && 'is-active')} data-level={level(cell.d.value, max)}
                    style={fill({ ['--fg-heat-col' as string]: c, borderRadius: 3 })} />
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <Legend />
    </div>
  );
}

export function FluidGridHeatmap({ values, rowLabels, colLabels, color, describe, className }: {
  values: number[][]; rowLabels: string[]; colLabels: string[]; color?: string; describe?: (r: number, c: number, v: number) => string; className?: string;
}) {
  const [sel, setSel] = useState<[number, number] | null>(null);
  const max = Math.max(1, ...values.flat());
  const cols = values[0]?.length ?? 0;
  return (
    <div className={cn('fg-heat', className)} style={{ ...ramp(color), gap: 12 }}>
      <div className="h-5" style={DETAIL}>{sel ? (describe?.(sel[0], sel[1], values[sel[0]][sel[1]]) ?? `${rowLabels[sel[0]]} · ${sel[1]} — ${values[sel[0]][sel[1]]}`) : 'Tap a cell'}</div>
      <div data-no-swipe className="grid" style={{ gap: 'var(--fg-heat-gap)', gridTemplateColumns: `30px repeat(${cols}, minmax(0, 1fr))` }}>
        {values.map((row, r) => (
          <div key={r} className="contents">
            <span className="self-center" style={{ ...LABEL, color: 'var(--fg-label-tertiary)' }}>{rowLabels[r]}</span>
            {row.map((v, c) => (
              <button key={c} type="button" aria-label={describe?.(r, c, v) ?? `${rowLabels[r]} ${c}: ${v}`}
                onClick={() => { haptic('tick'); setSel([r, c]); }} onMouseEnter={() => setSel([r, c])}
                className={cn('fg-heat__cell', sel?.[0] === r && sel?.[1] === c && 'is-active')} data-level={level(v, max)}
                style={{ width: '100%', height: 14, borderRadius: 3, ['--fg-heat-col' as string]: c } as CSSProperties} />
            ))}
          </div>
        ))}
        <span />
        {Array.from({ length: cols }, (_, c) => <span key={c} className="overflow-visible whitespace-nowrap pt-1" style={LABEL}>{colLabels[c] ?? ''}</span>)}
      </div>
    </div>
  );
}
