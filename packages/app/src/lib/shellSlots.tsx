// Places a shell offers to the page inside it (D96). A page does not know which shell it sits
// in: it renders `<InToolbar>` / `<Docked>` and the shell decides where that lands.
//  - toolbar: the desktop window's toolbar row (the workspace puts its tabs and actions there).
//    `HeadSlot`: the place in it where a pane that has the window to itself puts its header.
//  - dock: the phone shell's dock under the conversation (the chat puts its composer there, so
//    the shell can keep the transcript glued to it while the keyboard moves).
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface ShellSlots {
  toolbar: HTMLElement | null;
  dock: HTMLElement | null;
}

const none: ShellSlots = { toolbar: null, dock: null };
const Ctx = createContext<ShellSlots>(none);

/** A shell provides the elements it wants filled (state from a ref callback, so a late mount re-renders). */
export function ShellSlotsProvider({ toolbar = null, dock = null, children }: Partial<ShellSlots> & { children: ReactNode }) {
  const outer = useContext(Ctx);
  const t = toolbar ?? outer.toolbar;
  const d = dock ?? outer.dock;
  // One value per pair of elements: a new object on every render of the shell re-rendered every
  // chat and composer under it on each daemon event (16 working panes: most of the main thread).
  const value = useMemo(() => ({ toolbar: t, dock: d }), [t, d]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Where a pane that fills the workspace shows its header (the workspace's toolbar), else null. */
export const HeadSlot = createContext<{ title: HTMLElement | null; tools: HTMLElement | null } | null>(null);

/** What the window says about agents out of sight ("1 needs you"): the workspace's bar puts it before its tools. */
export const HeadNote = createContext<ReactNode>(null);

export const useShellSlots = () => useContext(Ctx);

/** Renders into the shell's toolbar; without one (phone), renders `fallback` in place (default: nothing). */
export function InToolbar({ children, fallback = null }: { children: ReactNode; fallback?: ReactNode }) {
  const { toolbar } = useContext(Ctx);
  return toolbar ? createPortal(children, toolbar) : <>{fallback}</>;
}

/** Renders into the shell's dock; without one (a desktop pane), renders in place. */
export function Docked({ children }: { children: ReactNode }) {
  const { dock } = useContext(Ctx);
  return dock ? createPortal(children, dock) : <>{children}</>;
}
