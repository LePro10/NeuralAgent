// Phones: a layer inside the agent screen (the subagent view) can take over the screen's navigation
// bar for as long as it is open: its title and its Back (which pops the layer). So there is one
// Back on screen, not the bar's plus the layer's own header. (The name is from the old "Island"
// header; the agent screen is components/phone/AgentScreen.tsx.)
import { createContext, useContext, useEffect, useRef } from "react";

export interface IslandOverride {
  title: string;
  /** The breadcrumb ("Fix the tests › Explore"). The bar has one line and does not show it. */
  subtitle?: string;
  /** Where back goes, for screen readers. */
  backLabel: string;
  onBack: () => void;
}

/** Set by the phone's agent screen (AgentScreen); null outside it (desktop, tests). */
export const IslandOverrideContext = createContext<((o: IslandOverride | null) => void) | null>(null);

/**
 * Shows `o` in the bar while mounted (null = leave it alone). Returns whether a bar takes it
 * (false on desktop: the caller draws its own header then).
 */
export function useIslandOverride(o: IslandOverride | null): boolean {
  const set = useContext(IslandOverrideContext);
  const back = useRef(o?.onBack);
  back.current = o?.onBack;
  const on = !!o;
  const { title = "", subtitle, backLabel = "" } = o ?? {};
  useEffect(() => {
    if (!set || !on) return;
    set({ title, subtitle, backLabel, onBack: () => back.current?.() });
    return () => set(null);
  }, [set, on, title, subtitle, backLabel]);
  return !!set;
}
