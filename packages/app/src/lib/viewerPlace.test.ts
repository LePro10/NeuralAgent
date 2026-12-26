import assert from "node:assert/strict";
import { test } from "node:test";
import { kept, MAX_ZOOM, WHOLE, zoomed } from "../components/claude/viewerPlace.ts";

const stage = { w: 1000, h: 800 };

test("a zoomed picture cannot be dragged off the stage", () => {
  assert.deepEqual(kept({ z: 2, x: 5000, y: -5000 }, { w: 900, h: 600 }, stage), { z: 2, x: 400, y: -200 });
  // A wide strip is lower than the stage however far it is zoomed: it stays in the middle.
  assert.deepEqual(kept({ z: 2.5, x: 0, y: -300 }, { w: 1000, h: 100 }, stage), { z: 2.5, x: 0, y: 0 });
  assert.deepEqual(kept({ z: 1, x: 40, y: 40 }, { w: 900, h: 600 }, stage), WHOLE);
});

test("zooming keeps the point under the pointer and ends at its limits", () => {
  const t = zoomed(WHOLE, 2, { x: 100, y: -50 });
  assert.deepEqual(t, { z: 2, x: -100, y: 50 });
  assert.deepEqual(zoomed(t, 1, { x: 100, y: -50 }), WHOLE);
  assert.equal(zoomed(t, 99, { x: 0, y: 0 }).z, MAX_ZOOM);
});
