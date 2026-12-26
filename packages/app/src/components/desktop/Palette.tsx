// The command palette (⌘K), on Fluid Goo's `CommandPalette`: go to an agent by its name, start one
// in the workspace on screen or split its panes, jump to a workspace or a page, open a Settings section directly.
// Agents that want you come first. The Claude view has its own, separate
// palette for slash commands (components/claude).
import type { State, Session, Workspace } from "@neuralagent/protocol";
import { useCoreAvailable, openCoreDialog } from "../CoreDialog";
import { AGENT_STATUS_LABEL, ArrowRightIcon, ArrowUpCircleIcon, ArrowsExpandIcon, CommandPalette, FolderBadgePlusIcon, FolderIcon, GearIcon, InternaldriveIcon, IphoneIcon, PaintbrushIcon, PuzzlepieceExtensionIcon, SidebarLeftIcon, type CommandItem } from "fluid-goo";
import { useMemo, useRef } from "react";
import { type PageDef } from "../../lib/nav";
import { useDaemon } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { useAgentChoices } from "../EmptyPane";
import { choiceDetails } from "../workspace/agents";
import { useFilesSupported } from "../files/support";
import { KEYS, combo } from "../workspace/keys";
import { SplitDownIcon, SplitRightIcon } from "../workspace/paneMenu";
import { requestInWorkspace, type WorkspaceAction } from "../workspace/requests";
import { agentNumbers, rowMark } from "./attention";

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
  /** The text in its field. */
  words: string;
  onWords: (words: string) => void;
  pages: PageDef[];
  workspaces: Workspace[];
  /** What a workspace's row says ("Needs you", "Working", …), shown next to its name. */
  markOf: (w: Workspace) => string | undefined;
  /** The workspace on screen: agents start there. */
  shown: Workspace | undefined;
  onGo: (id: string) => void;
  onAgent: (sid: string) => void;
  /** The next agent that wants you; missing while none does. */
  onNext?: () => void;
  onSettings: (section?: string) => void;
  onAddWorkspace: () => void;
  sidebarShown: boolean;
  onToggleSidebar: () => void;
}

/** It comes out of the sidebar's Search and goes back there, also by ⌘K; with the sidebar away it opens in its place. */
const SEARCH = {
  get current() {
    return document.querySelector<HTMLElement>(".na-side__search");
  },
};

