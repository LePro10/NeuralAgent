// One press outside closes one layer. fluid-goo gap: with a mouse, the press that closes a menu also reaches the
// dialog under it, whose scrim then closes the dialog as well (it swallows such a press for a finger only).
import { getOpenOverlays, type OverlayKind } from "fluid-goo";

/** What closes by itself at a press outside. */
const LIGHT: ReadonlySet<OverlayKind> = new Set<OverlayKind>(["menu", "popover", "picker"]);

const swallow = (e: Event) => {
  e.preventDefault();
  e.stopPropagation();
};

/** Mount once. Returns the way to stop. */
export function oneLayerPerPress(): () => void {
  const onDown = (e: PointerEvent) => {
    // (the click of the press before, which may never have come)
    window.removeEventListener("click", swallow, true);
    const top = getOpenOverlays().at(-1);
    if (!top || !LIGHT.has(top.kind) || !(e.target as Element).matches?.(".fg-dialog__backdrop")) return;
    window.addEventListener("click", swallow, { capture: true, once: true });
  };
  window.addEventListener("pointerdown", onDown, true);
  return () => {
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("click", swallow, true);
  };
}
