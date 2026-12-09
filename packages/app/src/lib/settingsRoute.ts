// Which Settings section to show next, and (desktop) whether Settings is open. Anything can open
// Settings at a section (the command palette, a toast, old routes such as the former Remote and
// MCP pages): `requestSettingsSection`. The desktop shows Settings as a dialog over the page and
// follows `open`; the phone shell takes the request once and turns it into a route
// (`#/settings/<section>`).
import { create } from "zustand";

/** The page id of Settings in the main navigation (`useUi().workspace`). */
export const SETTINGS_PAGE = "__settings";

/** Former top-level pages that now live in Settings: old route id → section id. */
export const MOVED_TO_SETTINGS: Record<string, string> = {
  __remote: "remote",
  __mcp: "mcp",
};

/** Every section of Settings, by id. The ids are also the phone routes `#/settings/<id>`. */
export const SECTION_IDS = [
  "appearance",
  "notifications",
  "agents",
  "profiles",
  "mcp",
  "workspaces",
  "neural",
  "voice",
  "calls",
  "remote",
  "system",
  "discord",
  "about",
  "privacy",
] as const;
export type SectionId = (typeof SECTION_IDS)[number];

/** A place in Settings: a section and, inside it, the row to bring into view. */
export interface SettingsTarget {
  section: SectionId;
  anchor?: string;
}

/**
 * Sections that were merged into another one (regrouping, D96): old id → where its content is
 * now. Old links (`requestSettingsSection("updates")`, `#/settings/advanced`) keep working.
 */
export const SECTION_MOVED: Record<string, SettingsTarget> = {
  updates: { section: "about", anchor: "updates" },
  advanced: { section: "system", anchor: "keep-awake" },
  // Former top-level pages, by their old route ids.
  __remote: { section: "remote" },
  __mcp: { section: "mcp" },
  // Names the note and older builds used for the same places.
  design: { section: "appearance" },
  theme: { section: "appearance" },
  alerts: { section: "notifications" },
  account: { section: "remote" },
  devices: { section: "remote" },
  permissions: { section: "system", anchor: "permissions" },
  support: { section: "privacy" },
  changelog: { section: "about", anchor: "updates" },
};

/** Where a section id (old or current) is today; null for an id Settings never had. */
export function resolveSection(id: string | null | undefined): SettingsTarget | null {
  if (!id) return null;
  if ((SECTION_IDS as readonly string[]).includes(id)) return { section: id as SectionId };
  return SECTION_MOVED[id] ?? null;
}

interface SettingsRoute {
  /** A section asked for and not shown yet. */
  section: string | null;
  /** The row to bring into view once that section shows. */
  anchor: string | null;
  /** Desktop: the Settings dialog is open. */
  open: boolean;
}

export const useSettingsRoute = create<SettingsRoute>()(() => ({ section: null, anchor: null, open: false }));

/** Ask Settings to show `section` (it may not be mounted yet). Old ids land where their content moved. */
export function requestSettingsSection(section: string, anchor?: string) {
  const to = resolveSection(section);
  useSettingsRoute.setState({ section: to?.section ?? section, anchor: anchor ?? to?.anchor ?? null, open: true });
}

/** Take the pending request, if any. */
export function takeSettingsSection(): string | null {
  const { section } = useSettingsRoute.getState();
  if (section) useSettingsRoute.setState({ section: null });
  return section;
}

/** Take the row to bring into view, if one was asked for. */
export function takeSettingsAnchor(): string | null {
  const { anchor } = useSettingsRoute.getState();
  if (anchor) useSettingsRoute.setState({ anchor: null });
  return anchor;
}

/** Desktop: open Settings where it was left, or at `section`. */
export function openSettings(section?: string) {
  if (section) requestSettingsSection(section);
  else useSettingsRoute.setState({ open: true });
}

export function closeSettings() {
  useSettingsRoute.setState({ open: false });
}

// The release notes are an older sheet that would open underneath the Settings dialog. Settings
// steps aside for it and comes back, on the same section, once it is closed.
let aside = false;

/** Desktop: close Settings for a dialog that opens from it; `resumeSettings` brings it back. */
export function stepAside() {
  if (!useSettingsRoute.getState().open) return;
  aside = true;
  closeSettings();
}

/** Desktop: reopen Settings if it stepped aside. */
export function resumeSettings() {
  if (!aside) return;
  aside = false;
  openSettings();
}

/** Settings search: every word of `query` appears in `text` (title and keywords), any case. */
export function matchesQuery(query: string, text: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = text.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** The window event that starts the welcome tour again (Settings → About). The tour listens for it. */
export const TOUR_EVENT = "na:tour";

/** Replay the welcome tour. Settings closes first, so the tour's targets are on screen. */
export function requestTour() {
  closeSettings();
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(TOUR_EVENT));
}
