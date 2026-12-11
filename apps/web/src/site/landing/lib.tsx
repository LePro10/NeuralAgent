// Small shared pieces of the landing: a media query hook, the agent glyphs, the orange of "needs you".
import { Atom, Bot, Braces, Code, Gem, Hexagon, MousePointer2, Orbit, Plane, Rocket, Sparkles, SquareTerminal, Wand2, Waves, Zap, type LucideIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { pageScheme } from "../stage/world";

/** The page's colour scheme as state: follows the kit's theme switch (data-fg-theme), so posters swap with it. */
export function useScheme(): "light" | "dark" {
  return useSyncExternalStore(
    (cb) => {
      const mo = new MutationObserver(cb);
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-fg-theme"] });
      return () => mo.disconnect();
    },
    pageScheme,
    () => "dark",
  );
}

/** `matchMedia` as state (the landing renders on the client only). */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => typeof matchMedia !== "undefined" && matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const run = () => setOn(m.matches);
    run();
    m.addEventListener("change", run);
    return () => m.removeEventListener("change", run);
  }, [query]);
  return on;
}

/** A phone-width page: the kit's scenes switch to their phone composition up to 700 px. */
export const useNarrow = () => useMedia("(max-width: 700px)");

// Same glyph per engine as the app (packages/app AgentGlyph): neutral glyphs, never vendor logos.
const ICONS: Record<string, LucideIcon> = {
  shell: SquareTerminal,
  claude: Sparkles, codex: Braces, gemini: Gem, antigravity: Orbit, cursor: MousePointer2, copilot: Plane,
  opencode: Code, grok: Atom, amp: Zap, droid: Bot, kimi: Waves, qwen: Hexagon, aider: Wand2,
};

export function Glyph({ engine, size = 16, className }: { engine: string; size?: number; className?: string }) {
  const Icon = ICONS[engine] ?? Rocket;
  return <Icon size={size} strokeWidth={1.6} className={className} aria-hidden />;
}
