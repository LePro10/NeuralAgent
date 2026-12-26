import assert from "node:assert/strict";
import { test } from "node:test";
import type { LayoutNode, PaneContent, Tab, WorkspaceLayout } from "@neuralagent/protocol";
import {
  MAX_PANES,
  MIN_SHARE,
  arrange,
  dropEdgeAt,
  evenOut,
  freeTabTitle,
  frontTabFor,
  gridOf,
  inUse,
  leastShare,
  moveDivider,
  movePane,
  newTab,
  numbered,
  order,
  panes,
  placeAgent,
  rectOf,
  removePane,
  splitDirFor,
  splitPane,
  splitThatFits,
  swapPanes,
  usePane,
  withoutTab,
} from "./layout.ts";

const term = (session: string): PaneContent => ({ kind: "terminal", session });
const pane = (id: string, content: PaneContent = { kind: "empty" }): Extract<LayoutNode, { type: "pane" }> => ({ type: "pane", id, content });
const tabOf = (root: LayoutNode, focused: string, extra: Partial<Tab> = {}): Tab => ({ id: "t1", title: "Main", root, focused, ...extra });
const contentOf = (t: Tab, id: string) => panes(t.root).find((p) => p.id === id)?.content;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

test("splitPane puts an empty pane beside the focused one and focuses it", () => {
  const t = splitPane(tabOf(pane("a", term("s1")), "a"), "a", "row");
  assert.equal(panes(t.root).length, 2);
  assert.notEqual(t.focused, "a");
  assert.equal(contentOf(t, t.focused)?.kind, "empty");
});

test("splitPane stops at the pane limit", () => {
  let t = newTab("Main");
  for (let i = 0; i < 30; i++) t = splitPane(t, t.focused, i % 2 ? "row" : "column");
  assert.equal(panes(t.root).length, MAX_PANES);
});

test("removePane keeps one empty pane and clears the zoom", () => {
  const t = removePane(tabOf(pane("a", term("s1")), "a", { zoomed: "a" }), "a");
  assert.equal(panes(t.root).length, 1);
  assert.equal(contentOf(t, panes(t.root)[0]!.id)?.kind, "empty");
  assert.equal(t.zoomed, undefined);
});

test("closing a pane is the inverse of splitting it", () => {
  const sizes = (t: Tab) => (t.root as Extract<LayoutNode, { type: "split" }>).sizes;
  let t = tabOf({ type: "split", id: "r", dir: "row", sizes: [0.3, 0.7], children: [pane("a", term("s1")), pane("b", term("s2"))] }, "a");
  for (let i = 0; i < 8; i++) {
    t = splitPane(t, "a", "row");
    t = removePane(t, t.focused);
  }
  assert.deepEqual(sizes(t), [0.3, 0.7]);
  // The first pane has nothing before it: its room goes to the next one.
  const row = (s: number[]) => tabOf({ type: "split", id: "r", dir: "row", sizes: s, children: [pane("a"), pane("b"), pane("c")] }, "b");
  assert.deepEqual(sizes(removePane(row([0.25, 0.25, 0.5]), "a")), [0.5, 0.5]);
  // An even row stays even.
  assert.deepEqual(sizes(removePane(row([1 / 3, 1 / 3, 1 / 3]), "c")), [0.5, 0.5]);
});

test("frontTabFor brings the tab and pane to the front", () => {
  const t2: Tab = tabOf({ type: "split", id: "x", dir: "row", sizes: [0.5, 0.5], children: [pane("a", term("s1")), pane("b", term("s2"))] }, "a", { id: "t2" });
  const l: WorkspaceLayout = { tabs: [newTab("Main"), t2], active_tab: "other" };
  const next = frontTabFor(l, "s2");
  assert.equal(next?.active_tab, "t2");
  assert.equal(next?.tabs.find((t) => t.id === "t2")?.focused, "b");
  assert.equal(frontTabFor(l, "missing"), null);
});

test("frontTabFor takes the zoom along when a zoomed neighbour would hide the pane", () => {
  const t: Tab = tabOf({ type: "split", id: "x", dir: "row", sizes: [0.5, 0.5], children: [pane("a", term("s1")), pane("b", term("s2"))] }, "b", { zoomed: "a" });
  const l: WorkspaceLayout = { tabs: [t], active_tab: "t1" };
  // Already focused and in front, but hidden behind the zoomed pane: not "nothing to do".
  const next = frontTabFor(l, "s2");
  assert.ok(next);
  assert.equal(next.tabs[0]!.zoomed, "b");
  assert.equal(next.tabs[0]!.focused, "b");
  // The zoomed pane itself stays zoomed.
  const own = frontTabFor({ tabs: [{ ...t, focused: "b" }], active_tab: "t1" }, "s1");
  assert.equal(own?.tabs[0]!.zoomed, "a");
  assert.equal(frontTabFor({ tabs: [{ ...t, focused: "a" }], active_tab: "t1" }, "s1"), null);
});

