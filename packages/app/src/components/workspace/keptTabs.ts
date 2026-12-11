// Which tabs stay mounted behind the one in front (R3), across workspaces (R19): the ones visited
// last, as many as fit `terminals` together, at most `tabs` tabs in at most `workspaces`
// workspaces. Switching back to a kept tab or workspace shows it exactly as it was (nothing is
// built again, nothing animates in). Pure, so it is unit-tested.

/** One tab of one workspace. */
export interface View {
  ws: string;
  tab: string;
}

export interface KeepLimits {
  /** Agents in all kept tabs together (WebGL contexts are limited per page). */
  terminals: number;
  tabs: number;
  workspaces: number;
}

/** What the budget needs to know of a workspace: its tabs in strip order and the one it shows. */
export interface WsTabs {
  tabs: readonly string[];
  active: string;
}

const same = (a: View, b: View) => a.ws === b.ws && a.tab === b.tab;

/**
 * The views to keep mounted. `front` (null on a page that is not a workspace) is always kept, even
 * alone over the limit. `recent` lists views newest first. A workspace behind is kept only with
 * the tab it shows (it would be built again on the way back otherwise), so its active tab comes in
 * first. Returned in the order they were taken (front first).
 */
export function keptViews(
  front: View | null,
  recent: readonly View[],
  info: (ws: string) => WsTabs | undefined,
  terminals: (v: View) => number,
  max: KeepLimits,
): View[] {
  const out: View[] = [];
  const spaces = new Set<string>();
  let sum = 0;
  if (front && info(front.ws)?.tabs.includes(front.tab)) {
    out.push(front);
    spaces.add(front.ws);
    sum = terminals(front);
  }
  const has = (v: View) => out.some((o) => same(o, v));
  for (const v of recent) {
    if (out.length >= max.tabs) break;
    const i = info(v.ws);
    if (has(v) || !i?.tabs.includes(v.tab)) continue;
    const need: View[] = [];
    if (!spaces.has(v.ws)) {
      if (spaces.size >= max.workspaces) continue;
      const shows = { ws: v.ws, tab: i.active };
      if (!has(shows) && i.tabs.includes(i.active)) need.push(shows);
    }
    if (!need.some((x) => same(x, v))) need.push(v);
    const n = need.reduce((s, x) => s + terminals(x), 0);
    if (sum + n > max.terminals || out.length + need.length > max.tabs) continue;
    out.push(...need);
    spaces.add(v.ws);
    sum += n;
  }
  return out;
}

/** `recent` with `front` moved to the start (views that are gone fall out in `keptViews`). Capped. */
export function visit(recent: readonly View[], front: View | null, cap = 24): View[] {
  if (!front) return recent.slice(0, cap);
  return [front, ...recent.filter((v) => !same(v, front))].slice(0, cap);
}
