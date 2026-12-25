// The launch screen's first frame, written into every app entry page (desktop index.html and
// dev.html, the web remote /app/) by a Vite plugin, so it paints before any JavaScript runs: the
// appearance/scheme/accent from localStorage, then the NeuralAgent mark centred on the window colour.
// lib/launch.ts animates this same element and lifts it once the app is ready; the Android splash
// (apps/android res/drawable/launch_mark.xml) draws the identical frame natively. See docs/notes/launch.md.
//
// No <style> element and no `style="…"`: Tauri gives inline <style> tags a CSP nonce, which turns
// off 'unsafe-inline' for the whole desktop page. Styles live in styles/launch.css, which the
// production build links render-blocking in <head>, so they are there for the first paint.
// Kept free of browser and React imports: the Vite configs import it.
import { AGENT, FARBEN, svg } from "../../../ui/ui/lib/neuralmarke.ts";

/** Rendered size of the mark (CSS px = Android dp). The native splash draws it the same size. */
export const MARK_PX = 64;

/** Each scheme's own accent, as in lib/theme.ts SCHEMES (a test keeps them equal). */
export const SCHEME_ACCENT: Record<string, string> = { graphite: "graphite", midnight: "lilac", dusk: "ember", forest: "mint" };
/** Fluid Goo accents a saved design may name (packages/ui lib/design.ts FLUID_ACCENTS; a test keeps them equal). */
export const DESIGN_ACCENTS = ["blue", "cyan", "teal", "mint", "green", "yellow", "orange", "red", "pink", "brown", "gray"];

/** Sets data-appearance, data-scheme and data-accent on <html> before the first paint. */
export const THEME_SCRIPT =
  `try{var t=(JSON.parse(localStorage.getItem("neuralagent.theme")||"{}").state)||{},a=t.appearance||"system",h=document.documentElement,s=t.scheme||"night";` +
  `h.dataset.appearance=a==="system"?(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"):a;h.dataset.scheme=s;` +
  `h.dataset.accent=t.accent||${JSON.stringify(SCHEME_ACCENT)}[s]||"ice";` +
  // The design (D94, packages/ui/ui/lib/design.ts) and what Fluid Goo reads from <html>.
  `h.dataset.design="fluid";h.dataset.fgTheme=h.dataset.appearance;h.classList.add("fg-root");` +
  // The saved accent and tint (packages/ui lib/design.ts), set on <html> the way FluidProvider sets
  // them, so the first frame already has the window colour the app paints (--fg-window).
  `var d=JSON.parse(localStorage.getItem("neuralagent.design")||"{}");` +
  `if(${JSON.stringify(DESIGN_ACCENTS)}.indexOf(d.accent)>=0)h.style.setProperty("--fg-accent","var(--fg-system-"+d.accent+")");` +
  `if(typeof d.tint=="number"&&d.tint>=0&&d.tint<=1)h.style.setProperty("--fg-tint",String(d.tint))}catch(e){}`;

/** The app icon at 64 px, exactly neuralmarke/dist/agent/svg/icon.svg, in one line. */
const MARK = svg(AGENT, { stufe: "voll" }).replace(/\n/g, "");
/** Its dot: the cursor of the prompt, the one part that moves. */
const DOT = `<circle cx="${AGENT.punkt[0]}" cy="${AGENT.punkt[1]}" r="2.8" fill="${FARBEN.blau}"/>`;

/** The two layers of the mark: the icon without its dot, and the dot alone. */
export const MARK_LAYERS = [MARK.replace(DOT, ""), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" class="nl-dot">${DOT}</svg>`] as const;

/**
 * The launch element: the mark on the window colour (no lights, no bloom: the window has one light,
 * and it comes with the app). The dot is a drawing of its own above the still one: the opacity of a
 * whole <svg> runs on the compositor and stays smooth while the app's script is still busy starting
 * (what is inside an SVG animates on the main thread).
 */
export const LAUNCH_MARKUP = `<div id="na-launch" aria-hidden="true"><div class="nl-mark">${MARK_LAYERS.join("")}</div></div>`;

/** Where an entry page wants the frame: first thing in <body>. */
export const LAUNCH_MARKER = "<!--launch-->";

/** Vite plugin: replaces `<!--launch-->` in an entry page with the theme script and the frame. */
export function launchFrame() {
  return {
    name: "na-launch-frame",
    transformIndexHtml: (html: string) => (html.includes(LAUNCH_MARKER) ? html.replace(LAUNCH_MARKER, `<script>${THEME_SCRIPT}</script>${LAUNCH_MARKUP}`) : html),
  };
}
