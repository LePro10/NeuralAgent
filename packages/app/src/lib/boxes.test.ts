import assert from "node:assert/strict";
import { test } from "node:test";
import type { LayoutNode } from "@neuralagent/protocol";
import { ALONE, WHOLE, belowBar, css, fold, layOut, nearest, px, roomPx, steady, type Units } from "./boxes.ts";

const pane = (id: string): LayoutNode => ({ type: "pane", id, content: { kind: "empty" } });
const split = (id: string, dir: "row" | "column", sizes: number[], ...children: LayoutNode[]): LayoutNode => ({ type: "split", id, dir, sizes, children });
const U: Units = { width: 1008, height: 608, gap: 8, over: 46 };
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test("the boxes and the gaps between them fill the wall, nested splits too", () => {
  const { boxes, seams } = layOut(split("r", "row", [0.5, 0.5], pane("a"), split("c", "column", [0.25, 0.75], pane("b"), split("i", "row", [0.5, 0.3, 0.2], pane("d"), pane("e"), pane("f")))));
  const at = (id: string) => px(boxes.get(id)!, U);
  assert.deepEqual(at("a"), { x: 0, y: 0, w: 500, h: 608 });
  assert.deepEqual(at("b"), { x: 508, y: 0, w: 500, h: 150 });
  near(at("d").y, 158);
  near(at("d").h, 450);
  near(at("e").x, at("d").x + at("d").w + 8);
  near(at("f").x + at("f").w, 1008);
  assert.deepEqual(seams.map((s) => s.key), ["r:0", "c:0", "i:0", "i:1"]);
  const last = seams.at(-1)!;
  near(px(last.box, U).w, 8);
  near(roomPx(last, U), 500 - 16);
});

test("sizes that do not add up still fill the wall", () => {
  const { boxes } = layOut(split("r", "row", [1, 3], pane("a"), pane("b")));
  near(px(boxes.get("b")!, U).x + px(boxes.get("b")!, U).w, 1008);
});

test("a pane alone reaches up under the toolbar, a zoomed one covers the wall", () => {
  assert.deepEqual(px(ALONE, U), { x: 0, y: -46, w: 1008, h: 654 });
  assert.deepEqual(px(WHOLE, U), { x: 0, y: 0, w: 1008, h: 608 });
  assert.equal(css(ALONE.h), "calc(100% + 0 * var(--na-gap) + 1 * var(--na-over))");
});

test("a new pane comes out of the seam: its edge and its neighbour's stay a gap apart all the way", () => {
  const mine = { x: 508, y: 0, w: 500, h: 608 };
  const now = { x: 0, y: 0, w: 500, h: 608 };
  const then = { x: 0, y: 0, w: 1008, h: 608 };
  const from = fold(mine, now, then, 8);
  assert.deepEqual(from, { x: 1016, y: 0, w: 0, h: 608 });
  for (const p of [0, 0.3, 1]) near(from.x + (mine.x - from.x) * p - (then.w + (now.w - then.w) * p), 8);
  // Before its neighbour (dropped on the left), and out of a corner.
  assert.deepEqual(fold(now, mine, then, 8), { x: -8, y: 0, w: 0, h: 608 });
  assert.deepEqual(fold({ x: 508, y: 308, w: 500, h: 300 }, { x: 0, y: 0, w: 500, h: 300 }, then, 8), { x: 1016, y: 616, w: 0, h: 0 });
});

test("nearest finds the pane whose room it was", () => {
  const boxes = new Map([["a", { x: 0, y: 0, w: 500, h: 600 }], ["b", { x: 508, y: 0, w: 500, h: 600 }]]);
  assert.equal(nearest({ x: 600, y: 0, w: 100, h: 100 }, boxes), "b");
  assert.equal(nearest({ x: 0, y: 700, w: 100, h: 100 }, boxes), "a");
  assert.equal(nearest({ x: 0, y: 0, w: 1, h: 1 }, new Map()), null);
});

test("steady: nobody who is there moves in the page, whatever the layout does", () => {
  assert.deepEqual(steady([], ["a", "b"]), ["a", "b"]);
  assert.deepEqual(steady(["a", "b", "c"], ["c", "a", "b"]), ["a", "b", "c"]);
  assert.deepEqual(steady(["a", "b"], ["a", "n", "b"]), ["a", "n", "b"]);
  assert.deepEqual(steady(["b", "a"], ["a", "n", "b", "m"]), ["b", "m", "a", "n"]);
  assert.deepEqual(steady(["a", "b"], ["n", "b"]), ["n", "b"]);
});

test("the room under the toolbar is not a way: it is a pane's, or not, from the first frame", () => {
  const all = { x: 0, w: 1000 };
  const alone = { ...all, y: -52, h: 852 };
  const normal = { ...all, y: 0, h: 800 };
  // The launcher becomes the files: nothing moves. The lone chat gets a neighbour: only its width goes.
  assert.deepEqual(belowBar(alone, normal), normal);
  assert.deepEqual(belowBar(alone, { ...normal, w: 496 }), normal);
  assert.deepEqual(belowBar({ ...normal, w: 496 }, alone), { ...alone, w: 496 });
  // From the lower half it does come up, its lower edge where it was.
  assert.deepEqual(belowBar({ ...all, y: 404, h: 396 }, alone), { ...all, y: 404, h: 396 });
  assert.deepEqual(belowBar({ ...all, y: -20, h: 500 }, { ...normal, h: 396 }), { ...all, y: 0, h: 480 });
});
