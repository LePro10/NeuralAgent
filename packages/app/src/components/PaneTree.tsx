// The tiling tree of one tab: splits with dividers, panes at the leaves (lib/layout.ts holds the
// tree; the daemon stores it). Panes keep their React identity across re-layouts (keyed by id).
//
// A divider is the gap between two panes. Drag it (the sizes are written to the DOM while you drag,
// the panes' content keeps its size until release, and the sizes are saved once on release), double-click it to even the split out, or focus it (Tab) and use the
// arrow keys (Shift: bigger steps; Enter evens out). A zoomed pane covers the tab; the others stay
// mounted and hidden, so their terminals keep their state.
import type { LayoutNode } from "@neuralagent/protocol";
import { memo, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from "react";
import { moveDivider } from "../lib/layout";
import { Pane } from "./Pane";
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

/** While a divider moves, the panes beside it keep their content at its old size (clipped, or with
 *  room to spare) and the frames alone follow the pointer: a terminal refits and a chat reflows
 *  once, on release, not on every frame (16 refits a frame took a WebKit frame to 200 ms). */
function freeze(cells: (HTMLElement | null | undefined)[]): () => void {
  const bodies = cells.flatMap((c) => (c ? [...c.querySelectorAll<HTMLElement>(".na-pane__body")] : []));
  const sizes = bodies.map((b) => b.getBoundingClientRect());
  bodies.forEach((b, k) => {
    b.style.flex = "none";
    b.style.width = `${sizes[k].width}px`;
    b.style.height = `${sizes[k].height}px`;
  });
  return () =>
    bodies.forEach((b) => {
      b.style.flex = "";
      b.style.width = "";
      b.style.height = "";
    });
}

const STEP = 0.02;
const BIG_STEP = 0.1;

export function PaneTree({ node, ctx }: { node: LayoutNode; ctx: TreeCtx }) {
  return node.type === "pane" ? <Tile node={node} ctx={ctx} /> : <Split node={node} ctx={ctx} />;
}

function Tile({ node, ctx }: { node: Extract<LayoutNode, { type: "pane" }>; ctx: TreeCtx }) {
  const zoomed = ctx.zoomed === node.id;
  const behind = !!ctx.zoomed && !zoomed;
  // Behind a zoomed pane nobody sees this one: for its content that is the same as a wall that is not in
  // front (chats draw nothing, no light runs), and it is back in the frame that shows it.
  const wall = useContext(WallShownContext);
  const [shown] = useState(() => new WallFlag(wall.get() && !behind));
  useLayoutEffect(() => {
    const set = () => shown.set(wall.get() && !behind);
    set();
    return wall.subscribe(set);
  }, [wall, shown, behind]);
  return (
    <div className="na-tile" data-zoomed={zoomed || undefined} data-alone={ctx.alone === node.id || undefined} data-behind={behind || undefined}>
      <WallShownContext.Provider value={shown}>
        <Pane
          workspaceId={ctx.workspaceId}
          paneId={node.id}
          content={node.content}
          focused={ctx.focused === node.id}
          zoomed={zoomed}
          alone={ctx.alone === node.id}
          webgl={!ctx.plain.has(node.id)}
          index={ctx.order.indexOf(node.id)}
          twin={ctx.twins.get(node.id)}
          actions={ctx.actions(node.id)}
        />
      </WallShownContext.Provider>
    </div>
  );
}

const Split = memo(function Split({ node, ctx }: { node: Extract<LayoutNode, { type: "split" }>; ctx: TreeCtx }) {
  const box = useRef<HTMLDivElement>(null);
  const cells = useRef<(HTMLDivElement | null)[]>([]);
  // Sizes we sent until the daemon's echo arrives (no snap back in between).
  const [held, setHeld] = useState<number[] | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const sizes = held ?? node.sizes;
  const sizesKey = node.sizes.join(",");
  useEffect(() => setHeld(null), [sizesKey]);
  const row = node.dir === "row";

  const commit = (next: number[]) => {
    setHeld(next);
    ctx.onSizes(node.id, next);
  };

  const startDrag = (i: number) => (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = box.current;
    if (!el) return;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    const total = row ? rect.width : rect.height;
    const start = row ? e.clientX : e.clientY;
    const base = [...sizes];
    let cur = base;
    let frame = 0;
    setDragging(i);
    const thaw = freeze([cells.current[i], cells.current[i + 1]]);
    const write = () => {
      frame = 0;
      cur.forEach((s, j) => {
        const c = cells.current[j];
        if (c) c.style.flexGrow = String(s);
      });
    };
    const move = (ev: PointerEvent) => {
      cur = moveDivider(base, i, ((row ? ev.clientX : ev.clientY) - start) / total);
      if (!frame) frame = requestAnimationFrame(write);
    };
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      if (frame) cancelAnimationFrame(frame);
      write();
      thaw();
      setDragging(null);
      if (cur !== base) commit(cur);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  };

  const even = () => commit(node.children.map(() => 1 / node.children.length));
  const onKey = (i: number) => (e: KeyboardEvent<HTMLDivElement>) => {
    const back = row ? "ArrowLeft" : "ArrowUp";
    const fwd = row ? "ArrowRight" : "ArrowDown";
    if (e.key === "Enter") {
      e.preventDefault();
      even();
      return;
    }
    if (e.key !== back && e.key !== fwd) return;
    e.preventDefault();
    const step = (e.shiftKey ? BIG_STEP : STEP) * (e.key === fwd ? 1 : -1);
    commit(moveDivider(sizes, i, step));
  };

  return (
    <div ref={box} className="na-split" data-dir={node.dir}>
      {node.children.map((child, i) => (
        <div key={child.id} className="contents">
          {i > 0 && (
            <div
              role="separator"
              tabIndex={0}
              aria-orientation={row ? "vertical" : "horizontal"}
              aria-label={row ? "Resize the panes beside each other" : "Resize the panes above each other"}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round((sizes.slice(0, i).reduce((a, b) => a + b, 0)) * 100)}
              title="Drag to resize · double-click to even out"
              className="na-divider"
              data-dragging={dragging === i - 1 || undefined}
              onPointerDown={startDrag(i - 1)}
              onDoubleClick={even}
              onKeyDown={onKey(i - 1)}
            >
              <span className="na-divider__grip" aria-hidden />
            </div>
          )}
          <div
            ref={(el) => {
              cells.current[i] = el;
            }}
            className="na-split__cell"
            style={{ flexGrow: sizes[i] ?? 1 }}
          >
            <PaneTree node={child} ctx={ctx} />
          </div>
        </div>
      ))}
    </div>
  );
});
