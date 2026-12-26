// A selection stays in the pane it began in. All panes are siblings in one document (D115), so a drag that runs over a
// pane's edge would take the words of the next one, and its prompt bar, too.
import { useEffect, type RefObject } from "react";

/** The other panes cannot be selected from the moment the pointer leaves the pane with the button down (workspace.css `[data-selecting]`). */
export function useSelectionInPane(wall: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = wall.current;
    if (!el) return;
    let from: HTMLElement | null = null;
    const tileOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>(".na-tile") : null);
    const move = (e: PointerEvent) => {
      if (!from || "selecting" in el.dataset || tileOf(e.target) === from || !document.getSelection()?.rangeCount) return;
      el.dataset.selecting = from.dataset.selecting = "";
    };
    const end = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("blur", end);
      const tile = from;
      from = null;
      if (!tile || !("selecting" in el.dataset)) return;
      // (What it is over by now can be selected again: the selection must have an end of its own before that.)
      const s = document.getSelection();
      if (s?.anchorNode && s.focusNode && tile.contains(s.anchorNode) && !tile.contains(s.focusNode)) {
        const back = !!(s.anchorNode.compareDocumentPosition(s.focusNode) & Node.DOCUMENT_POSITION_PRECEDING);
        const within = s.anchorNode.parentElement?.closest(".cc-column, .na-files__viewer, .na-pane__body") ?? tile;
        s.setBaseAndExtent(s.anchorNode, s.anchorOffset, within, back ? 0 : within.childNodes.length);
      }
      delete el.dataset.selecting;
      delete tile.dataset.selecting;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !e.isPrimary) return;
      from = tileOf(e.target);
      if (!from) return;
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", end, true);
      window.addEventListener("pointercancel", end, true);
      window.addEventListener("blur", end);
    };
    el.addEventListener("pointerdown", down, true);
    return () => (end(), el.removeEventListener("pointerdown", down, true));
  }, [wall]);
}
