// The landing hosts the shared demo world. The daemon chunk loads lazily (loadWorld is a dynamic import in
// demo/api.ts), window.__naDemo is set BEFORE the iframe gets its src, so the page and the app share one computer. Everything here degrades: no world means the frames make their own.
import { loadWorld, type DemoFrame, type DemoScene, type DemoView, type DemoWorld } from "../../demo/api";

let pending: Promise<DemoWorld | null> | undefined;

/** The shared world (created once, on demand), standing still at the story's first moment. Null when its chunk fails to load. */
export function hostWorld(): Promise<DemoWorld | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.__naDemo) return Promise.resolve(window.__naDemo);
  pending ??= loadWorld({ scene: "work", hold: true, appearance: pageScheme() }).then(
    (w) => (window.__naDemo ??= w),
    () => null,
  );
  return pending;
}

/** Run `fn` when the browser is idle (after first paint), at the latest after `timeout` ms. */
export function whenIdle(fn: () => void, timeout = 1800): () => void {
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (n: number) => void };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(fn, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(fn, 400);
  return () => clearTimeout(id);
}

/** A visitor on a slow or metered connection: do not pull the app bundle unasked. */
export function saveData(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !!c && (c.saveData === true || c.effectiveType === "slow-2g" || c.effectiveType === "2g");
}

/** The control surface of a frame, once the frame's script has published it (it loads after the `load` event). */
export function waitForFrame(iframe: HTMLIFrameElement, timeout = 20000): Promise<DemoFrame | null> {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      let f: DemoFrame | undefined;
      try {
        f = iframe.contentWindow?.__naDemoFrame;
      } catch {
        f = undefined;
      }
      if (f) return resolve(f);
      if (!iframe.isConnected || performance.now() - t0 > timeout) return resolve(null);
      setTimeout(tick, 80);
    };
    tick();
  });
}

/** `/demo/` URL of a frame. `traffic=0`: the site draws its own window controls. */
export function frameSrc(view: DemoView, scene: DemoScene, appearance?: "light" | "dark"): string {
  const p = new URLSearchParams({ view, embed: "1", scene });
  if (appearance) p.set("appearance", appearance);
  if (view === "desk") p.set("traffic", "0");
  p.set("edge", "alerts"); // like the stills (site-posters.mjs): on the stage, light means "this one asks"
  return `/demo/?${p}`;
}

/** The full-screen demo page for a scene (opened by "Try it live" and "Open full demo"). */
export const demoHref = (scene: DemoScene, view: DemoView = "desk") => `/demo/?view=${view}&scene=${scene}`;

/** The colour scheme the page shows now (the kit sets data-fg-theme before first paint). */
export const pageScheme = (): "light" | "dark" => (typeof document !== "undefined" && document.documentElement.dataset.fgTheme === "light" ? "light" : "dark");
