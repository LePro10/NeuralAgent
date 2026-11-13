/** The session's folder, so paths read relative to it (shared by both designs' tool views). */
import { createContext, useContext } from "react";

export const CwdContext = createContext("");

export function useRel() {
  const cwd = useContext(CwdContext).replace(/\/+$/, "");
  return (p: string) => (cwd && p.startsWith(`${cwd}/`) ? p.slice(cwd.length + 1) : p);
}
