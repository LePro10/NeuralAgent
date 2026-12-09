/** What every part of one chat view shares: the session's folder and how much room there is. */
import { createContext, useContext } from "react";

/** The session's folder, so paths read relative to it. */
export const CwdContext = createContext("");

export function useRel() {
  const cwd = useContext(CwdContext).replace(/\/+$/, "");
  return (p: string) => (cwd && p.startsWith(`${cwd}/`) ? p.slice(cwd.length + 1) : p);
}

/** The view is narrow (a phone, a tile in a wall of panes): look-ups fold into one line, paths shorten. */
export const NarrowContext = createContext(false);
export const useNarrow = () => useContext(NarrowContext);
