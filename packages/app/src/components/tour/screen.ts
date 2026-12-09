// The tour's eyes and hands on the real screen: is a target visible, is something modal up, and
// the small preparations a tour makes so its targets are on screen (lib/tours.ts `TourAction`).
import type { Workspace } from "@neuralagent/protocol";
import { phoneRouter, usePhoneNav } from "../../lib/phoneRoute";
import { useUi } from "../../lib/store";
import type { TourAction } from "../../lib/tours";
import { sortWorkspaces } from "../desktop/attention";

/** Laid out, not hidden or transparent (also by an ancestor), and inside the window. */
export function isVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return false;
  if (r.right <= 0 || r.bottom <= 0 || r.left >= window.innerWidth || r.top >= window.innerHeight) return false;
  if (typeof el.checkVisibility === "function") {
    // Both spellings: WebKit and older Chromium know only the first pair.
    return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true } as CheckVisibilityOptions);
  }
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
}

/** The first element for `selector` that a person can see right now. */
export function visibleEl(selector: string): HTMLElement | null {
  let found: NodeListOf<HTMLElement>;
  try {
    found = document.querySelectorAll<HTMLElement>(selector);
  } catch {
    return null;
  }
  for (const el of found) if (isVisible(el)) return el;
  return null;
}

export const onScreen = (selector: string) => visibleEl(selector) !== null;

/** A dialog, sheet, the palette or a menu is up: a start moment does not cover it. */
export function modalUp(): boolean {
  return [...document.querySelectorAll('[aria-modal="true"], [role="alertdialog"], [role="menu"]')].some((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

/**
 * Makes a step's target appear. Resolves with an undo for what should go back once the tour ends
 * (a sidebar brought out is tucked away again), or nothing.
 */
export function prepare(action: TourAction, data: { workspaces: Workspace[] | undefined }): (() => void) | void {
  switch (action) {
    case "sidebar": {
      // The sidebar's state lives in DesktopApp; its toolbar toggle (the button that controls the
      // sidebar's <aside>) is the one way in from here.
      const id = document.querySelector('[data-tour="sidebar"]')?.closest("aside")?.id;
      const toggle = id ? document.querySelector<HTMLButtonElement>(`button[aria-controls="${CSS.escape(id)}"]`) : null;
      if (!toggle || toggle.getAttribute("aria-expanded") !== "false") return;
      toggle.click();
      return () => {
        if (toggle.isConnected && toggle.getAttribute("aria-expanded") === "true") toggle.click();
      };
    }
    case "workspace": {
      if (onScreen('[data-tour="new-agent"]')) return;
      const first = sortWorkspaces(data.workspaces)[0];
      if (first) useUi.getState().setWorkspace(first.id);
      return;
    }
    case "agents-tab": {
      const nav = usePhoneNav.getState();
      if (nav.tab !== "agents" || nav.stack.length) phoneRouter().go({ tab: "agents", stack: [] });
      return;
    }
  }
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * After a preparation: two frames for React and layout, then until the finite animations and
 * transitions it started have ended (the sidebar sliding out, a page fading in), at most `ms`.
 */
export async function settle(ms = 900): Promise<void> {
  await frame();
  await frame();
  const finite = document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity);
  if (!finite.length) return;
  await Promise.race([Promise.allSettled(finite.map((a) => a.finished)), new Promise((r) => setTimeout(r, ms))]);
  await frame();
}
