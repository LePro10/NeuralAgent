import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkspaceLayout } from "./gen/index.ts";
import { OwnLayouts } from "./ownLayouts.ts";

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
});

test("one from elsewhere before ours is replaced by ours; other workspaces go on", () => {
  const own = new OwnLayouts();
  own.changed("w", layout("a"), undefined);
  assert.equal(own.heard("w", layout("b", 0.7)), false);
  assert.equal(own.heard("x", layout("b")), true);
  assert.equal(own.heard("w", layout("a")), false);
  assert.equal(own.heard("w", layout("b", 0.7)), true);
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
