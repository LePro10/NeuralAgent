// Pure layout-tree edits. The client changes the tree and sends `layout_set`; the daemon only
// places new sessions. Ids are short random strings like the daemon's.
import type { LayoutNode, PaneContent, SplitDir, Tab, WorkspaceLayout } from "@neuralagent/protocol";

export const MAX_PANES = 16;

export const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 12);

/** The first "Tab n" no tab has. */
export function freeTabTitle(l: WorkspaceLayout): string {
  const taken = new Set(l.tabs.map((t) => t.title));
  let n = 2;
  while (taken.has(`Tab ${n}`)) n++;
  return `Tab ${n}`;
}

export function newTab(title: string): Tab {
  const id = newId();
  return { id: newId(), title, root: { type: "pane", id, content: { kind: "empty" } }, focused: id };
}

export function panes(n: LayoutNode): Extract<LayoutNode, { type: "pane" }>[] {
  return n.type === "pane" ? [n] : n.children.flatMap(panes);
}

export function activeTab(l: WorkspaceLayout): Tab | undefined {
  return l.tabs.find((t) => t.id === l.active_tab) ?? l.tabs[0];
}

function mapTree(n: LayoutNode, f: (n: LayoutNode) => LayoutNode | null): LayoutNode | null {
  const m = f(n);
  if (m !== n || n.type === "pane") return m;
  const kids: LayoutNode[] = [];
  const sizes: number[] = [];
  // The room of a removed child goes to its neighbour, the one before it if there is one. That is
  // the inverse of a split: shared out over all of them, every split and close would leave the
  // pane it started from smaller than before. Only an even row stays even.
  const shares = n.children.map((_, i) => n.sizes[i] ?? 1 / n.children.length);
  const even = shares.every((s) => Math.abs(s - shares[0]!) < 0.005);
  let freed = 0;
  n.children.forEach((c, i) => {
    const r = mapTree(c, f);
    if (r) {
      kids.push(r);
      sizes.push(shares[i]! + freed);
      freed = 0;
    } else if (even) {
      return;
    } else if (sizes.length > 0) {
      sizes[sizes.length - 1]! += shares[i]!;
    } else {
      freed += shares[i]!;
    }
  });
  if (kids.length === 0) return null;
  if (kids.length === 1) return kids[0]!;
  const sum = sizes.reduce((a, b) => a + b, 0) || 1;
  return { ...n, children: kids, sizes: sizes.map((s) => s / sum) };
}

export function updateTab(l: WorkspaceLayout, tabId: string, f: (t: Tab) => Tab): WorkspaceLayout {
  return { ...l, tabs: l.tabs.map((t) => (t.id === tabId ? f(t) : t)) };
}

/** Splits `paneId`; the new pane gets `content` and focus. */
export function splitPane(tab: Tab, paneId: string, dir: SplitDir, content: PaneContent = { kind: "empty" }): Tab {
  if (panes(tab.root).length >= MAX_PANES) return tab;
  const nid = newId();
  const fresh: LayoutNode = { type: "pane", id: nid, content };
  const go = (n: LayoutNode): LayoutNode => {
    if (n.type === "pane") {
      return n.id === paneId ? { type: "split", id: newId(), dir, sizes: [0.5, 0.5], children: [n, fresh] } : n;
    }
    // Same direction as the parent: become a sibling, keep the others' sizes proportional.
    const i = n.children.findIndex((c) => c.type === "pane" && c.id === paneId);
    if (i >= 0 && n.dir === dir) {
      const half = (n.sizes[i] ?? 1 / n.children.length) / 2;
      const sizes = [...n.sizes];
      sizes.splice(i, 1, half, half);
      const children = [...n.children];
      children.splice(i + 1, 0, fresh);
      return { ...n, sizes, children };
    }
    return { ...n, children: n.children.map(go) };
  };
  return { ...tab, root: go(tab.root), focused: nid, zoomed: undefined };
}

/** Removes a pane; the last pane of a tab becomes empty instead. */
export function removePane(tab: Tab, paneId: string): Tab {
  const all = panes(tab.root);
  if (all.length <= 1) {
    return { ...tab, root: { type: "pane", id: all[0]?.id ?? newId(), content: { kind: "empty" } }, zoomed: undefined };
  }
  const idx = all.findIndex((p) => p.id === paneId);
  const root = mapTree(tab.root, (n) => (n.type === "pane" && n.id === paneId ? null : n))!;
  const rest = panes(root);
  const focused = tab.focused === paneId ? (rest[Math.max(0, idx - 1)] ?? rest[0])!.id : tab.focused;
  return { ...tab, root, focused, zoomed: tab.zoomed === paneId ? undefined : tab.zoomed };
}