test("the pane in use is the one that is seen: a zoom goes with the keyboard", () => {
  const root: LayoutNode = { type: "split", id: "x", dir: "row", sizes: [0.5, 0.5], children: [pane("a", term("s1")), pane("b", term("s2"))] };
  assert.deepEqual(usePane(tabOf(root, "a", { zoomed: "a" }), "b"), tabOf(root, "b", { zoomed: "b" }));
  assert.equal(usePane(tabOf(root, "a"), "b").zoomed, undefined);
  assert.equal(inUse(tabOf(root, "b", { zoomed: "a" })), "a"); // (saved by an older version)
  assert.equal(inUse(tabOf(root, "b", { zoomed: "gone" })), "b");
  assert.equal(inUse(tabOf(root, "b")), "b");
});

test("panes are numbered as the sidebar lists their agents; a divider changes no number", () => {
  const column = (id: string, top: number, ...kids: LayoutNode[]): LayoutNode => ({ type: "split", id, dir: "column", sizes: [top, 1 - top], children: kids });
  const wall = (top: number): LayoutNode => ({ type: "split", id: "x", dir: "row", sizes: [0.5, 0.5], children: [column("l", 0.5, pane("a", term("s1")), pane("b", term("s2"))), column("r", top, pane("f", { kind: "files", path: "/" }), pane("c", term("s3")))] });
  assert.deepEqual(numbered(tabOf(wall(0.5), "a")), ["a", "b", "c", "f"]);
  assert.deepEqual(numbered(tabOf(wall(0.3), "a")), ["a", "b", "c", "f"]);
});

test("evenOut gives every split equal shares", () => {
  const root: LayoutNode = {
    type: "split",
    id: "r",
    dir: "column",
    sizes: [0.7, 0.3],
    children: [{ type: "split", id: "s", dir: "row", sizes: [0.2, 0.5, 0.3], children: [pane("a"), pane("b"), pane("c")] }, pane("d")],
  };
  const t = evenOut(tabOf(root, "a"));
  const r = t.root as Extract<LayoutNode, { type: "split" }>;
  assert.deepEqual(r.sizes, [0.5, 0.5]);
  assert.deepEqual((r.children[0] as Extract<LayoutNode, { type: "split" }>).sizes, [1 / 3, 1 / 3, 1 / 3]);
});

test("moveDivider holds both sides above the minimum and keeps the total", () => {
  assert.deepEqual(moveDivider([0.5, 0.5], 0, 0.1), [0.6, 0.4]);
  const far = moveDivider([0.5, 0.5], 0, 0.9, 0.1);
  assert.ok(Math.abs(far[1]! - 0.1) < 1e-9);
  const back = moveDivider([0.3, 0.3, 0.4], 1, -0.5, 0.1);
  assert.ok(Math.abs(back[1]! - 0.1) < 1e-9);
  assert.ok(Math.abs(sum(back) - 1) < 1e-9);
  assert.equal(back[0], 0.3);
});

test("rectOf and splitDirFor follow the shape on screen", () => {
  const t = tabOf({ type: "split", id: "r", dir: "row", sizes: [0.25, 0.75], children: [pane("a"), pane("b")] }, "a");
  assert.deepEqual(rectOf(t, "b"), { x: 0.25, y: 0, w: 0.75, h: 1 });
  // A narrow column in a wide window: split down. The wide one: split right.
  assert.equal(splitDirFor(t, "a", 1.6), "column");
  assert.equal(splitDirFor(t, "b", 1.6), "row");
});

test("dropEdgeAt: the outer quarter is an edge, the middle swaps", () => {
  assert.equal(dropEdgeAt(0.5, 0.5), "center");
  assert.equal(dropEdgeAt(0.1, 0.5), "left");
  assert.equal(dropEdgeAt(0.9, 0.4), "right");
  assert.equal(dropEdgeAt(0.5, 0.05), "top");
  assert.equal(dropEdgeAt(0.6, 0.95), "bottom");
});

test("movePane on the middle: the two panes change places, each with its own agent", () => {
  const t = tabOf({ type: "split", id: "r", dir: "row", sizes: [0.5, 0.5], children: [pane("a", term("s1")), pane("b", term("s2"))] }, "a");
  const next = movePane(t, "a", "b", "center");
  assert.deepEqual(contentOf(next, "a"), term("s1"));
  assert.deepEqual(contentOf(next, "b"), term("s2"));
  assert.deepEqual(order(next), ["b", "a"]);
  assert.equal(next.focused, "a");
});

