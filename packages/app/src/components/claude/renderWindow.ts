/**
 * Which part of a conversation is in the document (pure; tested in `lib/cvWindow.test.ts`).
 *
 * The transcript is a list of rows (a prompt, a text, a run of steps, a notice). Only the ones
 * around the reader are drawn: the end while they follow it, further rows as they scroll. The rest
 * costs nothing, so a frame costs the same after five minutes and after five days. Every row that
 * is not drawn is one near-edge away (`up`, `down`), and older messages than the ones in memory come
 * from the daemon after that.
 *
 * Rows are addressed by key, so the window stays on its rows while others come and go around it.
 */
import type { CvMessage } from "@neuralagent/protocol";
import { lastIndex } from "../../lib/last.ts";
import type { Piece, Turn } from "./entries.ts";
import type { PromptTurn } from "./transcriptData.ts";

/** Rows drawn at the end at first; it grows by as many until it fills the pane twice (a small pane needs few). */
export const BASE = 10;
/** Rows added at an edge while someone scrolls. */
export const STEP = 32;
/** How far the end may grow before the rows on top leave again (so that is not on every message). */
export const SLACK = 10;
/** Rows in the document at most while someone reads further up. */
export const MAX = 240;

export type Row =
  | { t: "system"; key: string; i: number; m: CvMessage }
  /** `end`: the turn's last piece; `lastText`: its last text (Copy sits there). */
  | { t: "piece"; key: string; i: number; p: Piece; e: Turn; end: boolean; lastText: boolean };

const rows = new WeakMap<PromptTurn, Row[]>();
/** What Claude did for a prompt as one flat list (the same list for the same turn). */
export function rowsOf(t: PromptTurn): Row[] {
  const have = rows.get(t);
  if (have) return have;
  const out: Row[] = [];
  for (const e of t.body) {
    if (e.t === "system") {
      out.push({ t: "system", key: e.key, i: e.m.i, m: e.m });
      continue;
    }
    const end = e.pieces.length - 1;
    const text = lastIndex(e.pieces, (p) => p.t === "text");
    e.pieces.forEach((p, n) => out.push({ t: "piece", key: p.key, i: p.i, p, e, end: n === end, lastText: n === text }));
  }
  rows.set(t, out);
  return out;
}

/** One place in the list: a prompt (`row` -1) or a row of its turn. */
export interface Unit {
  key: string;
  i: number;
  turn: number;
  row: number;
}

/**
 * `headless`: the first prompt stands for a turn whose beginning is not in memory (`withPrompt`). It is
 * drawn with any of its rows and is no place of its own: what was before the first row goes under it.
 */
export function unitsOf(turns: readonly PromptTurn[], headless = false): Unit[] {
  const out: Unit[] = [];
  turns.forEach((t, turn) => {
    if (t.user && !(headless && turn === 0 && rowsOf(t).length)) out.push({ key: t.key, i: t.user.m.i, turn, row: -1 });
    rowsOf(t).forEach((r, row) => out.push({ key: r.key, i: r.i, turn, row }));
  });
  return out;
}

/** A turn as it is drawn: all of it, or the rows inside the window (its prompt always). */
export interface TurnSlice {
  t: PromptTurn;
  rows: Row[];
  /** From its first row on. */
  whole: boolean;
  /** The turn goes on below the window. */
  open: boolean;
}

export function slice(turns: readonly PromptTurn[], units: readonly Unit[], from: number, to: number): TurnSlice[] {
  const a = units[from];
  const b = units[to - 1];
  if (!a || !b) return [];
  const out: TurnSlice[] = [];
  for (let n = a.turn; n <= b.turn; n++) {
    const t = turns[n]!;
    const all = rowsOf(t);
    const start = n === a.turn ? Math.max(0, a.row) : 0;
    const end = n === b.turn ? b.row + 1 : all.length;
    out.push({ t, rows: start === 0 && end === all.length ? all : all.slice(start, end), whole: start === 0, open: end < all.length });
  }
  return out;
}

/** A place that outlives its row: when the row is gone (merged into a longer one), its position is left. */
interface Mark {
  key: string;
  i: number;
}
const markOf = (u: Unit | undefined): Mark | null => (u ? { key: u.key, i: u.i } : null);

export class RenderWindow {
  /** Rows the end keeps: more in a tall pane of short rows. */
  private base = BASE;
  /** First and last drawn row; null: the window's own place at the end. */
  private from: Mark | null = null;
  private to: Mark | null = null;

  /** Index of the first row; the row it went into when it is gone; -1 without a mark. */
  private first(units: readonly Unit[]): number {
    const m = this.from;
    if (!m) return -1;
    const at = units.findIndex((u) => u.key === m.key);
    return at >= 0 ? at : Math.max(0, lastIndex(units, (u) => u.i < m.i));
  }
  /** Index after the last row. */
  private end(units: readonly Unit[]): number {
    const m = this.to;
    if (!m) return units.length;
    const at = units.findIndex((u) => u.key === m.key);
    return (at >= 0 ? at : lastIndex(units, (u) => u.i <= m.i)) + 1 || units.length;
  }

  /** The rows to draw, `[from, to)`. The same answer for the same rows. */
  at(units: readonly Unit[], pinned: boolean): { from: number; to: number } {
    if (pinned) this.to = null;
    let to = this.end(units);
    let from = this.first(units);
    // Not placed yet, or the end moved on: the window's own size.
    if (from < 0 || from >= to || (pinned && to - from > this.base + SLACK)) from = Math.max(0, to - this.base);
    // Someone reads further up while the agent goes on: what comes now waits below the window.
    if (!pinned && to - from > MAX) to = from + MAX;
    this.from = markOf(units[from]);
    this.to = to < units.length ? markOf(units[to - 1]) : null;
    return { from, to };
  }

  /** The reader comes near the first row. */
  up(units: readonly Unit[], pinned: boolean) {
    const { from, to } = this.at(units, pinned);
    const next = Math.max(0, from - (pinned ? BASE : STEP));
    if (pinned) this.base = Math.min(MAX, Math.max(this.base, to - next));
    this.from = markOf(units[next]);
  }

  /** …near the last one. */
  down(units: readonly Unit[]) {
    const { from, to } = this.at(units, false);
    const next = Math.min(units.length, to + STEP);
    this.to = next < units.length ? markOf(units[next - 1]) : null;
    // Rows far above make room (the caller keeps the reader's line in place).
    if (next - from > MAX) this.from = markOf(units[next - MAX]);
  }

  /** Another conversation: at its end. */
  reset() {
    this.from = null;
    this.to = null;
    this.base = BASE;
  }
}
