import assert from "node:assert/strict";
import { test } from "node:test";
import type { CvBlock, CvMessage } from "@neuralagent/protocol";
import { toEntries } from "../components/claude/entries.ts";
import { BASE, MAX, RenderWindow, SLACK, slice, STEP, unitsOf, type Unit } from "../components/claude/renderWindow.ts";
import { promptTurns } from "../components/claude/transcriptData.ts";

const units = (from: number, to: number): Unit[] => Array.from({ length: to - from }, (_, n) => ({ key: `k${from + n}`, i: from + n, turn: 0, row: n }));

test("the end is drawn, and stays bounded while the agent goes on", () => {
  const w = new RenderWindow();
  assert.deepEqual(w.at(units(0, 10), true), { from: 0, to: 10 });
  for (let n = 11; n < 3000; n++) {
    const { from, to } = w.at(units(0, n), true);
    assert.equal(to, n);
    assert.ok(to - from <= BASE + SLACK && to - from >= Math.min(n, BASE));
  }
});

test("a tall pane asks for more, and keeps it", () => {
  const w = new RenderWindow();
  w.at(units(0, 200), true);
  w.up(units(0, 200), true);
  assert.deepEqual(w.at(units(0, 200), true), { from: 200 - BASE - STEP, to: 200 });
  const later = w.at(units(0, 600), true);
  assert.equal(600 - later.from, BASE + STEP);
});

test("a reader further up keeps their rows while new ones come and old ones leave memory", () => {
  const w = new RenderWindow();
  const u = units(0, 500);
  w.at(u, true);
  w.up(u, false);
  const { from } = w.at(u, false);
  // 100 rows left memory on top, 300 came at the end.
  const v = units(100, 800);
  const now = w.at(v, false);
  assert.equal(v[now.from]!.key, u[from]!.key);
  assert.equal(now.to - now.from, MAX);
  // …which come as the reader goes down; the rows far above make room.
  let r = now;
  for (let n = 0; n < 50 && r.to < v.length; n++) {
    w.down(v);
    const next = w.at(v, false);
    assert.ok(next.to > r.to && next.to - next.from <= MAX && next.from < r.to);
    r = next;
  }
  assert.equal(r.to, v.length);
  // At the end again: the window's own size.
  assert.deepEqual(w.at(v, true), { from: v.length - BASE, to: v.length });
});

test("a first row that went into a longer one is found again by its position", () => {
  const w = new RenderWindow();
  const u = units(100, 220);
  w.at(u, true);
  for (let n = 0; n < 5; n++) w.up(u, false);
  assert.equal(w.at(u, false).from, 0);
  // Older messages came; the run that began at 100 begins at 96 now and has another key.
  const v = [...units(0, 97), ...units(101, 220)];
  const { from } = w.at(v, false);
  assert.equal(v[from]!.key, "k96");
});

test("slices: whole turns stay the same list, the first one may begin in its middle", () => {
  let i = 0;
  const m = (role: "user" | "assistant", text: string) => ({ i: i++, id: `m${i}`, role, ts: i, blocks: [{ k: "text", text } as CvBlock] }) as CvMessage;
  const turns = promptTurns(toEntries([m("user", "a"), m("assistant", "1"), m("assistant", "2"), m("user", "b"), m("assistant", "3")]));
  const u = unitsOf(turns);
  assert.equal(u.length, 5);
  const all = slice(turns, u, 0, 5);
  assert.deepEqual(all.map((s) => [s.rows.length, s.whole, s.open]), [[2, true, false], [1, true, false]]);
  assert.equal(slice(turns, u, 0, 5)[0]!.rows, all[0]!.rows);
  assert.deepEqual(slice(turns, u, 2, 4).map((s) => [s.t.key, s.rows.length, s.whole, s.open]), [["m1", 1, false, false], ["m4", 0, true, true]]);
  // The first prompt stands for a turn that is not all there: it is no place of its own.
  assert.equal(unitsOf(turns, true).length, 4);
});
