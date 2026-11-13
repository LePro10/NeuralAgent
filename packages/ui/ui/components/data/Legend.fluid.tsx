/**
 * Legend in the fluid design (D94): Fluid Goo's chart legend (`fg-chart__legend`, 8 px dots,
 * footnote type in the secondary label colour). Shown only with two or more series, as ours.
 */
import { cn } from '../../lib/cn';
import type { Series } from './Legend';

export function FluidLegend({ series, className }: { series: Series[]; className?: string }) {
  if (series.length < 2) return null;
  return (
    <ul className={cn('fg-chart__legend', className)}>
      {series.map((s) => <li key={s.name} className="fg-chart__legend-item"><span className="fg-chart__legend-dot" style={{ background: s.color }} />{s.name}</li>)}
    </ul>
  );
}
