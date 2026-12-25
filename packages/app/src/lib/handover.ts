// A window made narrow (or wide again) changes shells: the desktop's (lib/store.ts `workspace`, the
// layout's focused pane) and the phone's (lib/phoneRoute.ts) each keep a place of their own. These
// two functions carry the place across, so the chat one was reading is the chat one goes on reading.
import type { WorkspaceLayout } from "@neuralagent/protocol";
import { activeTab, panes } from "./layout.ts";
import { PAGE } from "./pages.ts";
import type { Nav } from "./phoneRoute.ts";

/** Where the desktop is: a page or a workspace, with Settings over it or not. */
export interface DeskPlace {
  /** A page id (`PAGE`) or a workspace id; null while nothing was picked. */
  page: string | null;
  /** The shown workspace's layout. */
  layout?: WorkspaceLayout;
  /** The section the Settings dialog shows, while it is open. */
  settings?: string;
}

/** The phone's page for what the desktop shows. */
export function phonePlaceOf({ page, layout, settings }: DeskPlace): Nav {
  if (settings) return { tab: "settings", stack: [{ k: "section", id: settings }] };
  switch (page) {
    case PAGE.neural:
      return { tab: "neural", stack: [] };
    case PAGE.usage:
      return { tab: "settings", stack: [{ k: "usage" }] };
    case PAGE.history:
      return { tab: "settings", stack: [{ k: "history" }] };
  }
  if (!page || page.startsWith("__")) return { tab: "agents", stack: [] };
  const tab = layout && activeTab(layout);
  const pane = tab && panes(tab.root).find((p) => p.id === (tab.zoomed ?? tab.focused));
  if (pane?.content.kind === "terminal") return { tab: "agents", stack: [{ k: "agent", sid: pane.content.session }] };
  // An empty pane, a preview, the files: the project they belong to.
  return { tab: "projects", stack: [{ k: "project", id: page }] };
}

/** What the desktop shows for the phone's page: an agent, a page or workspace, or Settings (null: where it was left). */
export function deskPlaceOf({ tab, stack }: Nav): { agent: string } | { page: string } | { settings: string | null } | null {
  const top = stack.at(-1);
  switch (top?.k) {
    case "agent":
      return { agent: top.sid };
    case "project":
      return { page: top.id };
    case "files":
    case "file":
      return top.ws === "home" ? null : { page: top.ws };
    case "usage":
      return { page: PAGE.usage };
    case "history":
      return { page: PAGE.history };
    case "section":
      return { settings: top.id };
  }
  if (tab === "agents") return { page: PAGE.agents };
  if (tab === "neural") return { page: PAGE.neural };
  // The list of projects is the sidebar.
  return tab === "settings" ? { settings: null } : null;
}
