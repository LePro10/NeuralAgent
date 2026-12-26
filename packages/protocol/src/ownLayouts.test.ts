import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkspaceLayout } from "./gen/index.ts";
import { inPlace, OwnLayouts } from "./ownLayouts.ts";

const layout = (focused: string, size = 0.5): WorkspaceLayout => ({
  active_tab: "t",
  tabs: [{ id: "t", title: "Main", focused, root: { type: "split", id: "s", dir: "row", sizes: [size, 1 - size], children: [{ type: "pane", id: "a", content: { kind: "empty" } }, { type: "pane", id: "b", content: { kind: "empty" } }] } }],
});

test("the echo of an older change of ours does not undo a newer one", () => {
  const own = new OwnLayouts();
  own.changed("w", layout("a"), undefined);
  own.changed("w", layout("b"), layout("a"));
  assert.equal(own.heard("w", layout("a")), false);
  assert.equal(own.heard("w", layout("b")), false);
  // From now on somebody else's again.
  assert.equal(own.heard("w", layout("a")), true);
});

test("the daemon's rounding is not another layout", () => {
  const own = new OwnLayouts();
  own.changed("w", layout("a", 1 / 3), undefined);
  assert.equal(own.heard("w", layout("a", 0.33333334)), false);
  assert.equal(own.heard("w", layout("a", 0.4)), true);
  // Wherever a divider is let go, in any width of a wall.
  for (const room of [800, 1000, 1200, 1440])
    for (let px = 1; px < room; px++) {
      const share = px / room;
      own.changed("w", layout("a", share), undefined);
      const theirs = layout("a", share);
      const root = theirs.tabs[0]!.root;
      if (root.type === "split") root.sizes = root.sizes.map(Math.fround);
      own.heard("w", theirs);
      assert.equal(own.heard("w", layout("b")), true, `${px} of ${room}: what the daemon says next is shown`);
    }
});

test("one from elsewhere before ours is replaced by ours; other workspaces go on", () => {
  const own = new OwnLayouts();
  own.changed("w", layout("a"), undefined);
  assert.equal(own.heard("w", layout("b", 0.7)), false);
  assert.equal(own.heard("x", layout("b")), true);
  assert.equal(own.heard("w", layout("a")), false);
  assert.equal(own.heard("w", layout("b", 0.7)), true);
});

test("an agent from elsewhere comes in, and the pane one writes in stays in front", () => {
  const now = layout("a");
  const next = layout("b", 0.4);
  next.tabs.push({ id: "t2", title: "Tab 2", focused: "c", root: { type: "pane", id: "c", content: { kind: "terminal", session: "new" } } });
  next.active_tab = "t2";
  const kept = inPlace(next, now);
  assert.equal(kept.active_tab, "t");
  assert.equal(kept.tabs[0]!.focused, "a");
  assert.deepEqual(kept.tabs[1], next.tabs[1]);
  // That pane is gone, or nothing stood there: as it was said.
  assert.equal(inPlace(next, layout("gone")), next);
  assert.equal(inPlace(next, undefined), next);
});

test("refused: what the daemon has comes back, unless a newer one of ours stands", () => {
  const own = new OwnLayouts();
  const first = own.changed("w", layout("a"), layout("b"));
  assert.deepEqual(first.refused(), layout("b"));
  assert.equal(own.heard("w", layout("a")), true);
  const one = own.changed("w", layout("a", 0.2), layout("b"));
  own.changed("w", layout("a", 0.3), layout("a", 0.2));
  assert.equal(one.refused(), undefined);
});
