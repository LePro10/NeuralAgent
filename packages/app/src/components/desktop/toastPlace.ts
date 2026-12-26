// Where the toast stack sits in the desktop window (A1 of the 2026-12-10 audit): never on a pane's
// controls, a menu or a dialog. Fluid Goo's Toaster is the one stack of the whole app (DesignRoot,
// top centre); styles/toasts.css moves it by `data-na-toast` on <html> and the `--na-toast-*`
// variables this hook keeps up to date. In order of preference:
//   sidebar  the sidebar's empty lower part, above its foot: nothing there to press, and the window
//            stays calm (one card; the ones behind it show when the pointer is on it)
//   trail    the top trailing corner, under the toolbar and under the header of the pane there: it
//            covers content for a moment, never a button (the sidebar tucked away or full)
//   above / below / beside  an open dialog takes the middle of the window (a drawer its trailing
//            side): the stack goes where that is not
// It is measured again when a toast, a menu or a dialog comes or goes, the sidebar moves, or the
// window changes size. The one-time usage notice (lib/usageNotice.ts) places itself while it is up.
import { useEffect } from "react";

export type ToastPlace = "sidebar" | "trail" | "above" | "below" | "beside";

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Scene {
  /** The window. */
  vw: number;
  vh: number;
  /** The sidebar on screen: its panel, where its rows end and where its foot starts. */
  sidebar?: { panel: Box; rowsEnd: number; footTop: number };
  /** The toolbar's bottom edge and, under it at the trailing side, the bottom of a pane's header. */
  toolbarBottom: number;
  headBottom?: number;
  /** Open menus, popovers, dialogs and the palette. */
  overlays: Box[];
  /** The front toast's size (in the sidebar it wraps into a card). */
  toast: { w: number; h: number; cardH: number };
}

export interface Placement {
  place: ToastPlace;
  vars: Record<string, string>;
}

const EDGE = 8;
const TRAIL = 16;
const SIDE_GAP = 8;

const meets = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const free = (b: Box, s: Scene) => !s.overlays.some((o) => meets(b, o));
const px = (n: number) => `${Math.round(n)}px`;

/** Where the stack goes in this window. Pure: tested in toastPlace.test.ts. */
export function placeToasts(s: Scene): Placement {
  const { w, h, cardH } = s.toast;
  const sb = s.sidebar;
  if (sb) {
    const width = sb.panel.right - sb.panel.left - 2 * SIDE_GAP;
    const bottom = sb.footTop - SIDE_GAP;
    const box = { left: sb.panel.left + SIDE_GAP, right: sb.panel.right - SIDE_GAP, top: bottom - cardH, bottom };
    if (box.top >= sb.rowsEnd + SIDE_GAP && width >= 180 && free(box, s))
      return { place: "sidebar", vars: { "--na-toast-left": px(box.left), "--na-toast-width": px(width), "--na-toast-bottom": px(s.vh - bottom) } };
  }
  const top = (s.headBottom ?? s.toolbarBottom) + EDGE;
  const trail = { left: s.vw - TRAIL - w, right: s.vw - TRAIL, top, bottom: top + h };
  const dialog = s.overlays.length ? s.overlays.reduce((a, b) => ((b.right - b.left) * (b.bottom - b.top) > (a.right - a.left) * (a.bottom - a.top) ? b : a)) : null;
  if (!dialog || free(trail, s)) return { place: "trail", vars: { "--na-toast-top": px(top) } };
  // Something big is open where the stack would go: the room the dialog leaves.
  if (dialog.top >= h + 2 * EDGE) return { place: "above", vars: { "--na-toast-top": px((dialog.top - h) / 2) } };
  if (s.vh - dialog.bottom >= h + 2 * EDGE) return { place: "below", vars: { "--na-toast-top": px(dialog.bottom + (s.vh - dialog.bottom - h) / 2) } };
  const right = s.vw - dialog.right;
  if (right >= 200 + 2 * EDGE) return { place: "beside", vars: { "--na-toast-top": px(top), "--na-toast-width": px(right - 2 * EDGE) } };
  // A drawer at the trailing edge: before it, on what it dims.
  if (dialog.left >= 200 + 2 * EDGE) {
    const width = Math.min(w, dialog.left - 2 * EDGE);
    return { place: "beside", vars: { "--na-toast-top": px(top), "--na-toast-width": px(width), "--na-toast-left": px(dialog.left - EDGE - width) } };
  }
  // No room anywhere: over the dialog's top edge (its title), never on its close button.
  return { place: "above", vars: { "--na-toast-top": px(EDGE) } };
}

const VARS = ["--na-toast-left", "--na-toast-width", "--na-toast-bottom", "--na-toast-top"];
const OVERLAYS = "[aria-modal='true'], .fg-popover, [role='menu'], .fg-command__panel";

const boxOf = (e: Element): Box => {
  const r = e.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};

