import assert from "node:assert/strict";
import { test } from "node:test";
import { keptViews, visit, type View, type WsTabs } from "./keptTabs.ts";

// Workspace A: tabs a (4 agents), b (2), c (9), d (1); shows b. Workspace B: tabs x (2), y (3); shows y.
const spaces: Record<string, WsTabs> = { A: { tabs: ["a", "b", "c", "d"], active: "b" }, B: { tabs: ["x", "y"], active: "y" } };
const counts: Record<string, number> = { a: 4, b: 2, c: 9, d: 1, x: 2, y: 3 };
const info = (ws: string) => spaces[ws];
const n = (v: View) => counts[v.tab] ?? 0;
const v = (s: string): View => ({ ws: s === s.toLowerCase() && "xy".includes(s) ? "B" : "A", tab: s });
const vs = (s: string) => [...s].map(v);
const ids = (out: View[]) => out.map((x) => x.tab).join("");
const lim = { terminals: 12, tabs: 6, workspaces: 3 };

test("keeps the front tab and the newest others of its workspace", () => {
  assert.equal(ids(keptViews(v("b"), vs("bda"), info, n, lim)), "bda");
});

test("leaves out a tab that would pass the terminal limit, but keeps smaller older ones", () => {
  assert.equal(ids(keptViews(v("c"), vs("cabd"), info, n, lim)), "cbd");
});

test("keeps the front tab alone when it holds more than the limit", () => {
  assert.equal(ids(keptViews(v("c"), vs("a"), info, () => 20, lim)), "c");
});

test("stops at the tab limit", () => {
  assert.equal(ids(keptViews(v("d"), vs("dba"), info, n, { ...lim, tabs: 2 })), "db");
});

test("a workspace behind is kept with the tab it shows, which comes in first", () => {
  // x was visited, but B shows y: y must be kept for the way back to be instant.
  assert.equal(ids(keptViews(v("b"), vs("bxd"), info, n, lim)), "byxd");
});

test("a workspace behind whose shown tab does not fit is not kept", () => {
  assert.equal(ids(keptViews(v("c"), vs("cxa"), info, n, lim)), "c");
  assert.equal(ids(keptViews(v("b"), vs("by"), info, n, { ...lim, workspaces: 1 })), "b");
});

test("on a page (no front) the views visited last stay kept", () => {
  assert.equal(ids(keptViews(null, vs("byd"), info, n, lim)), "byd");
});

test("forgets tabs and workspaces that are gone", () => {
  assert.equal(ids(keptViews(v("b"), [{ ws: "A", tab: "zz" }, { ws: "Q", tab: "q" }, v("d")], info, n, lim)), "bd");
  assert.deepEqual(keptViews({ ws: "A", tab: "zz" }, vs("b"), info, n, lim).map((x) => x.tab), ["b"]);
});

test("a visit moves the view to the front", () => {
  assert.equal(ids(visit(vs("abc"), v("c"))), "cab");
  assert.equal(ids(visit(vs("abc"), null)), "abc");
  assert.equal(visit(vs("abcd"), v("x"), 3).length, 3);
});
