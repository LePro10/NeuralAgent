// Panes whose agents share a name (two agents nobody named: both are called "Gemini", A14 of the
// 2026-12-10 audit): the one that was started first keeps the name, the second shows "2", the third "3".
// The numbers run through the whole workspace, so a pane, its row in the sidebar, the palette and the
// Agents page say the same one. The name itself stays as it is.

/** Pane id → its number among the panes with the same title (only for the second and later). */
export function twinNumbers(order: readonly string[], titleOf: (paneId: string) => string | undefined): Map<string, number> {
  const seen = new Map<string, number>();
  const out = new Map<string, number>();
  for (const id of order) {
    const t = titleOf(id)?.trim().toLowerCase();
    if (!t) continue;
    const n = (seen.get(t) ?? 0) + 1;
    seen.set(t, n);
    if (n > 1) out.set(id, n);
  }
  return out;
}
