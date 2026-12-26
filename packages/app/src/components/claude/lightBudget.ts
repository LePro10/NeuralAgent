/**
 * The AI light in a wall of working panes (round 2026-12-11, R13/R15).
 *
 * Every working pane keeps its light, focused or not: edge, run bar and message field. What a big
 * wall cannot afford is the light's drift (three gradient blobs moving under an SVG-masked rim)
 * in every pane at once. Measured in WebKit with 9 / 16 working chat panes: every light drifting
 * ran at ≈ 28 / 30 fps; with the lights of the resting panes held still, at ≈ 69 / 65 fps, as
 * without any light (research-local/round-2026-12-11/E-report.md).
 *
 * So: while more than `DRIFT_BUDGET` panes work, all of them hold their lights still (same colours, same
 * rims, lit; only the slow colour drift pauses, and only for the working tone: orange breathing and the
 * red pulse stay). With a few panes every light moves. The one with the keyboard used to go on: it alone
 * cost half of what a calm wall of twelve costs, and a light must not say where the keyboard is (D100, D-next).
 */
import { useEffect, useId, useSyncExternalStore } from "react";

export const DRIFT_BUDGET = 4;

const lit = new Set<string>();
const listeners = new Set<() => void>();
let crowded = false;
/** Too many working panes for every light to drift. */
export const isCrowd = (working: number) => working > DRIFT_BUDGET;
const update = () => {
  const next = isCrowd(lit.size);
  if (next === crowded) return;
  crowded = next;
  listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
const snapshot = () => crowded;

/** Registers a working pane; true when too many work for all their lights to drift. */
export function useCrowdedLights(on: boolean): boolean {
  const id = useId();
  useEffect(() => {
    if (!on) return;
    lit.add(id);
    update();
    return () => {
      lit.delete(id);
      update();
    };
  }, [id, on]);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
