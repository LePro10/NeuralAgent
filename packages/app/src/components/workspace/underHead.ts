// A chat runs on under its pane's header (the tile's own, or the window's toolbar when the pane has
// the workspace to itself). While text lies under it the title stands on glass; at the top of the
// conversation it stands bare. This finds the chat's scroller and says so: `data-under` on the pane,
// and the window's scroll edge for a pane whose header is the toolbar.
import { useAppShellScrollEdge } from "fluid-goo";
import { useLayoutEffect, useMemo, useState, type RefObject } from "react";

const SCROLLER = ".cc-scroll";

/** `chat`: the pane shows a chat now. `inToolbar`: its header is the window's toolbar, on screen. */
export function useUnderHead(pane: RefObject<HTMLElement | null>, chat: boolean, inToolbar: boolean) {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  // Counts the scrollers that went away (the chat was built again): look for the new one.
  const [gone, setGone] = useState(0);
  useLayoutEffect(() => {
    const el = pane.current;
    if (!chat || !el) return setScroller(null);
    const find = () => {
      const found = el.querySelector<HTMLElement>(SCROLLER);
      if (found) setScroller(found);
      return !!found;
    };
    if (find()) return;
    setScroller(null);
    // The chat is built a moment after the pane's frame, and an empty one has no scroller yet.
    const wait = new MutationObserver(() => find() && wait.disconnect());
    wait.observe(el, { childList: true, subtree: true });
    return () => wait.disconnect();
  }, [pane, chat, gone]);

  useLayoutEffect(() => {
    const el = pane.current;
    if (!el || !scroller) return;
    let under = false;
    const read = () => {
      const now = scroller.scrollTop > 2;
      if (now === under) return;
      under = now;
      el.toggleAttribute("data-under", now);
    };
    read();
    scroller.addEventListener("scroll", read, { passive: true });
    // A size observer also speaks when its element leaves the page.
    const left = new ResizeObserver(() => !scroller.isConnected && setGone((n) => n + 1));
    left.observe(scroller);
    return () => {
      left.disconnect();
      scroller.removeEventListener("scroll", read);
      el.removeAttribute("data-under");
    };
  }, [pane, scroller]);

  const ref = useMemo(() => ({ current: scroller }), [scroller]);
  useAppShellScrollEdge(ref, inToolbar && !!scroller);
}
