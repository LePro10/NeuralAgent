// The wall of one tab: its panes and the dividers between them (lib/layout.ts holds the split tree,
// the daemon stores it; lib/boxes.ts says where each pane stands).
//
// All panes are siblings on one flat wall, in an order that never changes for a pane that is there:
// a split, a close, a drop or a grid gives the panes other boxes and nothing else, so no terminal,
// chat or preview is ever built again, and the frames travel to their new places together
// (workspace/wallMotion.ts). A closed pane stays until its frame has gone into the seam.
//
// A divider is the gap between two panes. Drag it (Escape puts it back), double-click it to even the
// split out, or focus it (Tab) and use the arrow keys (Shift: bigger steps; Enter evens out). The
// sizes are saved once, on release. A zoomed pane covers the wall; the others stay mounted under it.
import type { LayoutNode } from "@neuralagent/protocol";
import { memo, useContext, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { ALONE, WHOLE, belowBar, css, fold, layOut, nearest, px, roomPx, steady, type Box, type Px, type Seam, type Units } from "../lib/boxes";
import { leastShare, moveDivider, panes } from "../lib/layout";
import { Pane } from "./Pane";
import { settle } from "./desktop/settling";
import { useSelectionInPane } from "./workspace/selection";
import { WallMotion, canMove, hold, type Move } from "./workspace/wallMotion";
import type { PaneActions } from "./workspace/useWorkspace";
import { WallFlag, WallShownContext } from "./workspace/wallShown";

export interface TreeCtx {
  workspaceId: string;
  focused: string;
  zoomed?: string;
  /** The pane that has the workspace to itself: the window's toolbar is its header. */
  alone: string | null;
  /** Panes that draw without WebGL (webglBudget.ts). */
  plain: ReadonlySet<string>;
  /** Pane ids in reading order (⌘1 … ⌘9). */
  order: string[];
  /** The number a pane's header adds when another pane's agent has the same name (twins.ts). */
  twins: ReadonlyMap<string, number>;
  actions: (paneId: string) => PaneActions;
  onSizes: (splitId: string, sizes: number[]) => void;
}

type PaneNode = Extract<LayoutNode, { type: "pane" }>;
const STEP = 0.02;
const BIG_STEP = 0.1;

const place = (b: Box): CSSProperties => ({ left: css(b.x), top: css(b.y), width: css(b.w), height: css(b.h) });
const withSizes = (n: LayoutNode, split: string, sizes: number[]): LayoutNode =>
  n.type === "pane" ? n : { ...n, sizes: n.id === split ? sizes : n.sizes, children: n.children.map((c) => withSizes(c, split, sizes)) };

export function PaneTree({ node: root, ctx }: { node: LayoutNode; ctx: TreeCtx }) {
  const wall = useRef<HTMLDivElement>(null);
  const shown = useContext(WallShownContext);
  const tiles = useRef(new Map<string, HTMLDivElement>());
  const [motion] = useState(() => new WallMotion());
  /** The divider in the hand: its split's sizes until it is let go. */
  const [held, setHeld] = useState<{ split: string; index: number; sizes: number[] } | null>(null);

  const { boxes, seams } = useMemo(() => layOut(held ? withSizes(root, held.split, held.sizes) : root), [root, held]);
  const nodes = useMemo(() => new Map(panes(root).map((p) => [p.id, p])), [root]);

  // Who stands in the page, in which order, and who is on the way out. Settled while rendering, so
  // a closed pane is never taken out of the page and put back.
  const [stage, setStage] = useState(() => ({ nodes, order: [...ctx.order], going: new Map<string, PaneNode>() }));
  let { order, going } = stage;
  if (stage.nodes !== nodes) {
    going = new Map([...stage.going].filter(([id]) => !nodes.has(id)));
    if (shown.get() && canMove()) for (const [id, n] of stage.nodes) if (!nodes.has(id)) going.set(id, n);
    order = steady(order, [...ctx.order, ...going.keys()]);
    setStage({ nodes, order, going });
  }

  const boxOf = (id: string): Box => (ctx.zoomed === id ? WHOLE : ctx.alone === id ? ALONE : boxes.get(id)!);
  const last = useRef<{ raw: ReadonlyMap<string, Box>; at: Map<string, Box>; zoomed?: string } | null>(null);
  const leavingTo = useRef(new Map<string, Px>());
  const byHand = useRef(false);

  useLayoutEffect(() => {
    const was = last.current;
    const now = { raw: boxes, at: new Map([...boxes.keys()].map((id) => [id, boxOf(id)])), zoomed: ctx.zoomed };
    last.current = now;
    if (!was || byHand.current) return;
    settle();
    const done = () => {
      leavingTo.current.clear();
      setStage((s) => (s.going.size ? { ...s, going: new Map(), order: s.order.filter((id) => s.nodes.has(id)) } : s));
    };
    // One pane in place of another over the whole wall is another place, as another tab is: a cut.
    const other = !!was.zoomed && !!ctx.zoomed && was.zoomed !== ctx.zoomed;
    if (!shown.get() || !canMove() || other) {
      motion.stop();
      return done();
    }
    const u = unitsOf(wall.current!);
    const inPx = (m: ReadonlyMap<string, Box>) => new Map([...m].map(([id, b]) => [id, px(b, u)] as const));
    const [then, there] = [inPx(was.at), inPx(now.at)];
    const [thenRaw, thereRaw] = [inPx(was.raw), inPx(now.raw)];
    // The panes that are there before and after, in both layouts.
    const both = (m: ReadonlyMap<string, Px>) => new Map([...m].filter(([id]) => thenRaw.has(id) && thereRaw.has(id)));
    const moves: Move[] = [];
    const seen = (id: string) => motion.seen(tiles.current.get(id)!);
    for (const [id, to] of there) {
      const el = tiles.current.get(id);
      if (!el) continue;
      let from = seen(id) ?? then.get(id);
      if (!from) {
        const by = nearest(to, both(then));
        from = by ? fold(to, there.get(by)!, seen(by) ?? then.get(by)!, u.gap) : to;
      }
      moves.push({ el, from: belowBar(from, to), to, at: now.at.get(id), over: id === ctx.focused || id === was.zoomed || id === ctx.zoomed });
    }
    for (const id of going.keys()) {
      const el = tiles.current.get(id);
      const from = el && (seen(id) ?? then.get(id));
      if (!from) continue;
      let to = leavingTo.current.get(id);
      if (!to) {
        const raw = thenRaw.get(id)!;
        const by = nearest(raw, both(thereRaw));
        to = by ? fold(raw, thenRaw.get(by)!, thereRaw.get(by)!, u.gap) : from;
        leavingTo.current.set(id, to);
      }
      moves.push({ el, from, to, over: id === was.zoomed });
    }
    const covered = ctx.zoomed && ctx.zoomed !== was.zoomed ? [...tiles.current].filter(([id]) => id !== ctx.zoomed).map(([, el]) => el) : [];
    motion.play(moves, covered, u, done);
    // What the boxes are made of; the rest is read as it is at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxes, ctx.zoomed, ctx.alone]);
  useLayoutEffect(() => () => motion.stop(), [motion]);
  useSelectionInPane(wall);

  const startDrag = (seam: Seam) => (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const row = seam.dir === "row";
    const room = roomPx(seam, unitsOf(wall.current!));
    const least = leastShare(seam.sizes, seam.index, room);
    const start = row ? e.clientX : e.clientY;
    let to = start;
    let frame = 0;
    byHand.current = true;
    motion.stop();
    setHeld({ split: seam.split, index: seam.index, sizes: seam.sizes });
    // A terminal fits itself once, when the divider is let go; words wrap along.
    const thaw = hold([...tiles.current.values()].filter((t) => t.querySelector(".xterm")));
    const sizes = () => moveDivider(seam.sizes, seam.index, (to - start) / room, least);
    const move = (ev: PointerEvent) => {
      to = row ? ev.clientX : ev.clientY;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        setHeld({ split: seam.split, index: seam.index, sizes: sizes() });
      });
    };
    const end = (keep: boolean) => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", drop);
      handle.removeEventListener("lostpointercapture", up);
      handle.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", up);
      window.removeEventListener("keydown", onEscape, true);
      cancelAnimationFrame(frame);
      thaw();
      setHeld(null);
      if (keep && to !== start) ctx.onSizes(seam.split, sizes());
      byHand.current = false;
    };
    const up = () => end(true);
    const drop = (ev: PointerEvent) => {
      to = row ? ev.clientX : ev.clientY;
      up();
    };
    const cancel = () => end(false);
    const onEscape = (ev: globalThis.KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      cancel();
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", drop);
    handle.addEventListener("lostpointercapture", up);
    handle.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", up);
    window.addEventListener("keydown", onEscape, true);
  };

  return (
    <div ref={wall} className="na-wall">
      {order.map((id) => {
        const node = nodes.get(id) ?? going.get(id);
        if (!node) return null;
        const leaving = !nodes.has(id);
        return (
          <Tile
            key={id}
            node={node}
            ctx={ctx}
            // On its way out it keeps the place it had; the motion takes it from there.
            at={leaving ? null : boxOf(id)}
            tiles={tiles.current}
          />
        );
      })}
      {!ctx.zoomed &&
        seams.map((s) => <Divider key={s.key} seam={s} dragging={held?.split === s.split && held.index === s.index} onStart={startDrag(s)} onSizes={ctx.onSizes} room={() => roomPx(s, unitsOf(wall.current!))} />)}
    </div>
  );
}

/** The wall's size and its two units, in px (`.na-wall` keeps them where they compute to lengths). */
function unitsOf(el: HTMLElement): Units {
  const s = getComputedStyle(el);
  return { width: parseFloat(s.width), height: parseFloat(s.height), gap: parseFloat(s.columnGap) || 0, over: parseFloat(s.rowGap) || 0 };
}

function Tile({ node, ctx, at, tiles }: { node: PaneNode; ctx: TreeCtx; at: Box | null; tiles: Map<string, HTMLDivElement> }) {
  const leaving = !at;
  const zoomed = ctx.zoomed === node.id;
  const alone = ctx.alone === node.id;
  const behind = !!ctx.zoomed && !zoomed && !leaving;
  const lastAt = useRef(at);
  if (at) lastAt.current = at;
  // Behind a zoomed pane nobody sees this one: for its content that is the same as a wall that is not in
  // front (chats draw nothing, no light runs), and it is back in the frame that shows it.
  const wall = useContext(WallShownContext);
  const [shown] = useState(() => new WallFlag(wall.get() && !behind));
  useLayoutEffect(() => {
    const set = () => shown.set(wall.get() && !behind);
    set();
    return wall.subscribe(set);
  }, [wall, shown, behind]);
  // Back from behind it: as it was, in its first frame (workspace.css `[data-back]`).
  const box = useRef<HTMLDivElement | null>(null);
  const wasBehind = useRef(behind);
  useLayoutEffect(() => {
    const back = wasBehind.current && !behind;
    wasBehind.current = behind;
    const el = box.current;
    if (!back || !el) return;
    el.dataset.back = "";
    let raf = requestAnimationFrame(() => (raf = requestAnimationFrame(() => delete el.dataset.back)));
    return () => (cancelAnimationFrame(raf), void delete el.dataset.back);
  }, [behind]);
  return (
    <div
      ref={(el) => {
        box.current = el;
        if (el) tiles.set(node.id, el);
        return () => void tiles.delete(node.id);
      }}
      className="na-tile"
      style={place(lastAt.current!)}
      data-zoomed={zoomed || undefined}
      data-alone={alone || undefined}
      data-behind={behind || undefined}
      data-leaving={leaving || undefined}
      inert={leaving || behind}
    >
      <WallShownContext.Provider value={shown}>
        <Pane
          workspaceId={ctx.workspaceId}
          paneId={node.id}
          content={node.content}
          focused={ctx.focused === node.id}
          zoomed={zoomed}
          alone={alone}
          single={ctx.order.length === 1}
          leaving={leaving}
          webgl={!ctx.plain.has(node.id)}
          index={ctx.order.indexOf(node.id)}
          twin={ctx.twins.get(node.id)}
          actions={ctx.actions(node.id)}
        />
      </WallShownContext.Provider>
    </div>
  );
}

const Divider = memo(function Divider({ seam, dragging, onStart, onSizes, room }: { seam: Seam; dragging: boolean; onStart: (e: RPointerEvent<HTMLDivElement>) => void; onSizes: TreeCtx["onSizes"]; room: () => number }) {
  const row = seam.dir === "row";
  const even = () => onSizes(seam.split, seam.sizes.map(() => 1 / seam.sizes.length));
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === (row ? "ArrowRight" : "ArrowDown") ? 1 : e.key === (row ? "ArrowLeft" : "ArrowUp") ? -1 : 0;
    if (!by && e.key !== "Enter") return;
    e.preventDefault();
    if (!by) return even();
    onSizes(seam.split, moveDivider(seam.sizes, seam.index, by * (e.shiftKey ? BIG_STEP : STEP), leastShare(seam.sizes, seam.index, room())));
  };
  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={row ? "vertical" : "horizontal"}
      aria-label={row ? "Resize the panes beside each other" : "Resize the panes above each other"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(seam.sizes.slice(0, seam.index + 1).reduce((a, b) => a + b, 0) * 100)}
      title="Drag to resize · double-click to even out"
      className="na-divider"
      style={place(seam.box)}
      data-dragging={dragging || undefined}
      onPointerDown={onStart}
      onDoubleClick={even}
      onKeyDown={onKeyDown}
    >
      <span className="na-divider__grip" aria-hidden />
    </div>
  );
});
