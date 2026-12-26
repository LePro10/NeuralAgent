// The one-time notice that NeuralAgent shares anonymous usage statistics (docs/notes/insights.md).
// Usage stats are on unless turned off, so the user is told once, shortly after the first start
// with a daemon that knows the setting, with a way straight to Settings → Privacy and support.
//
// It is a toast, and it must never cover a control or content. In the phone layout (a narrow
// window) it waits for the wide one. On the desktop it takes the toast stack to the
// sidebar's empty lower part, above the footer (styles/toasts.css); without a sidebar it uses the
// stack's usual place. Either way it only comes up while nothing clickable lies where it lands,
// and steps aside when a control moves under it (a page change, a long workspace list), coming
// back later on a calmer page. It counts as seen once it has been up long enough to read, or when
// its button is used.
import { toast, type ToastHandle } from "@neuralagent/ui";
import { useEffect } from "react";
import { requestSettingsSection } from "./settingsRoute";
import { useDaemon, usePlatform } from "./store";

const KEY = "na-usage-notice";
const TITLE = "Anonymous usage statistics";
const TEXT = "NeuralAgent shares them: no prompts, code or names.";
const FIRST_MS = 8000;
const RETRY_MS = 5000;
const SHOW_MS = 12_000;
/** Up this long, it has been read: a later page change no longer brings it back. */
const READ_MS = 6000;
/** How far a toast with this text and its button reaches: in the usual place, in the sidebar. */
const TOAST_H = 76;
const SIDEBAR_TOAST_H = 132;
/** Clickable things, plus bars whose buttons only appear on hover (a pane's header and toolbar). */
const CONTROL =
  'button, a[href], input, textarea, select, [contenteditable="true"], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="option"], [role="treeitem"], [role="slider"], [role="toolbar"], .na-pane__head';

function seen(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return true; // no storage: do not nag on every start
  }
}

function markSeen() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    /* ignore */
  }
}

const VARS = ["--na-notice-left", "--na-notice-width", "--na-notice-bottom"];

/** Puts the toast stack in the desktop sidebar, above its footer; false without a sidebar. */
function placeInSidebar(): boolean {
  const root = document.documentElement;
  const list = document.querySelector(".na-desk .fg-shell__sidebar-scroll");
  const s = list?.getBoundingClientRect();
  if (!s || s.width < 200 || s.height < SIDEBAR_TOAST_H + 40 || s.right <= 0 || s.left >= window.innerWidth) {
    unplace();
    return false;
  }
  root.style.setProperty(VARS[0], `${Math.round(s.left + 8)}px`);
  root.style.setProperty(VARS[1], `${Math.round(s.width - 16)}px`);
  root.style.setProperty(VARS[2], `${Math.round(window.innerHeight - s.bottom + 8)}px`);
  root.dataset.naNotice = "";
  return true;
}

function unplace() {
  const root = document.documentElement;
  delete root.dataset.naNotice;
  for (const v of VARS) root.style.removeProperty(v);
}

/** True when a control lies where a toast shows (or there is no toaster to show it). */
export function controlUnderToaster(): boolean {
  const toaster = document.querySelector(".fg-toaster");
  if (!toaster) return true;
  const r = toaster.getBoundingClientRect();
  const inSidebar = document.documentElement.hasAttribute("data-na-notice");
  const h = Math.max(r.height, inSidebar ? SIDEBAR_TOAST_H : TOAST_H);
  // In the sidebar the stack grows up from its bottom edge; elsewhere down from its top.
  const top = inSidebar ? r.bottom - h : r.top;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) {
      const x = r.left + ((i + 0.5) * r.width) / 5;
      const y = top + ((j + 0.5) * h) / 3;
      const under = document.elementsFromPoint(x, y).find((e) => !toaster.contains(e));
      if (under?.closest(CONTROL)) return true;
    }
  }
  return false;
}

/** The welcome tour or a dialog is up: the notice waits for it (it would sit on the tour or scrim). */
const busy = () => [...document.querySelectorAll('.fg-tour__panel, [aria-modal="true"]')].some((e) => e.getClientRects().length > 0);

/**
 * The window is narrow enough for the phone layout: every spot of it is content (a title, the
 * first lines of a chat or a terminal), so the notice waits for the wide window and its sidebar.
 * (Phones themselves never show it: the web remote and Android reach it in Settings.)
 */
const phoneLayout = () => !!document.querySelector('[data-mode="phone"]');

/** Finds a free place for the notice (the sidebar first, then the usual one); false if none. */
function findPlace(): boolean {
  if (busy() || phoneLayout()) return false;
  if (placeInSidebar() && !controlUnderToaster()) return true;
  unplace();
  return !controlUnderToaster();
}

export function useUsageNotice() {
  const settings = useDaemon((c) => c.state?.settings);
  // Shown on the computer itself; phones reach the same setting in Settings.
  const desktop = usePlatform().kind === "desktop";
  const known = settings !== undefined;
  const on = settings?.usage_stats !== false;
  useEffect(() => {
    if (!desktop || !known || !on || seen()) return;
    let timer = 0;
    let watch = 0;
    let back = 0;
    let shown: ToastHandle | null = null;
    // The stack goes back to its usual place once the notice has left (after its exit).
    const leave = () => {
      window.clearInterval(watch);
      shown?.dismiss();
      shown = null;
      back = window.setTimeout(unplace, 700);
    };
    const attempt = () => {
      if (seen()) return;
      if (!findPlace()) {
        timer = window.setTimeout(attempt, RETRY_MS);
        return;
      }
      const inSidebar = document.documentElement.hasAttribute("data-na-notice");
      const at = Date.now();
      shown = toast(TITLE, {
        detail: TEXT,
        actionLabel: "Settings",
        // About the app, not about what was just pressed: it comes from the way into Settings.
        from: () => document.querySelector(".na-side__foot button"),
        undo: () => {
          markSeen();
          leave();
          requestSettingsSection("privacy");
        },
        duration: SHOW_MS,
      });
      watch = window.setInterval(() => {
        const up = Date.now() - at;
        if (up >= SHOW_MS) {
          markSeen();
          leave();
          return;
        }
        // Keep the box on the sidebar as the window changes size.
        if (inSidebar) placeInSidebar();
        if ((inSidebar && !document.documentElement.hasAttribute("data-na-notice")) || busy() || phoneLayout() || controlUnderToaster()) {
          // Something clickable (or a dialog) came: step aside, and come back later unless read.
          leave();
          if (up >= READ_MS) markSeen();
          else if (!seen()) timer = window.setTimeout(attempt, RETRY_MS);
        }
      }, 500);
    };
    timer = window.setTimeout(attempt, FIRST_MS);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(back);
      window.clearInterval(watch);
      shown?.dismiss();
      unplace();
    };
  }, [desktop, known, on]);
}
