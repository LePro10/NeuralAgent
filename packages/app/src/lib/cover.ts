// A layer that covers what is under it (a picture, a subagent's transcript, the terminal): the keyboard goes
// into it and stays there, what it covers is out of reach, and afterwards the keyboard is where it was.
import { useLayoutEffect, type RefObject } from "react";
import { focusFrontPane, onlyRead } from "./keyboard";

/** `under`: what lies under the layer now; `first`: what gets the keyboard; `back`: who has it afterwards when the old place is gone. */
export function useCover(layer: RefObject<HTMLElement | null>, o: { under: () => Iterable<Element | null>; first?: () => HTMLElement | null; back?: () => HTMLElement | null }) {
  useLayoutEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    const covered = [...o.under()].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== layer.current && !el.inert);
    for (const el of covered) el.inert = true;
    // (The pane says so itself: `:has(.cc-layer)` would ask the whole pane again with every new message.)
    const self = layer.current;
    const pane = self?.closest<HTMLElement>(".na-pane");
    pane?.toggleAttribute("data-covered", true);
    (o.first?.() ?? layer.current)?.focus({ preventScroll: true });
    return () => {
      for (const el of covered) el.inert = false;
      if (pane && ![...pane.querySelectorAll(".cc-layer")].some((l) => l !== self)) pane.removeAttribute("data-covered");
      const at = document.activeElement;
      // (Somebody else has taken it meanwhile: a next layer, another pane.)
      if (at && at !== document.body && !layer.current?.contains(at)) return;
      // (Words that were only clicked are no place for the keyboard: on the desktop that is the pane's own field.)
      const desktop = document.documentElement.dataset.shell === "desktop";
      const to = was?.isConnected && was !== document.body && !(desktop && onlyRead(was)) ? was : o.back?.();
      if (to) to.focus({ preventScroll: true });
      else if (desktop) focusFrontPane();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