test("movePane on an edge moves the pane beside the target, keeping its id", () => {
  const t = tabOf({ type: "split", id: "r", dir: "row", sizes: [0.5, 0.5], children: [pane("a", term("s1")), pane("b", term("s2"))] }, "b");
  const below = movePane(t, "a", "b", "bottom");
  assert.deepEqual(order(below), ["b", "a"]);
  assert.equal(below.root.type, "split");
  assert.equal((below.root as Extract<LayoutNode, { type: "split" }>).dir, "column");
  assert.equal(below.focused, "a");
  // Left of a pane in a row: becomes its sibling, sizes still add up.
  const three = tabOf({ type: "split", id: "r", dir: "row", sizes: [0.3, 0.3, 0.4], children: [pane("a"), pane("b"), pane("c")] }, "a");
  const left = movePane(three, "c", "a", "left");
  assert.deepEqual(order(left), ["c", "a", "b"]);
  const sizes = (left.root as Extract<LayoutNode, { type: "split" }>).sizes;
  assert.ok(Math.abs(sum(sizes) - 1) < 1e-9);
  assert.equal(movePane(three, "a", "a", "left"), three);
});

test("arrange makes an even grid and keeps contents and focus in reading order", () => {
  const t = tabOf({ type: "split", id: "r", dir: "row", sizes: [0.5, 0.5], children: [pane("a", term("s1")), pane("b", term("s2"))] }, "b");
  const grid = arrange(t, 4);
  const ids = order(grid);
  assert.equal(ids.length, 4);
  assert.deepEqual(contentOf(grid, ids[0]!), term("s1"));
  assert.deepEqual(contentOf(grid, ids[1]!), term("s2"));
  // The same panes in new places: nothing in them is built again.
  assert.deepEqual(ids.slice(0, 2), ["a", "b"]);
  assert.equal(grid.focused, "b");
  assert.equal(panes(gridOf(Array.from({ length: 16 }, (_, i) => pane(`p${i}`)))).length, 16);
});

test("withoutTab keeps a tab and moves the front to the neighbour", () => {
  const a = { ...newTab("A"), id: "a" };
  const b = { ...newTab("B"), id: "b" };
  assert.deepEqual(withoutTab({ tabs: [a, b], active_tab: "b" }, "b"), { tabs: [a], active_tab: "a" });
  assert.equal(withoutTab({ tabs: [a, b], active_tab: "b" }, "a").active_tab, "b");
  const last = withoutTab({ tabs: [a], active_tab: "a" }, "a");
  assert.equal(last.tabs.length, 1);
  assert.notEqual(last.tabs[0]!.id, "a");
  assert.equal(last.active_tab, last.tabs[0]!.id);
});

test("placeAgent: the focused empty pane, else a split of the focused one, else a new tab", () => {
  const empty = newTab("Main");
  const one = placeAgent({ tabs: [empty], active_tab: empty.id });
  assert.equal(one.paneId, empty.focused);

  const busy = tabOf(pane("a", term("s1")), "a");
  const two = placeAgent({ tabs: [busy], active_tab: "t1" });
  const t = two.layout.tabs[0]!;
  assert.equal(panes(t.root).length, 2);
  assert.equal(t.focused, two.paneId);
  assert.equal(contentOf(t, two.paneId)?.kind, "empty");

  let full = busy;
  for (let i = 0; i < MAX_PANES; i++) full = splitPane(full, full.focused, "row");
  full = { ...full, root: JSON.parse(JSON.stringify(full.root).replaceAll('"empty"', '"terminal","session":"x"')) as LayoutNode };
  const third = placeAgent({ tabs: [full], active_tab: "t1" });
  assert.equal(third.layout.tabs.length, 2);
  assert.equal(third.layout.active_tab, third.layout.tabs[1]!.id);
  assert.equal(third.paneId, third.layout.tabs[1]!.focused);
});

test("swapPanes keeps the focus on the pane that was moved", () => {
  const t = tabOf({ type: "split", id: "r", dir: "row", sizes: [0.5, 0.5], children: [pane("a", term("s1")), pane("b")] }, "a");
  assert.equal(swapPanes(t, "a", "b").focused, "a");
  assert.equal(swapPanes(t, "a", "gone"), t);
});

test("splitThatFits: as asked, else the other way, else not", () => {
  const t = tabOf({ type: "split", id: "r", dir: "row", sizes: [0.25, 0.75], children: [pane("a"), pane("b")] }, "a");
  assert.equal(splitThatFits(t, "b", "row", 1200, 800), "row");
  assert.equal(splitThatFits(t, "a", "row", 1200, 800), "column");
  assert.equal(splitThatFits(t, "a", "row", 1200, 300), null);
  assert.equal(splitThatFits(t, "a", "row", 0, 0), "row");
});

test("leastShare: 180 px where there is room, never more than a side already has", () => {
  assert.equal(leastShare([0.5, 0.5], 0, 900), 0.2);
  assert.equal(leastShare([0.5, 0.5], 0, 9000), MIN_SHARE);
  assert.equal(leastShare([0.1, 0.9], 0, 900), 0.1);
});

test("a new tab gets the lowest number no tab has", () => {
  const l = (...titles: string[]): WorkspaceLayout => ({ tabs: titles.map(newTab), active_tab: "" });
  assert.equal(freeTabTitle(l("Main")), "Tab 2");
  assert.equal(freeTabTitle(l("Main", "Tab 3")), "Tab 2");
  assert.equal(freeTabTitle(l("Main", "Tab 2", "Tab 3")), "Tab 4");
});
