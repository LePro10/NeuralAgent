// The tour's eyes and hands on the real screen: is a target visible, is something modal up, and
// the small preparations a tour makes so its targets are on screen (lib/tours.ts `TourAction`).
import type { DaemonClient } from "@neuralagent/protocol";
import { phoneRouter, usePhoneNav } from "../../lib/phoneRoute";
import { useUi } from "../../lib/store";
import { isWindow, type TourAction } from "../../lib/tours";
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

/** A dialog, sheet, the palette or a menu is up: a start moment does not cover it. (Not up: a question in a workspace
 *  that is kept ready behind the one on screen, and one that stands in its chat, `isWindow`.) */
export const modalUp = () => [...document.querySelectorAll('[aria-modal="true"], [role="alertdialog"], [role="menu"]')].some((el) => isWindow(el) && isVisible(el));

/** What a preparation did: null for nothing; `undo` puts back what should not stay (the sidebar). */
export type Prepared = { undo?: () => void } | null;

/** Makes a step's target appear. */
export function prepare(action: TourAction, state: DaemonClient["state"]): Prepared {
  switch (action) {
    case "sidebar": {
      // The sidebar's state lives in DesktopApp; its toolbar toggle (the button that controls the
      // sidebar's <aside>) is the one way in from here.
      const id = document.querySelector('[data-tour="sidebar"]')?.closest("aside")?.id;
      const toggle = id ? document.querySelector<HTMLButtonElement>(`button[aria-controls="${CSS.escape(id)}"]`) : null;
      if (!toggle || toggle.getAttribute("aria-expanded") !== "false") return null;
      toggle.click();
      return {
        undo: () => {
          if (toggle.isConnected && toggle.getAttribute("aria-expanded") === "true") toggle.click();
        },
      };
    }
    case "workspace": {
      if (onScreen('[data-tour="new-agent"]')) return null;
      // One with a Claude agent, so the tour can show its Chat | Terminal switch; else the first.
      const list = sortWorkspaces(state?.workspaces);
      const claude = (id: string) =>
        Object.values(state?.sessions ?? {}).some((s) => s.alive && s.workspace_id === id && state?.profiles.find((p) => p.id === s.profile_id)?.engine === "claude");
      const pick = list.find((w) => claude(w.id)) ?? list[0];
      if (!pick) return null;
      useUi.getState().setWorkspace(pick.id);
      return {};
    }
    case "agents-tab": {
      const nav = usePhoneNav.getState();
      if (nav.tab === "agents" && !nav.stack.length) return null;
      phoneRouter().go({ tab: "agents", stack: [] });
      return {};
    }
  }
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * After a preparation: two frames for React and layout, at least `minMs` (a page or tab that was
 * switched to settles in; some of that motion runs on springs outside the Web Animations list),
 * then until the animations that end within `ms` have ended (the sidebar sliding out). What hangs on
 * a scroll position, or holds something for as long as an agent works, never ends by itself.
 */
export async function settle(minMs: number, ms = 900): Promise<void> {
  const t0 = performance.now();
  await frame();
  await frame();
  const left = minMs - (performance.now() - t0);
  if (left > 0) await new Promise((r) => setTimeout(r, left));
  const finite = document
    .getAnimations()
    .filter((a) => a.playState === "running" && a.timeline === document.timeline && Number(a.effect?.getComputedTiming().endTime) - Number(a.currentTime) <= ms);
  if (!finite.length) return;
  await Promise.race([Promise.allSettled(finite.map((a) => a.finished)), new Promise((r) => setTimeout(r, ms))]);
  await frame();
}
