import assert from "node:assert/strict";
import { test } from "node:test";
import { travel } from "./travel.ts";

const part = (left: number, width: number, of?: string, id?: string) => ({ left, width, of, id });
type P = ReturnType<typeof part>;
const inside = (a: P, b: P) => a.of === b.id && b.id !== undefined;

test("a pane, its centred column and its tools each travel their own way", () => {
  // The sidebar opens: the pane loses 248 px on its left, the column half of that, the tools stand.
  const list = [
    { was: part(8, 1424, undefined, "pane"), is: part(256, 1176, undefined, "pane") },
    { was: part(340, 760, "pane"), is: part(464, 760, "pane") },
    { was: part(1300, 120, "pane"), is: part(1300, 120, "pane") },
  ];
  const t = travel(list, inside);
  assert.deepEqual(t[0], { dx: -248, dw: 248 });
  // On its way with the pane it only makes up the difference.
  assert.equal(t[1]!.dx, 124);
  assert.equal(t[2]!.dx, 248);
});

test("what did not move does not move", () => {
  assert.deepEqual(travel([{ was: part(10, 50), is: part(10, 50) }], inside), [{ dx: 0, dw: 0 }]);
});
