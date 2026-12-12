/**
 * The NeuralAgent mark: an N built from terminal panes (same shape as BrandMark in the app).
 * Each pane is its own element (`.bm-pane` with `data-pane` 0-4, the accent one is 2) so a section can animate
 * them, e.g. the mark assembling in the final call to action. The accent pane takes `--color-accent`.
 */
export function BrandMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden fill="currentColor" className={className}>
      <rect className="bm-pane" data-pane="0" x="8" y="8" width="10" height="48" rx="3" />
      <rect className="bm-pane" data-pane="4" x="46" y="8" width="10" height="48" rx="3" />
      <rect className="bm-pane" data-pane="1" x="20" y="9" width="12" height="14" rx="3" />
      <rect className="bm-pane" data-pane="2" x="26" y="25" width="12" height="14" rx="3" style={{ color: "var(--color-accent)" }} />
      <rect className="bm-pane" data-pane="3" x="32" y="41" width="12" height="14" rx="3" />
    </svg>
  );
}
