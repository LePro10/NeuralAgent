/**
 * Donut in the fluid design (D94): Fluid Goo's `DonutChart` (thick round-capped segments with
 * gaps; hovering a segment or legend row swells it and shows its value in the centre).
 *
 * `thickness` is in viewBox units of 100 in ours → px at the given size. `center` (our total
 * text) is shown while nothing is hovered, `sub` is the centre caption; a hovered segment shows
 * its own value (compact) and label. `gap` is Fluid Goo's own. The legend is Fluid Goo's
 * (label, value, share).
 */
import { DonutChart as GooDonutChart, formatCompact } from 'fluid-goo';
import type { DonutPart } from './Donut';

export function FluidDonut({ parts, center, sub, size = 104, thickness = 7, gap: _gap, legend = true, className }: {
  parts: DonutPart[]; center?: string; sub?: string; size?: number; thickness?: number; gap?: number; legend?: boolean; className?: string;
}) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  const label = parts.map((p) => `${p.label ?? ''} ${Math.round((p.value / Math.max(1e-9, total)) * 100)}%`).join(', ');
  return (
    <GooDonutChart
      data={parts.map((p, i) => ({ label: p.label ?? `Part ${i + 1}`, value: p.value, color: p.color }))}
      size={size}
      thickness={Math.max(4, Math.round((thickness * size) / 100))}
      centerLabel={sub ?? ''}
      formatValue={(v) => (center !== undefined && v === total ? center : formatCompact(v))}
      legend={legend && parts.some((p) => p.label)}
      aria-label={label}
      className={className}
    />
  );
}