export function setContent(tab: Tab, paneId: string, content: PaneContent): Tab {
  return { ...tab, root: mapTree(tab.root, (n) => (n.type === "pane" && n.id === paneId ? { ...n, content } : n))! };
}

export function setSizes(tab: Tab, splitId: string, sizes: number[]): Tab {
  return { ...tab, root: mapTree(tab.root, (n) => (n.type === "split" && n.id === splitId ? { ...n, sizes } : n))! };
}

/** Two panes change places (drag a pane onto another). The panes themselves go, not their contents: nothing in them is built again. */
export function swapPanes(tab: Tab, a: string, b: string): Tab {
  const all = panes(tab.root);
  const pa = all.find((p) => p.id === a);
  const pb = all.find((p) => p.id === b);
  if (!pa || !pb) return tab;
  const go = (n: LayoutNode): LayoutNode => (n.type === "pane" ? (n.id === a ? pb : n.id === b ? pa : n) : { ...n, children: n.children.map(go) });
  return { ...tab, root: go(tab.root), focused: a };
}

/** The pane of a tab that is in use: the keyboard, ⌘W and ⌘D are about it. A zoomed pane covers the others, whatever a layout says that was saved before. */
export const inUse = (tab: Tab): string => (tab.zoomed && panes(tab.root).some((p) => p.id === tab.zoomed) ? tab.zoomed : tab.focused);

/** Another pane is in use. A zoom goes with it: what has the keyboard is what is seen. */
export const usePane = (tab: Tab, paneId: string): Tab => ({ ...tab, focused: paneId, zoomed: tab.zoomed && paneId });

/**
 * Pane ids by their number (⌘1 … ⌘9): the agents as the sidebar lists them, then the panes without one. (The tree's
 * order: moving a divider changes no number.)
 */
export function numbered(tab: Tab): string[] {
  const all = panes(tab.root);
  const agent = (p: PaneNode) => p.content.kind === "terminal";
  return [...all.filter(agent), ...all.filter((p) => !agent(p))].map((p) => p.id);
}

/** Pane ids in on-screen reading order (top to bottom, left to right), for re-arranging. */
export function order(tab: Tab): string[] {
  const out: { id: string; x: number; y: number }[] = [];
  const walk = (n: LayoutNode, x: number, y: number, w: number, h: number) => {
    if (n.type === "pane") return void out.push({ id: n.id, x, y });
    let at = 0;
    n.children.forEach((c, i) => {
      const f = n.sizes[i] ?? 1 / n.children.length;
      if (n.dir === "row") walk(c, x + at * w, y, f * w, h);
      else walk(c, x, y + at * h, w, f * h);
      at += f;
    });
  };
  walk(tab.root, 0, 0, 1, 1);
  const q = (v: number) => Math.round(v * 1000);
  return out.sort((a, b) => q(a.y) - q(b.y) || q(a.x) - q(b.x)).map((p) => p.id);
}

type PaneNode = Extract<LayoutNode, { type: "pane" }>;
const emptyPane = (): PaneNode => ({ type: "pane", id: newId(), content: { kind: "empty" } });

/** An even grid of the panes (rows of up to ceil(sqrt(n)) columns). */
export function gridOf(list: PaneNode[]): LayoutNode {
  const n = Math.max(1, list.length);
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const rowNodes: LayoutNode[] = [];
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const inRow = Math.min(cols, n - k);
    const cells: LayoutNode[] = [];
    for (let c = 0; c < inRow; c++) cells.push(list[k++] ?? emptyPane());
    rowNodes.push(cells.length === 1 ? cells[0]! : { type: "split", id: newId(), dir: "row", sizes: cells.map(() => 1 / cells.length), children: cells });
  }
  return rowNodes.length === 1 ? rowNodes[0]! : { type: "split", id: newId(), dir: "column", sizes: rowNodes.map(() => 1 / rowNodes.length), children: rowNodes };
}

