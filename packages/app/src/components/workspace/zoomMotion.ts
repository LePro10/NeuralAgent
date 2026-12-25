// A pane that zooms grows out of its place in the wall, and goes back into it. Growing: the pane is
// laid out at its full size at once and a clip opens from its old frame, so nothing in it is scaled
// or laid out twice. Going back: the wall already stands, and a plain pane surface closes over it
// down to the frame the pane went to. One clip on one element per frame; nothing with reduced motion.
import { prefersReducedMotion } from "fluid-goo";
import { useLayoutEffect, useRef, type RefObject } from "react";

/** Long enough to see where it comes from; the wall behind waits as long (workspace.css `.na-tile[data-behind]`). */
const ZOOM_MS = 300;

export function useZoomMotion(wall: RefObject<HTMLElement | null>, zoomed: string | undefined, front: boolean) {
  const was = useRef(zoomed);
  useLayoutEffect(() => {
    const before = was.current;
    was.current = zoomed;
    const box = wall.current;
    if (!box || before === zoomed || !front || prefersReducedMotion()) return;
    const pane = box.querySelector(`[data-pane-id="${CSS.escape(zoomed ?? before ?? "")}"]`);
    const tile = pane?.closest<HTMLElement>(".na-tile");
    const slot = tile?.parentElement?.getBoundingClientRect();
    if (!pane || !tile || !slot) return;
    const round = getComputedStyle(pane).borderTopLeftRadius;
    // The zoomed pane fills the wall's content box.
    const w = box.getBoundingClientRect();
    const cs = getComputedStyle(box);
    const pad = (side: "Top" | "Right" | "Bottom" | "Left") => parseFloat(cs[`padding${side}`]);
    const full = { top: w.top + pad("Top"), right: w.right - pad("Right"), bottom: w.bottom - pad("Bottom"), left: w.left + pad("Left") };
    const open = `inset(0px round ${round})`;
    const small = `inset(${slot.top - full.top}px ${full.right - slot.right}px ${full.bottom - slot.bottom}px ${slot.left - full.left}px round ${round})`;
    const root = getComputedStyle(document.documentElement);
    const timing = { duration: ZOOM_MS, easing: root.getPropertyValue("--fg-ease-out").trim() || "ease-out" };
    if (zoomed) {
      const run = tile.animate({ clipPath: [small, open] }, timing);
      return () => run.cancel();
    }
    const lid = document.createElement("div");
    lid.className = "na-zoom-lid";
    lid.setAttribute("aria-hidden", "true");
    box.append(lid);
    const run = lid.animate({ clipPath: [open, small], opacity: [1, 1, 0] }, { ...timing, fill: "forwards" });
    const done = () => lid.remove();
    run.finished.then(done, done);
    return () => run.cancel();
  }, [wall, zoomed, front]);
}
