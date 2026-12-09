// The app's pages, once (D96): the desktop sidebar, the command palette and the phone's tabs all
// read this table, so a page has one name, one symbol and one place.
import { ClockArrowCirclepathIcon, FolderIcon, GaugeIcon, GearIcon, SparklesIcon, SquareGrid2x2Icon, type IconProps } from "fluid-goo";
import { Plane } from "lucide-react";
import type { ComponentType } from "react";
import { isArchived, type ArchivedFeature } from "./archive";
import { SETTINGS_PAGE } from "./settingsRoute";

/** Reserved ids in `useUi().workspace`; any other value is a workspace id. */
export const PAGE = {
  neural: "__neural",
  agents: "__agents",
  autopilot: "__autopilot",
  history: "__history",
  usage: "__usage",
  settings: SETTINGS_PAGE,
  /** Not a page: starts "Add workspace". */
  add: "__add",
} as const;
export type PageId = (typeof PAGE)[keyof typeof PAGE];

/** The page shown when nothing was picked. */
export const HOME = PAGE.agents;

/** Ids that may still be remembered as the shown page (old phone tabs, shelved pages): home stands in. */
export const LEGACY_HOME: string[] = ["__workspaces", "__more"];

export type PhoneTab = "agents" | "neural" | "projects" | "settings";

/** Fluid Goo has no aeroplane symbol yet; lucide's stands in at the same weight. */
const AutopilotIcon: ComponentType<IconProps> = ({ size = 18, className }) => <Plane size={typeof size === "number" ? size : 18} strokeWidth={1.75} className={className} aria-hidden />;

export interface PageDef {
  id: PageId;
  label: string;
  Icon: ComponentType<IconProps>;
  /** Extra words the palette matches. */
  keywords?: string;
  /** Where the phone shows it: its own tab, or a row on that tab. */
  phone: { tab: PhoneTab } | { rowOn: PhoneTab };
  /** Only when the computer supports it (Autopilot). */
  optional?: "autopilot";
  /** Shelved with this feature (lib/archive.ts). */
  feature?: ArchivedFeature;
}

/** Every page that was ever built, shelved ones included. */
export const ALL_PAGES: PageDef[] = [
  { id: PAGE.neural, label: "Neural", Icon: SparklesIcon, keywords: "assistant orchestrator chat call", phone: { tab: "neural" }, feature: "neural" },
  { id: PAGE.agents, label: "Agents", Icon: SquareGrid2x2Icon, keywords: "inbox sessions running needs you", phone: { tab: "agents" } },
  { id: PAGE.autopilot, label: "Autopilot", Icon: AutopilotIcon, keywords: "connectors feed reports", phone: { rowOn: "agents" }, optional: "autopilot", feature: "autopilot" },
  { id: PAGE.history, label: "History", Icon: ClockArrowCirclepathIcon, keywords: "past conversations resume", phone: { rowOn: "settings" }, feature: "history" },
  { id: PAGE.usage, label: "Usage", Icon: GaugeIcon, keywords: "limits cost tokens", phone: { rowOn: "settings" } },
  { id: PAGE.settings, label: "Settings", Icon: GearIcon, keywords: "preferences account", phone: { tab: "settings" } },
];

/** The pages the app has. */
export const PAGES: PageDef[] = ALL_PAGES.filter((p) => !p.feature || !isArchived(p.feature));
for (const p of ALL_PAGES) if (p.feature && isArchived(p.feature)) LEGACY_HOME.push(p.id);

const ALL_PHONE_TABS: { id: PhoneTab; label: string; Icon: ComponentType<IconProps> }[] = [
  { id: "agents", label: "Agents", Icon: SquareGrid2x2Icon },
  { id: "neural", label: "Neural", Icon: SparklesIcon },
  { id: "projects", label: "Projects", Icon: FolderIcon },
  { id: "settings", label: "Settings", Icon: GearIcon },
];
export const PHONE_TABS = ALL_PHONE_TABS.filter((t) => t.id !== "neural" || !isArchived("neural"));

export const pageOf = (id: string | null | undefined): PageDef | undefined => PAGES.find((p) => p.id === id);
