// The command palette (⌘K), on Fluid Goo's `CommandPalette`: jump to a workspace or a page,
// open a Settings section directly, or start something. The Claude view has its own, separate
// palette for slash commands (components/claude).
import type { Workspace } from "@neuralagent/protocol";
import { ArrowUpCircleIcon, CommandPalette, FolderBadgePlusIcon, FolderIcon, GearIcon, InternaldriveIcon, IphoneIcon, PaintbrushIcon, PlusIcon, PuzzlepieceExtensionIcon, SidebarLeftIcon, type CommandItem } from "fluid-goo";
import { useMemo } from "react";
import { type PageDef } from "../../lib/nav";

/** Settings sections the palette reaches directly. */
const SETTINGS_SHORTCUTS = [
  { id: "set-remote", section: "remote", label: "Remote access", icon: <IphoneIcon />, keywords: ["phone", "devices", "pair", "pairing", "account", "sign in"] },
  { id: "set-mcp", section: "mcp", label: "MCP servers", icon: <PuzzlepieceExtensionIcon />, keywords: ["tools", "servers", "mcp"] },
  { id: "set-appearance", section: "appearance", label: "Appearance", icon: <PaintbrushIcon />, keywords: ["theme", "dark", "light", "colour", "color"] },
  { id: "set-updates", section: "updates", label: "Updates", icon: <ArrowUpCircleIcon />, keywords: ["version", "update", "changelog"] },
];

export interface PaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pages: PageDef[];
  workspaces: Workspace[];
  /** What a workspace's row says ("Needs you", "Working", …), shown next to its name. */
  markOf: (w: Workspace) => string | undefined;
  onGo: (id: string) => void;
  onSettings: (section?: string) => void;
  onAddWorkspace: () => void;
  /** Present when this computer has Autopilot. */
  onNewConnector?: () => void;
  sidebarShown: boolean;
  onToggleSidebar: () => void;
}

export function Palette({ open, onOpenChange, pages, workspaces, markOf, onGo, onSettings, onAddWorkspace, onNewConnector, sidebarShown, onToggleSidebar }: PaletteProps) {
  const items = useMemo<CommandItem[]>(
    () => [
      ...workspaces.map((w) => ({
        id: `ws-${w.id}`,
        group: "Workspaces",
        label: w.name,
        keywords: [w.path, w.ssh?.host ?? ""],
        icon: w.ssh ? <InternaldriveIcon /> : <FolderIcon />,
        description: markOf(w),
        onSelect: () => onGo(w.id),
      })),
      ...pages.map((p, i) => ({ id: p.id, group: "Go to", label: p.label, keywords: p.keywords?.split(" "), icon: <p.Icon />, shortcut: `mod+${i + 1}`, onSelect: () => onGo(p.id) })),
      { id: "settings", group: "Go to", label: "Settings", keywords: ["preferences", "account"], icon: <GearIcon />, shortcut: "mod+,", onSelect: () => onSettings() },
      ...SETTINGS_SHORTCUTS.map(({ section, ...s }) => ({ ...s, group: "Go to", onSelect: () => onSettings(section) })),
      { id: "add-workspace", group: "Actions", label: "Add workspace…", keywords: ["folder", "project", "open", "new"], icon: <FolderBadgePlusIcon />, onSelect: onAddWorkspace },
      ...(onNewConnector ? [{ id: "new-connector", group: "Actions", label: "New connector…", keywords: ["autopilot", "connect", "discord", "github", "email"], icon: <PlusIcon />, onSelect: onNewConnector }] : []),
      { id: "toggle-sidebar", group: "Actions", label: sidebarShown ? "Hide sidebar" : "Show sidebar", keywords: ["navigation", "sidebar"], icon: <SidebarLeftIcon />, shortcut: "mod+b", onSelect: onToggleSidebar },
    ],
    // The callbacks are recreated each render and do the same thing: the data decides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspaces, pages, sidebarShown, !!onNewConnector, workspaces.map(markOf).join("|")],
  );
  // The window's own key handler opens it (shortcuts.ts: a focused terminal keeps plain Ctrl+K).
  return <CommandPalette items={items} open={open} onOpenChange={onOpenChange} hotkey={false} placeholder="Jump to a workspace or page…" aria-label="Command palette" />;
}