export function Palette({ open, onOpenChange, words, onWords, pages, workspaces, markOf, shown, onGo, onAgent, onNext, onSettings, onAddWorkspace, sidebarShown, onToggleSidebar }: PaletteProps) {
  const core = useCoreAvailable();
  // Closed, it follows nothing; on its way out it keeps the list it had.
  const held = useRef<State | null>(null);
  const state = useDaemon((c) => (open ? (held.current = c.state) : held.current));
  const { sessions, layouts } = state ?? {};
  const profiles = useDaemon((c) => c.state?.profiles);
  const choices = useAgentChoices();
  const filesOk = useFilesSupported();
  const agents = useMemo(() => {
    const rank = { needs: 0, failed: 1, working: 2, done: 3 } as const;
    const nth = agentNumbers(sessions && { sessions, layouts: layouts ?? {} });
    const of = (s: Session) => rowMark([s], false);
    return Object.values(sessions ?? {})
      .filter((s) => workspaces.some((w) => w.id === s.workspace_id))
      .map((s) => ({ s, nth: nth.get(s.id), mark: of(s), n: rank[of(s) ?? "done"] }))
      .sort((a, b) => a.n - b.n || b.s.status_since - a.s.status_since);
  }, [sessions, layouts, workspaces]);
  const ask = (action: WorkspaceAction) => {
    if (!shown) return;
    onGo(shown.id);
    requestInWorkspace(shown.id, action);
  };
  const details = choiceDetails(choices);
  const items = useMemo<CommandItem[]>(
    () => [
      ...agents.map(({ s, nth, mark }) => ({
        id: `agent-${s.id}`,
        group: "Agents",
        label: nth ? `${s.title} ${nth}` : s.title,
        keywords: [workspaces.find((w) => w.id === s.workspace_id)?.name ?? "", profiles?.find((p) => p.id === s.profile_id)?.name ?? "", mark ? AGENT_STATUS_LABEL[mark] : ""],
        icon: <AgentLogo profile={profiles?.find((p) => p.id === s.profile_id)} size={16} tone="mono" />,
        description: [mark && AGENT_STATUS_LABEL[mark], workspaces.find((w) => w.id === s.workspace_id)?.name].filter(Boolean).join(" · "),
        onSelect: () => onAgent(s.id),
      })),
      ...(onNext ? [{ id: "next-agent", group: "Actions", label: "Next agent that needs you", keywords: ["waiting", "failed", "jump"], icon: <ArrowRightIcon />, shortcut: "mod+j", onSelect: onNext }] : []),
      ...(shown
        ? choices.map((p) => ({
            id: `start-${p.id}`,
            group: "Actions",
            label: `New ${p.name}`,
            keywords: ["start", "agent", "new", p.engine, shown.name],
            icon: <AgentLogo profile={p} size={16} tone="mono" />,
            description: [details[p.id], shown.name].filter(Boolean).join(" · "),
            onSelect: () => ask({ start: p }),
          }))
        : []),
      ...(shown
        ? [
            ...(filesOk ? [{ id: "files", group: "Actions", label: "Files", keywords: ["folder", "browse", "open"], icon: <FolderIcon />, description: shown.name, onSelect: () => ask({ act: "files" }) }] : []),
            { id: "split-right", group: "Actions", label: "Split right", keywords: ["pane", "column"], icon: <SplitRightIcon />, shortcut: combo(KEYS.splitRight), onSelect: () => ask({ act: "split-right" }) },
            { id: "split-down", group: "Actions", label: "Split down", keywords: ["pane", "row"], icon: <SplitDownIcon />, shortcut: combo(KEYS.splitDown), onSelect: () => ask({ act: "split-down" }) },
            { id: "zoom", group: "Actions", label: "Zoom the pane", keywords: ["maximize", "full", "restore"], icon: <ArrowsExpandIcon />, shortcut: combo(KEYS.zoom), onSelect: () => ask({ act: "zoom" }) },
          ]
        : []),
      ...workspaces.map((w) => ({
        id: `ws-${w.id}`,
        group: "Workspaces",
        label: w.name,
        keywords: [w.path, w.ssh?.host ?? ""],
        icon: w.ssh ? <InternaldriveIcon /> : <FolderIcon />,
        description: markOf(w),
        onSelect: () => onGo(w.id),
      })),
      ...pages.map((p, i) => ({ id: p.id, group: "Go to", label: p.label, keywords: p.keywords?.split(" "), icon: <p.Icon />, shortcut: shown ? undefined : `mod+${i + 1}`, onSelect: () => onGo(p.id) })),
      { id: "settings", group: "Go to", label: "Settings", keywords: ["preferences", "account"], icon: <GearIcon />, shortcut: "mod+,", onSelect: () => onSettings() },
      ...SETTINGS_SHORTCUTS.map(({ section, ...s }) => ({ ...s, group: "Go to", onSelect: () => onSettings(section) })),
      { id: "add-workspace", group: "Actions", label: "Add workspace…", keywords: ["folder", "project", "open", "new"], icon: <FolderBadgePlusIcon />, onSelect: onAddWorkspace },
      ...(core ? [{ id: "ask-core", group: "Actions", label: "Ask NeuralCore…", keywords: ["search", "notes", "mail", "core"], icon: <InternaldriveIcon />, onSelect: openCoreDialog }] : []),
      { id: "toggle-sidebar", group: "Actions", label: sidebarShown ? "Hide sidebar" : "Show sidebar", keywords: ["navigation", "sidebar"], icon: <SidebarLeftIcon />, shortcut: "mod+b", onSelect: onToggleSidebar },
    ],
    // The callbacks are recreated each render and do the same thing: the data decides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [agents, profiles, choices, shown?.id, filesOk, !!onNext, workspaces, pages, sidebarShown, core, workspaces.map(markOf).join("|")],
  );
  // The window's own key handler opens it (shortcuts.ts: a focused terminal keeps plain Ctrl+K).
  return <CommandPalette items={items} open={open} onOpenChange={onOpenChange} originRef={SEARCH} query={words} onQueryChange={onWords} hotkey={false} placeholder="Find an agent, or start one…" aria-label="Command palette" />;
}
