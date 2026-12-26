// Dragging a pane by its header: onto another pane's middle the two change places, onto one of its edges the
// pane moves beside it (lib/layout.ts `movePane`). Pointer events with capture (a browser pane's
// iframe would swallow the moves of a native drag), a small glass capsule under the pointer, and
// the drop zone drawn by the pane under it (wsUi.ts `drag.over`). Escape cancels.
import { Glass } from "fluid-goo";
import { type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { dropEdgeAt, type DropEdge } from "../../lib/layout";
import { useWsUi } from "./wsUi";

/** Controls in a header keep their clicks; anything else in it starts a drag (the title too: a
 *  click or double-click on it never moves far enough to become one). */
const NO_DRAG = "input, textarea, select, a[href], [role=radiogroup], [role=menuitem], [role=toolbar], [contenteditable=true]";
const control = (t: Element) => !!t.closest(NO_DRAG) || !!t.closest("button:not(.fg-inline-edit__read)");
const THRESHOLD = 6;

/** The capsule, where the pointer is, and what the capsule says (the dragged pane's symbol and title). */
let ghost: HTMLDivElement | null = null;
let at = { x: 0, y: 0 };
let labelNode: ReactNode = null;
const follow = () => {
  if (ghost) ghost.style.transform = `translate3d(${at.x + 14}px, ${at.y + 10}px, 0)`;
};

export function startPaneDrag(e: RPointerEvent<HTMLElement>, paneId: string, label: ReactNode, onDrop: (target: string, edge: DropEdge) => void) {
  if (e.button !== 0 || control(e.target as Element)) return;
  const head = e.currentTarget;
  const x0 = e.clientX;
  const y0 = e.clientY;
  const id = e.pointerId;
  let started = false;
  let over: { pane: string; edge: DropEdge } | null = null;
  const ui = useWsUi.getState();

  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== id) return;
    at = { x: ev.clientX, y: ev.clientY };
    if (!started) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < THRESHOLD) return;
      started = true;
      head.setPointerCapture(id);
      labelNode = label;
      ui.setDrag({ from: paneId, over: null });
      document.body.dataset.paneDrag = "";
    }
    follow();
    const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-pane-id]");
    const target = el?.dataset.paneId;
    let next: typeof over = null;
    if (el && target && target !== paneId) {
      const r = el.getBoundingClientRect();
      next = { pane: target, edge: dropEdgeAt((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height) };
    }
    if (next?.pane !== over?.pane || next?.edge !== over?.edge) {
      over = next;
      ui.setDrag({ from: paneId, over });
    }
  };
  const end = (drop: boolean) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", onCancel);
    if (head.hasPointerCapture(id)) head.releasePointerCapture(id);
    delete document.body.dataset.paneDrag;
    if (!started) return;
    ui.setDrag(null);
    if (drop && over) onDrop(over.pane, over.edge);
  };
  const onUp = () => end(true);
  const onCancel = () => end(false);
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape" || !started) return;
    ev.preventDefault();
    ev.stopPropagation();
    end(false);
  };
  // On the window: the pointer leaves the 36 px header long before it has moved far enough to
  // count as a drag (the header captures it only then, so a click on the title stays a click).
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", onCancel);
}

/**
 * The capsule under the pointer while a pane is dragged: only then in the page, only in the
 * workspace in front, and from its first frame at the pointer.
 */
export function DragGhost() {
  const from = useWsUi((s) => s.drag?.from);
  if (!from) return null;
  return (
    <div
      ref={(el) => {
        ghost = el;
        follow();
      }}
      className="na-drag-ghost"
      aria-hidden
    >
      <Glass radius="full" className="na-drag-ghost__glass">
        <span className="na-drag-ghost__label">{labelNode}</span>
      </Glass>
    </div>
  );
}
