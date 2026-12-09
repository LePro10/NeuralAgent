// What the workspace on screen is in the middle of (not saved): the pane whose title is being
// renamed, agents that are starting in a pane, and a pane being dragged. Panes read their own
// slice, so a drag over one pane re-renders that pane only.
import { create } from "zustand";
import type { DropEdge } from "../../lib/layout";

export interface PaneDrag {
  /** The pane being dragged. */
  from: string;
  /** Where it would land: a pane and its zone, or null (nowhere). */
  over: { pane: string; edge: DropEdge } | null;
}

interface WsUi {
  renaming: string | null;
  /** Pane id → the name of the agent starting there (until its session shows up). */
  pending: Record<string, string>;
  drag: PaneDrag | null;
  setRenaming: (paneId: string | null) => void;
  setPending: (paneId: string, name: string | null) => void;
  setDrag: (drag: PaneDrag | null) => void;
}

export const useWsUi = create<WsUi>((set) => ({
  renaming: null,
  pending: {},
  drag: null,
  setRenaming: (renaming) => set({ renaming }),
  setPending: (paneId, name) =>
    set((s) => {
      const { [paneId]: _, ...rest } = s.pending;
      return { pending: name === null ? rest : { ...rest, [paneId]: name } };
    }),
  setDrag: (drag) => set({ drag }),
}));