/**
 * The layout with the tab and pane that show `sid` in front and focused, or null when they already
 * are (or it is not shown). A zoomed neighbour would hide the pane: the zoom goes with the keyboard.
 */
export function frontTabFor(l: WorkspaceLayout | undefined, sid: string): WorkspaceLayout | null {
  for (const t of l?.tabs ?? []) {
    const pane = panes(t.root).find((p) => p.content.kind === "terminal" && p.content.session === sid);
    if (!pane) continue;
    if (l!.active_tab === t.id && t.focused === pane.id && inUse(t) === pane.id) return null;
    return { ...updateTab(l!, t.id, (x) => usePane(x, pane.id)), active_tab: t.id };
  }
  return null;
}

/** Every split shares its room equally (a double click on a divider does it for one split). */
export function evenOut(tab: Tab): Tab {
  const go = (n: LayoutNode): LayoutNode => (n.type === "pane" ? n : { ...n, sizes: n.children.map(() => 1 / n.children.length), children: n.children.map(go) });
  return { ...tab, root: go(tab.root) };
}

/** The smallest share a pane keeps when a divider moves, and the smallest size, px, where there is room for it. */
export const MIN_SHARE = 0.08;
export const MIN_PANE = 180;
/** The least of a split with `room` px that both sides of a divider keep: never more than they have. */
export const leastShare = (sizes: readonly number[], i: number, room: number) => Math.min(Math.max(MIN_SHARE, room > 0 ? MIN_PANE / room : 0), sizes[i] ?? 0, sizes[i + 1] ?? 0);

/**
 * Sizes after the divider between `i` and `i + 1` moved by `delta` (a share of the split). Held so
 * that neither side drops below `min`; the others keep their size.
 */
export function moveDivider(sizes: readonly number[], i: number, delta: number, min = MIN_SHARE): number[] {
  const a = sizes[i];
  const b = sizes[i + 1];
  if (a === undefined || b === undefined) return [...sizes];
  const d = Math.max(min - a, Math.min(b - min, delta));
  return sizes.map((s, j) => (j === i ? a + d : j === i + 1 ? b - d : s));
}

/** Where a pane sits in its tab, as shares of the tab's box (0 … 1). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function rectOf(tab: Tab, paneId: string): Rect | null {
  let found: Rect | null = null;
  const walk = (n: LayoutNode, r: Rect) => {
    if (found) return;
    if (n.type === "pane") {
      if (n.id === paneId) found = r;
      return;
    }
    let at = 0;
    n.children.forEach((c, i) => {
      const f = n.sizes[i] ?? 1 / n.children.length;
      walk(c, n.dir === "row" ? { x: r.x + at * r.w, y: r.y, w: f * r.w, h: r.h } : { x: r.x, y: r.y + at * r.h, w: r.w, h: f * r.h });
      at += f;
    });
  };
  walk(tab.root, { x: 0, y: 0, w: 1, h: 1 });
  return found;
}

/**
 * Splits the pane along its longer side on screen. `aspect`: width / height of the tab's box in
 * pixels (a share of a wide box is wider than it looks in shares).
 */
export function splitDirFor(tab: Tab, paneId: string, aspect: number): SplitDir {
  const r = rectOf(tab, paneId);
  if (!r) return "row";
  return r.w * aspect >= r.h * 1.15 ? "row" : "column";
}

/**
 * Which way a pane can be split: as asked while both halves stay big enough to be used (px of the
 * tab's box), else the other way, else not at all.
 */
export function splitThatFits(tab: Tab, paneId: string, dir: SplitDir, width: number, height: number): SplitDir | null {
  const r = rectOf(tab, paneId);
  if (!r || panes(tab.root).length >= MAX_PANES) return null;
  if (!width || !height) return dir;
  const fits = (d: SplitDir) => (d === "row" ? r.w * width : r.h * height) >= MIN_PANE * 2;
  const other: SplitDir = dir === "row" ? "column" : "row";
  return fits(dir) ? dir : fits(other) ? other : null;
}

/** Where a pane dropped on another one lands: on its middle the two change places, on an edge it moves beside it. */
export type DropEdge = "center" | "left" | "right" | "top" | "bottom";

/** The drop zone under a point, from its position in the target pane (0 … 1 each way). The outer quarter is an edge. */
export function dropEdgeAt(fx: number, fy: number): DropEdge {
  const edge = 0.25;
  const d = [
    ["left", fx],
    ["right", 1 - fx],
    ["top", fy],
    ["bottom", 1 - fy],
  ] as const;
  const [side, dist] = d.reduce((a, b) => (b[1] < a[1] ? b : a));
  return dist < edge ? side : "center";
}

