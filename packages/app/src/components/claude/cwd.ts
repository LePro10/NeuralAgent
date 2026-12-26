/** What every part of one chat view shares: the session's folder and how much room there is. */
import { createContext, useContext } from "react";

/** The session's folder, so paths read relative to it. */
export const CwdContext = createContext("");

/** Shows a file or folder of this computer where the app shows files; absent where no chat is (Markdown.tsx). */
export const ShowPlaceContext = createContext<((to: { path: string; file?: string }) => void) | null>(null);

export function useRel() {
  const cwd = useContext(CwdContext).replace(/\/+$/, "");
  return (p: string) => (cwd && p.startsWith(`${cwd}/`) ? p.slice(cwd.length + 1) : p);
}

/** The view is narrow (a phone, a tile in a wall of panes): look-ups fold into one line, paths shorten. */
export const NarrowContext = createContext(false);
export const useNarrow = () => useContext(NarrowContext);
