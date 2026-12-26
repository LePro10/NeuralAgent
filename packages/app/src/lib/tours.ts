// The tours: coach marks that point at the real screen (Fluid Goo's `Tour`), by `data-tour`
// targets. The welcome tour runs once on a first start; a tour with `since` belongs to a release
// and is offered by "What's new" ("Show me"). When they show: lib/whatsNew.ts (`startMoment`) and
// components/tour/StartMoments.tsx. Pure data and helpers (tested in tours.test.ts): the DOM is
// asked through the `onScreen` probe the caller passes in.
import type { TourRef } from "./whatsNew.ts";

export type Shell = "desktop" | "phone";

/** Something the app does before a tour, so that a step's target is on screen. */
export type TourAction =
  /** Desktop: bring the sidebar out if it is tucked away (and tuck it away again afterwards). */
  | "sidebar"
  /** Desktop: open a workspace if none is on screen (only when one exists). */
  | "workspace"
  /** Phone: go to the Agents tab's first page. */
  | "agents-tab";

export interface TourStepDef {
  /** What the step points at: a CSS selector, or several (the first one on screen wins). */
  target: string | readonly string[];
  title: string;
  /** One or two short sentences. `{search}` is replaced by the search shortcut (⌘K or Ctrl+K). */
  text: string;
  /** Show the step only while this is on screen too. */
  when?: string;
  /** What makes the target appear. The tour runs these first, in the order of its steps. */
  before?: TourAction;
  placement?: "auto" | "top" | "bottom";
}

export interface TourDef {
  id: string;
  /** The version that brought what the tour shows; absent = the welcome tour. */
  since?: string;
  shell: Shell;
  /** The tour starts by itself only once this is on screen (asked again on a replay: never waits). */
  waitFor?: string;
  steps: TourStepDef[];
}

export const WELCOME = "welcome";

/** The Agents row of the desktop sidebar (`PAGE.agents` in lib/nav.tsx; NavList rows take no attributes). */
const AGENTS_ROW = '[data-tour="sidebar"] li[data-value="__agents"]';

export const TOURS: readonly TourDef[] = [
  {
    id: WELCOME,
    shell: "desktop",
    // On a computer without workspaces the welcome screen ("Add workspace") comes first.
    waitFor: '[data-tour="new-agent"]',
    steps: [
      {
        target: '[data-tour="workspaces"]',
        when: '[data-tour="workspaces"] li',
        before: "sidebar",
        title: "Your projects",
        text: "Each workspace is a project folder, so its agents stay together and are one click away.",
      },
      {
        target: '[data-tour="new-agent"]',
        before: "workspace",
        title: "Agents side by side",
        text: "Start Claude, Codex or a shell in a pane of its own, and let several work at the same time.",
      },
      {
        target: '[data-tour="view-switch"]',
        title: "Chat or terminal",
        text: "Read a Claude agent as a chat, and switch to its terminal whenever you want to see everything.",
      },
      {
        target: ['[data-tour="needs-you"]', AGENTS_ROW],
        title: "Orange means it’s your turn",
        text: "An agent that needs you turns orange, one that failed turns red. Look away while they work: the sidebar keeps count, on every page.",
      },
      {
        target: '[data-tour="search"]',
        title: "Find anything",
        text: "Press {search} to jump to any project, agent or setting.",
      },
      {
        target: '[data-tour="phone"]',
        title: "On your phone too",
        text: "Turn on remote access in Settings to follow and answer your agents from your phone.",
        placement: "top",
      },
    ],
  },
  {
    id: WELCOME,
    shell: "phone",
    waitFor: '[data-tour="tabs"]',
    steps: [
      {
        // The first agent under "Needs you" (its label carries the mark), else the Agents tab.
        target: ['section:has(> [data-tour="needs-you"]) .na-agent-row', '[data-tour="needs-you"]', '[data-tour="tabs"] a[href="#/agents"]'],
        before: "agents-tab",
        title: "Your turn comes first",
        text: "When an agent needs you, it shows up first here, in orange.",
      },
      {
        target: '[data-tour="new-agent"]',
        title: "Start an agent",
        text: "Tap + to start Claude, Codex or a shell in one of your projects.",
      },
      {
        target: '[data-tour="tabs"] .fg-tabbar__bar',
        title: "Everything else",
        text: "Your projects and Settings are one tap away.",
        placement: "top",
      },
    ],
  },
];

/** The tour `id` for this shell; null when that shell has none. */
export function tourFor(id: string, shell: Shell, tours: readonly TourDef[] = TOURS): TourDef | null {
  return tours.find((t) => t.id === id && t.shell === shell) ?? null;
}

/** Every tour once (the desktop and the phone share ids), for `startMoment`. */
export function tourRefs(tours: readonly TourDef[] = TOURS): TourRef[] {
  const out: TourRef[] = [];
  for (const t of tours) if (!out.some((r) => r.id === t.id)) out.push(t.since ? { id: t.id, since: t.since } : { id: t.id });
  return out;
}

/** What to do before the tour starts: each step's `before`, once, in the order of the steps. */
export function actionsFor(tour: TourDef): TourAction[] {
  const out: TourAction[] = [];
  for (const s of tour.steps) if (s.before && !out.includes(s.before)) out.push(s.before);
  return out;
}

/** May the tour start by itself? (Its `waitFor` is on screen.) */
export function tourReady(tour: TourDef, onScreen: (selector: string) => boolean): boolean {
  return !tour.waitFor || onScreen(tour.waitFor);
}

export interface TourStepShown {
  /** The selector that was on screen (the first of the step's targets that was). */
  target: string;
  /** All of the step's selectors, in order: the shown target may change while the tour runs. */
  targets: string[];
  title: string;
  text: string;
  placement?: "auto" | "top" | "bottom";
  before?: TourAction;
}

const list = (t: string | readonly string[]) => (typeof t === "string" ? [t] : [...t]);

/** Fills `{name}` in a step's text. */
export function fillText(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all);
}

/**
 * The steps that can show now: those whose target (and `when`) is on screen, texts filled.
 * Null when none is left: a tour never opens empty.
 */
export function stepsOnScreen(tour: TourDef, onScreen: (selector: string) => boolean, vars: Record<string, string> = {}): TourStepShown[] | null {
  const out: TourStepShown[] = [];
  for (const s of tour.steps) {
    if (s.when && !onScreen(s.when)) continue;
    const targets = list(s.target);
    const target = targets.find(onScreen);
    if (!target) continue;
    out.push({ target, targets, title: s.title, text: fillText(s.text, vars), placement: s.placement, before: s.before });
  }
  return out.length ? out : null;
}

/**
 * A `role` of dialog, alert or menu that is a window over the page. An agent's question has the role
 * too (`alertdialog`), but it sits on the page and says so: `aria-modal="false"`.
 */
export function isWindow(el: Pick<Element, "getAttribute">): boolean {
  const modal = el.getAttribute("aria-modal");
  return modal === "true" || (modal !== "false" && ["alertdialog", "menu"].includes(el.getAttribute("role") ?? ""));
}