/**
 * Drops pane `from` on pane `to`: `center` changes their places, an edge moves `from` beside `to`
 * (it keeps its id, so its agent keeps its place in ⌘1…9 and its state). `from` gets the focus.
 */
export function movePane(tab: Tab, from: string, to: string, edge: DropEdge): Tab {
  if (from === to) return tab;
  const all = panes(tab.root);
  const moving = all.find((p) => p.id === from);
  if (!moving || !all.some((p) => p.id === to)) return tab;
  if (edge === "center") return { ...swapPanes(tab, from, to), zoomed: undefined };
  const dir: SplitDir = edge === "left" || edge === "right" ? "row" : "column";
  const before = edge === "left" || edge === "top";
  const rest = mapTree(tab.root, (n) => (n.type === "pane" && n.id === from ? null : n));
  if (!rest) return tab;
  const go = (n: LayoutNode): LayoutNode => {
    if (n.type === "pane") {
      if (n.id !== to) return n;
      const children = before ? [moving, n] : [n, moving];
      return { type: "split", id: newId(), dir, sizes: [0.5, 0.5], children };
    }
    // Beside a pane in a split of the same direction: a new sibling that takes half of that pane's room.
    const i = n.children.findIndex((c) => c.type === "pane" && c.id === to);
    if (i >= 0 && n.dir === dir) {
      const half = (n.sizes[i] ?? 1 / n.children.length) / 2;
      const sizes = [...n.sizes];
      sizes.splice(i, 1, half, half);
      const children = [...n.children];
      children.splice(before ? i : i + 1, 0, moving);
      return { ...n, sizes, children };
    }
    return { ...n, children: n.children.map(go) };
  };
  return { ...tab, root: go(rest), focused: from, zoomed: undefined };
}

/** An even grid of `n` panes: the tab's own in reading order, then empty ones. */
export function arrange(tab: Tab, n: number): Tab {
  const byId = new Map(panes(tab.root).map((p) => [p.id, p]));
  const list = order(tab).map((id) => byId.get(id)!);
  while (list.length < n) list.push(emptyPane());
  return { ...tab, root: gridOf(list), zoomed: undefined };
}

/** The tabs without `tabId` (at least one empty tab stays), and which one is in front then. */
export function withoutTab(l: WorkspaceLayout, tabId: string): WorkspaceLayout {
  const at = l.tabs.findIndex((t) => t.id === tabId);
  if (at < 0) return l;
  const rest = l.tabs.filter((t) => t.id !== tabId);
  const tabs = rest.length ? rest : [newTab("Tab 1")];
  const active = l.active_tab === tabId || !rest.length ? tabs[Math.max(0, at - 1)]!.id : l.active_tab;
  return { tabs, active_tab: active };
}

/**
 * Where a new agent goes (D96): the focused pane when it is empty, else a split of the focused pane
 * (along its longer side), else, with 16 panes open, a new tab. Returns the layout to save first
 * and the pane the agent starts in.
 */
export function placeAgent(l: WorkspaceLayout, aspect = 16 / 10): { layout: WorkspaceLayout; paneId: string } {
  const tab = activeTab(l);
  if (!tab) {
    const t = newTab("Tab 1");
    return { layout: { tabs: [t], active_tab: t.id }, paneId: t.focused };
  }
  const all = panes(tab.root);
  const focused = all.find((p) => p.id === inUse(tab)) ?? all[0]!;
  if (focused.content.kind === "empty") {
    const next = { ...tab, focused: focused.id, zoomed: tab.zoomed === focused.id ? tab.zoomed : undefined };
    return { layout: { ...updateTab(l, tab.id, () => next), active_tab: tab.id }, paneId: focused.id };
  }
  if (all.length < MAX_PANES) {
    const next = splitPane(tab, focused.id, splitDirFor(tab, focused.id, aspect));
    return { layout: { ...updateTab(l, tab.id, () => next), active_tab: tab.id }, paneId: next.focused };
  }
  const t = newTab(freeTabTitle(l));
  return { layout: { tabs: [...l.tabs, t], active_tab: t.id }, paneId: t.focused };
}
