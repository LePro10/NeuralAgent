// Where every pane of a tab stands: the split tree (lib/layout.ts) as boxes on one flat wall.
//
// The panes are siblings, each in its own box, so no change of the tree ever builds a pane again or
// moves it in the page: a terminal keeps its screen, a preview its page (an iframe that changes its
// place in the DOM loads anew). And as every box is one sum of the same units, all of them can move
// to their new places together with the gaps between them unchanged.
import type { LayoutNode } from "@neuralagent/protocol";

/** A length on the wall: a share of its width (or height), so many gaps, so many times the room under the toolbar. */
export interface Span {
  part: number;
  gaps: number;
  /** Only the pane that has the workspace to itself: it reaches up under the toolbar. */
  over?: number;
}
export interface Box {
  x: Span;
  y: Span;
  w: Span;
  h: Span;
}
/** The gap between two neighbours of a split: its divider. */
export interface Seam {
  /** Unique on the wall: the split and which of its gaps. */
  key: string;
  split: string;
  index: number;
  dir: "row" | "column";
  sizes: number[];
  box: Box;
  /** The room the split shares out along its direction, without its gaps. */
  room: Span;
}

const add = (a: Span, b: Span): Span => ({ part: a.part + b.part, gaps: a.gaps + b.gaps });
const GAP: Span = { part: 0, gaps: 1 };
const NONE: Span = { part: 0, gaps: 0 };
const ALL: Span = { part: 1, gaps: 0 };

/** The whole wall (a zoomed pane), and the wall up to the window's edge (a pane alone). */
export const WHOLE: Box = { x: NONE, y: NONE, w: ALL, h: ALL };
export const ALONE: Box = { x: NONE, y: { part: 0, gaps: 0, over: -1 }, w: ALL, h: { part: 1, gaps: 0, over: 1 } };

export function layOut(root: LayoutNode): { boxes: Map<string, Box>; seams: Seam[] } {
  const boxes = new Map<string, Box>();
  const seams: Seam[] = [];
  const walk = (n: LayoutNode, box: Box) => {
    if (n.type === "pane") return void boxes.set(n.id, box);
    const row = n.dir === "row";
    const all = row ? box.w : box.h;
    const count = n.children.length;
    const room: Span = { part: all.part, gaps: all.gaps - (count - 1) };
    const shares = n.children.map((_, i) => n.sizes[i] ?? 1 / count);
    const sum = shares.reduce((a, b) => a + b, 0) || 1;
    let at = row ? box.x : box.y;
    n.children.forEach((child, i) => {
      if (i > 0) {
        seams.push({ key: `${n.id}:${i - 1}`, split: n.id, index: i - 1, dir: n.dir, sizes: shares.map((s) => s / sum), box: row ? { ...box, x: at, w: GAP } : { ...box, y: at, h: GAP }, room });
        at = add(at, GAP);
      }
      const share = shares[i]! / sum;
      const size: Span = { part: room.part * share, gaps: room.gaps * share };
      walk(child, row ? { ...box, x: at, w: size } : { ...box, y: at, h: size });
      at = add(at, size);
    });
  };
  walk(root, WHOLE);
  return { boxes, seams };
}

const short = (n: number) => Number(n.toFixed(5));
/** As CSS, on the wall (`.na-wall` in workspace.css has the units). */
export const css = (s: Span): string => `calc(${short(s.part * 100)}% + ${short(s.gaps)} * var(--na-gap)${s.over ? ` + ${s.over} * var(--na-over)` : ""})`;

export interface Px {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Units {
  width: number;
  height: number;
  gap: number;
  over: number;
}
const length = (s: Span, all: number, u: Units) => s.part * all + s.gaps * u.gap + (s.over ?? 0) * u.over;
export const px = (b: Box, u: Units): Px => ({ x: length(b.x, u.width, u), y: length(b.y, u.height, u), w: length(b.w, u.width, u), h: length(b.h, u.height, u) });
export const roomPx = (s: Seam, u: Units) => length(s.room, s.dir === "row" ? u.width : u.height, u);

/**
 * Where a pane that is only on one side of a change comes from, or goes to: nothing at the seam
 * beside its neighbour. `mine`: its box where it is there. `near`: the neighbour's box at that same
 * time, `then`: the neighbour's box at the other time. The neighbour's edge and this one's then
 * travel together, with the gap between them kept.
 */
export function fold(mine: Px, near: Px, then: Px, gap: number): Px {
  const axis = (at: number, size: number, nearAt: number, nearSize: number, thenAt: number, thenSize: number): [number, number] => {
    if (at >= nearAt + nearSize - 1) return [thenAt + thenSize + gap, 0];
    if (at + size <= nearAt + 1) return [thenAt - gap, 0];
    return [at, size];
  };
  const [x, w] = axis(mine.x, mine.w, near.x, near.w, then.x, then.w);
  const [y, h] = axis(mine.y, mine.h, near.y, near.h, then.y, then.h);
  return { x, y, w, h };
}

/**
 * A pane that stops having the workspace to itself has a header of its own again, and one that begins to has none:
 * the room under the toolbar is its, or not, from the first frame. An edge that travelled there would take one header
 * through the other. (`from`: where the way begins, so only what happens below the toolbar is a way.)
 */
export function belowBar(from: Px, to: Px): Px {
  const y = to.y < 0 ? (from.y < 1 ? to.y : from.y) : Math.max(0, from.y);
  return { ...from, y, h: from.h + from.y - y };
}

/** The box (by id) that covers the middle of `of`, else the one nearest to it: whose room was taken, or who gets it. */
export function nearest(of: Px, boxes: ReadonlyMap<string, Px>): string | null {
  const cx = of.x + of.w / 2;
  const cy = of.y + of.h / 2;
  let best: string | null = null;
  let least = Infinity;
  for (const [id, b] of boxes) {
    const far = Math.hypot(Math.max(b.x - cx, 0, cx - b.x - b.w), Math.max(b.y - cy, 0, cy - b.y - b.h));
    if (far < least) [best, least] = [id, far];
  }
  return best;
}

/**
 * The order the panes stand in the page: whoever is there keeps his place (React would move the
 * node, and a preview in it would load again); a new one comes in after its neighbour before it in `next`.
 */
export function steady(before: readonly string[], next: readonly string[]): string[] {
  const now = new Set(next);
  const out = before.filter((id) => now.has(id));
  const have = new Set(out);
  next.forEach((id, i) => {
    if (have.has(id)) return;
    const after = i > 0 ? out.indexOf(next[i - 1]!) : -1;
    out.splice(after + 1, 0, id);
    have.add(id);
  });
  return out;
}