/** The window as it is now. */
function measure(): Scene | null {
  const desk = document.querySelector<HTMLElement>(".na-desk");
  if (!desk) return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const overlays = [...document.querySelectorAll(OVERLAYS)]
    .filter((e) => !e.closest(".fg-toaster") && e.getClientRects().length > 0)
    .map(boxOf)
    .filter((b) => b.right - b.left > 1 && b.bottom - b.top > 1 && (b.right - b.left) * (b.bottom - b.top) < vw * vh * 0.95);
  let sidebar: Scene["sidebar"];
  const panel = desk.querySelector(".fg-shell__sidebar-panel");
  const foot = desk.querySelector(".fg-shell__sidebar-footer");
  const scroll = desk.querySelector<HTMLElement>(".fg-shell__sidebar-scroll");
  if (!desk.classList.contains("is-sidebar-collapsed") && panel && foot && scroll) {
    const p = boxOf(panel);
    if (p.left >= 0 && p.right <= vw && p.right - p.left > 120) {
      // Where the rows end: "Add workspace" under them, or the list's whole height while it scrolls.
      const last = scroll.querySelector(".na-side__add") ?? scroll.lastElementChild;
      const rowsEnd = scroll.scrollHeight > scroll.clientHeight + 1 ? boxOf(scroll).bottom : last ? boxOf(last).bottom : boxOf(scroll).top;
      sidebar = { panel: p, rowsEnd, footTop: boxOf(foot).top };
    }
  }
  const header = desk.querySelector(".fg-shell__header");
  const toolbarBottom = header ? boxOf(header).bottom : 60;
  // The pane (or page) under the toolbar at the trailing side: a pane's header row there.
  const under = document.elementFromPoint(vw - 40, toolbarBottom + 16);
  const head = under?.closest(".na-pane__head, .na-files__head, .fg-browser__toolbar");
  // The front toast's one-line size; in the sidebar (or the notice's place) it is laid out as a card.
  const root = document.documentElement;
  const asCard = root.dataset.naToast === "sidebar" || root.hasAttribute("data-na-notice");
  const f = asCard ? undefined : document.querySelector(".fg-toaster .fg-toast:not(.is-behind)")?.getBoundingClientRect();
  return {
    vw,
    vh,
    sidebar,
    toolbarBottom,
    headBottom: head ? boxOf(head).bottom : undefined,
    overlays,
    toast: { w: Math.min(400, Math.max(f?.width ?? 360, 280)), h: Math.max(f?.height ?? 52, 52), cardH: 104 },
  };
}

function apply(p: Placement | null) {
  const root = document.documentElement;
  if (!p) {
    delete root.dataset.naToast;
    for (const v of VARS) root.style.removeProperty(v);
    return;
  }
  const moves = root.dataset.naToast !== p.place;
  root.dataset.naToast = p.place;
  for (const v of VARS) {
    const next = p.vars[v];
    if (next === undefined) root.style.removeProperty(v);
    else if (root.style.getPropertyValue(v) !== next) root.style.setProperty(v, next);
  }
  // Another place is taken in one cut: measuring has shown the note at the old one, and it would travel over.
  const toaster = document.querySelector<HTMLElement>(".fg-toaster");
  if (!moves || !toaster) return;
  toaster.dataset.naPlacing = "";
  for (const t of toaster.children) void getComputedStyle(t).translate;
  delete toaster.dataset.naPlacing;
}

/** What comes by itself waits while the pointer is on a toast: nothing takes the place of the button about to be pressed. */
export function whenPointerIsOff(show: () => void) {
  if (!document.querySelector(".fg-toast:hover")) return show();
  const look = setInterval(() => {
    if (document.querySelector(".fg-toast:hover")) return;
    clearInterval(look);
    show();
  }, 250);
}

/**
 * Keeps the desktop's toast stack in a free place while the desktop window is mounted. A toast is
 * placed as it arrives (a mutation callback runs before the frame is painted, so it never shows in
 * the old place first); while toasts are up, a menu or dialog that opens, the sidebar tucked away
 * or the window resized moves the stack. With no toast up nothing is watched but the stack.
 */
export function useToastPlace(): void {
  useEffect(() => {
    const toaster = document.querySelector(".fg-toaster");
    const desk = document.querySelector(".na-desk");
    if (!toaster || !desk) return;
    const now = () => {
      const s = measure();
      apply(s && placeToasts(s));
    };
    let raf = 0;
    const later = () => {
      if (!raf) raf = requestAnimationFrame(() => ((raf = 0), now()));
    };
    // Portals (menus, dialogs, the palette) come and go under <body>; the sidebar by its class.
    const around = new MutationObserver(later);
    let watching = false;
    const watch = (on: boolean) => {
      if (on === watching) return;
      watching = on;
      if (on) {
        around.observe(document.body, { childList: true });
        around.observe(desk, { attributeFilter: ["class"] });
        window.addEventListener("resize", later);
      } else {
        around.disconnect();
        window.removeEventListener("resize", later);
      }
    };
    const stack = new MutationObserver(() => {
      const up = toaster.childElementCount > 0;
      if (up) now();
      watch(up);
    });
    stack.observe(toaster, { childList: true });
    now();
    return () => {
      cancelAnimationFrame(raf);
      stack.disconnect();
      watch(false);
      apply(null);
    };
  }, []);
}
