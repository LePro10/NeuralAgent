// First import of every entry on the Fluid Goo frame (see SiteFrame.tsx for the contract).
// Order matters: the library's stylesheet first, then the frame's own (frame.css), then page CSS.
// Never import site/base.css, site/foundation.css or anything from site/ui/index (the old foundation) next to this.
import "fluid-goo/styles/site.css";
import "./frame.css";
import "./lake.css";
import { countVisits } from "../ui/hit";

/**
 * Theme before React: the stored choice (`fg-theme`, written by the kit's SiteAppearance) or the system scheme,
 * on <html> as early as a module can. The inline snippet in the entry's HTML (THEME_SNIPPET in SiteFrame.tsx)
 * does the same before the first paint; this repeats it for entries that do not carry the snippet.
 */
function applyTheme() {
  try {
    const root = document.documentElement;
    // From here on the library's stylesheet sets `color-scheme` from `data-fg-theme`. The snippet's inline value would win
    // over it, and a theme switched later kept the text colours of the old one.
    root.style.removeProperty("color-scheme");
    if (root.dataset.fgTheme) return;
    const stored = localStorage.getItem("fg-theme");
    const dark = stored === "dark" || (stored !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    root.dataset.fgTheme = dark ? "dark" : "light";
  } catch {
    /* storage blocked: the provider resolves the system scheme itself */
  }
}

applyTheme();
// Cookieless visit counting (site/ui/hit.ts): DNT/GPC respected, nothing sent from the dev server.
countVisits();
