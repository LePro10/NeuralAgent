// Is this wall on screen? (R19) Kept tabs and kept workspaces stay mounted behind the one in
// front, exactly as they were: their focused pane stays the focused one (no composer rests, no
// focus ring fades, nothing re-renders on a switch). Only the keyboard and the work that has to
// do with being seen (the light budget) ask whether the wall is in front. A tiny store per wall,
// so a switch re-renders the panes of the two walls that changed, and nothing else.
import { createContext, useContext, useSyncExternalStore } from "react";

export class WallFlag {
  private subs = new Set<() => void>();
  private value: boolean;
  constructor(value: boolean) {
    this.value = value;
  }
  get = () => this.value;
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  set(next: boolean) {
    if (next === this.value) return;
    this.value = next;
    this.subs.forEach((f) => f());
  }
}

const always = new WallFlag(true);
export const WallShownContext = createContext<WallFlag>(always);

/** True while the wall this pane belongs to is the one on screen, and no zoomed pane covers it (PaneTree.tsx). */
export function useWallShown(): boolean {
  const flag = useContext(WallShownContext);
  return useSyncExternalStore(flag.subscribe, flag.get, flag.get);
}
