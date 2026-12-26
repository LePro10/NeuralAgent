// fluid-goo gap (0.22.1, asked for): a right-click menu closes on any scroll in the window. A chat that
// follows its own text scrolls all the time, so the menu was gone a moment after it opened. It should close
// when you scroll what it belongs to away from under it, and only then.
//
// The library listens on `window` and leaves a scroll inside its own menu alone. Any other scroll that is no
// reason to close is shown to it as one of those; everybody else gets the event as it is. Goes away with the
// library's own fix.

interface Box {
  contains(other: unknown): boolean;
}

/** Whether a scroll closes the menu that is open on `row`: only your own, and only of what holds the row. */
export const closesMenu = (scroller: Box, row: Box | null, byHand: boolean) => byHand && !!row && scroller.contains(row);

/** A scroll so soon after the wheel is the wheel's. */
const WHEEL_MS = 200;

export function keepMenusOverScrolls() {
  let wheel = -WHEEL_MS;
  window.addEventListener("wheel", () => void (wheel = performance.now()), { capture: true, passive: true });
  // Registered before any menu is open, so before the library's own listener.
  window.addEventListener(
    "scroll",
    (e) => {
      const menu = document.querySelector(".fg-context-menu");
      if (!menu || !(e.target instanceof Element) || menu.contains(e.target)) return;
      if (closesMenu(e.target, document.querySelector("[data-fg-context-open]"), performance.now() - wheel < WHEEL_MS)) return;
      Object.defineProperty(e, "target", { value: menu, configurable: true });
    },
    true,
  );
  document.addEventListener("scroll", (e) => void Reflect.deleteProperty(e, "target"), true);
}
