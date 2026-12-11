// Which tabs of a workspace stay mounted behind the one in front (WorkspaceView, R3): the ones
// visited last, as many as fit `maxTerminals` together, at most `keep`. Pure, so it is unit-tested.

/**
 * The tab ids to keep, in the strip's order. `recent` lists tab ids newest first (the front one
 * may lead it or not); `terminals` says how many agents a tab holds. The front tab is always kept,
 * even when it alone holds more than `maxTerminals`.
 */
export function keptTabs(
  order: readonly string[],
  front: string,
  recent: readonly string[],
  terminals: (id: string) => number,
  maxTerminals: number,
  keep: number,
): string[] {
  const known = new Set(order);
  if (!known.has(front)) return [];
  const out = new Set([front]);
  let sum = terminals(front);
  for (const id of recent) {
    if (out.size >= keep) break;
    if (out.has(id) || !known.has(id)) continue;
    const n = terminals(id);
    if (sum + n > maxTerminals) continue;
    sum += n;
    out.add(id);
  }
  return order.filter((id) => out.has(id));
}

/** `recent` with `front` moved to the start and tabs that are gone left out. */
export function visit(recent: readonly string[], front: string, order: readonly string[]): string[] {
  const known = new Set(order);
  return [front, ...recent.filter((id) => id !== front && known.has(id))];
}
