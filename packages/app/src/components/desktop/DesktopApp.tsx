// The desktop window (D96): sidebar, pages, workspaces, the command palette. Everything that is
// the same on a phone (alerts, calls, tray, shared sheets) lives in App.tsx and arrives as `shared`.
import type { Workspace } from "@neuralagent/protocol";
import { AppShell, Button, CommandPalette, ConfirmSheet, ConnectionPill, Empty, NavPage, Page, Sidebar, toast, ACTIVITY_LABEL, type CommandGroup, type NavItem } from "@neuralagent/ui";
import { ArrowDownToLine, Copy, Folder, FolderGit2, FolderOpen, FolderPlus, Gauge, History, LayoutDashboard, Palette, Pencil, Pin, PinOff, Plug, Server, Settings, Smartphone, Sparkles, Trash2, Plane } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AccountRow } from "../AccountRow";
import { UpdateBadge } from "../UpdateBadge";
import { AgentsDashboard } from "../AgentsDashboard";
import { BrandMark } from "../BrandMark";
import { HistoryPage } from "../HistoryPage";
import { UsagePage } from "../UsagePage";
import { SettingsPage } from "../SettingsPage";
import { addWorkspaceFlow, changeFolderFlow } from "../AddWorkspace";
import { NeuralPage } from "../NeuralPage";
import { AutopilotPage } from "../autopilot/AutopilotPage";
import { useAutopilotSupported, usePilotUi } from "../autopilot/hooks";
import { attentionCount } from "../../lib/autopilot";
import { WorkspaceView } from "../WorkspaceView";
import { ZoomControl } from "../ZoomControl";
import { activityOf } from "../../lib/status";
import { writeClipboard } from "../../lib/clipboard";
import { LEGACY_HOME, PAGE } from "../../lib/nav";
import { useClient, useDaemon, usePlatform, useUi } from "../../lib/store";
import { MOVED_TO_SETTINGS, requestSettingsSection } from "../../lib/settingsRoute";

const ADD = PAGE.add;
const NEURAL = PAGE.neural;
const AGENTS = PAGE.agents;
const AUTOPILOT = PAGE.autopilot;
const HISTORY = PAGE.history;
const USAGE = PAGE.usage;
const SETTINGS = PAGE.settings;

/** Settings sections the command palette reaches directly (⌘K). */
const SETTINGS_SHORTCUTS = [
  { id: "set-remote", section: "remote", label: "Remote access", Icon: Smartphone, keywords: "phone devices pair pairing account sign in" },
  { id: "set-mcp", section: "mcp", label: "MCP servers", Icon: Plug, keywords: "tools servers mcp" },
  { id: "set-appearance", section: "appearance", label: "Appearance", Icon: Palette, keywords: "theme dark light colour color" },
  { id: "set-updates", section: "updates", label: "Updates", Icon: ArrowDownToLine, keywords: "version update changelog" },
];

/** The workspace on screen right now (undefined on a page), for App.tsx's alert rules. */
export function useShownWorkspace(): Workspace | undefined {
  const workspace = useUi((u) => u.workspace);
  const list = useDaemon((c) => c.state?.workspaces);
  return useMemo(() => {
    if (workspace === null || LEGACY_HOME.includes(workspace) || (Object.values(PAGE) as string[]).includes(workspace) || MOVED_TO_SETTINGS[workspace]) return undefined;
    const sorted = [...(list ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order);
    return sorted.find((w) => w.id === workspace) ?? sorted[0];
  }, [workspace, list]);
}

export function DesktopApp({ shared, disconnected }: { shared: ReactNode; disconnected: boolean }) {
  const client = useClient();
  const platform = usePlatform();
  const state = useDaemon((c) => c.state);
  const { workspace, setWorkspace, sidebarPinned, setSidebarPinned } = useUi();

  const workspaces = useMemo(() => [...(state?.workspaces ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order), [state?.workspaces]);
  // Neural is the home screen until something else is picked.
  // The old phone tabs (Workspaces, More) are not desktop pages: Neural stands in.
  const neural = workspace === NEURAL || workspace === null || LEGACY_HOME.includes(workspace);
  const dashboard = workspace === AGENTS;
  const autopilotPage = workspace === AUTOPILOT;
  // Old routes of pages that moved into Settings (remembered from an earlier run, links) open their section.
  const moved = workspace ? MOVED_TO_SETTINGS[workspace] : undefined;
  useEffect(() => {
    if (!moved) return;
    requestSettingsSection(moved);
    setWorkspace(SETTINGS);
  }, [moved, setWorkspace]);
  const settingsOpen = workspace === SETTINGS || !!moved;
  const history = workspace === HISTORY;
  const usage = workspace === USAGE;
  const current = neural || dashboard || autopilotPage || settingsOpen || history || usage ? undefined : (workspaces.find((w) => w.id === workspace) ?? workspaces[0]);

  const addWorkspace = async () => {
    // This computer (system dialog) or another one over SSH; phones and browsers browse folders.
    const w = await addWorkspaceFlow(client, platform);
    if (w) setWorkspace(w.id);
  };

  const allStatuses = Object.values(state?.sessions ?? {}).map((s) => s.status);
  const waiting = allStatuses.filter((s) => s === "waiting").length;
  // Autopilot (D87): shown when the daemon has it; the dot works, the count is what needs you.
  const autopilotOn = useAutopilotSupported();
  const pilotsWorking = (state?.autopilot?.pilots ?? []).some((p) => p.status === "working");
  const pilotCount = attentionCount(state?.autopilot);
  // Remote sign-in waits for approval: shown on Settings → Remote access, the account and the More tab.
  const remoteWaiting = platform.kind === "desktop" && state?.remote.status === "pending" ? ("waiting" as const) : undefined;
  // Workspaces in the sidebar: right-click to rename (the folder stays), pin, copy the path or
  // remove; drag to reorder. Dropped next to pinned ones, a workspace becomes pinned (and back).
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Workspace | null>(null);
  const updateWs = (id: string, p: { name?: string; pinned?: boolean; order?: number }) =>
    client.req({ m: "workspace_update", p: { id, ...p } }).catch((e) => toast((e as Error).message, { tone: "danger" }));
  const reorderWs = (ids: string[], moved: string) => {
    const byId = new Map(workspaces.map((w) => [w.id, w]));
    const at = ids.indexOf(moved);
    const above = byId.get(ids[at - 1] ?? "");
    const pinned = above ? above.pinned : !!byId.get(ids[at + 1] ?? "")?.pinned;
    ids.forEach((id, order) => {
      const w = byId.get(id);
      if (!w) return;
      const p = { ...(w.order !== order && { order }), ...(id === moved && w.pinned !== pinned && { pinned }) };
      if (Object.keys(p).length) void updateWs(id, p);
    });
  };
  const wsMenu = (w: Workspace) => [
    { label: "Rename", Icon: Pencil, onSelect: () => setRenaming(w.id) },
    { label: w.pinned ? "Unpin" : "Pin to top", Icon: w.pinned ? PinOff : Pin, onSelect: () => void updateWs(w.id, { pinned: !w.pinned }) },
    { label: "Change folder…", Icon: FolderOpen, onSelect: () => void changeFolderFlow(client, platform, w) },
    { label: "Copy folder path", Icon: Copy, onSelect: () => void writeClipboard(w.path, platform).then((ok) => toast(ok ? "Path copied" : "Could not copy the path", ok ? undefined : { tone: "danger" })) },
    { label: "Remove…", Icon: Trash2, destructive: true, divider: true, onSelect: () => setRemoving(w) },
  ];

  const items: NavItem[] = [
    { id: NEURAL, label: "Neural", Icon: Sparkles, activity: state?.orchestrator.busy ? "working" : undefined },
    { id: AGENTS, label: "Agents", Icon: LayoutDashboard, activity: waiting > 0 ? "waiting" : undefined },
    ...(autopilotOn ? [{ id: AUTOPILOT, label: "Autopilot", Icon: Plane, activity: pilotsWorking ? ("working" as const) : pilotCount > 0 ? ("waiting" as const) : undefined, badge: pilotCount > 0 }] : []),
    { id: HISTORY, label: "History", Icon: History },
    { id: USAGE, label: "Usage", Icon: Gauge },
    ...workspaces.map((w) => {
      const statuses = Object.values(state?.sessions ?? {}).filter((s) => s.workspace_id === w.id).map((s) => s.status);
      // "Done" means finished and not looked at yet: the open workspace never shows it.
      const act = activityOf(statuses.filter((s) => s !== "done" || w.id !== current?.id));
      return {
        id: w.id,
        label: w.name,
        Icon: w.ssh ? Server : w.git ? FolderGit2 : Folder,
        group: "Workspaces",
        activity: act,
        menu: wsMenu(w),
        reorder: true,
        title: w.ssh ? `${w.ssh.host}:${w.path}` : w.path,
      };
    }),
    { id: ADD, label: "Add workspace", Icon: FolderPlus, groupStart: workspaces.length > 0 },
  ];

  const selected = neural ? NEURAL : dashboard ? AGENTS : autopilotPage ? AUTOPILOT : history ? HISTORY : usage ? USAGE : settingsOpen ? SETTINGS : (current?.id ?? "");
  const go = (id: string) => (id === ADD ? void addWorkspace() : setWorkspace(id));
  const openSettings = (section: string) => {
    requestSettingsSection(section);
    setWorkspace(SETTINGS);
  };
  // ⌘K (desktop sidebar): jump to any page or workspace, or start something.
  const [palette, setPalette] = useState(false);
  const paletteGroups: CommandGroup[] = [
    {
      label: "Workspaces",
      items: items.filter((i) => i.group === "Workspaces").map((i) => ({ id: i.id, label: i.label, Icon: i.Icon, detail: i.activity ? ACTIVITY_LABEL[i.activity] : undefined, onSelect: () => setWorkspace(i.id) })),
    },
    {
      label: "Go to",
      items: [
        ...items.filter((i) => !i.group && i.id !== ADD).map((i) => ({ id: i.id, label: i.label, Icon: i.Icon, onSelect: () => setWorkspace(i.id) })),
        { id: SETTINGS, label: "Settings", Icon: Settings, keywords: "preferences account", onSelect: () => setWorkspace(SETTINGS) },
        ...SETTINGS_SHORTCUTS.map((s) => ({ ...s, onSelect: () => openSettings(s.section) })),
      ],
    },
    {
      label: "Actions",
      items: [
        { id: "add-workspace", label: "Add workspace…", Icon: FolderPlus, keywords: "folder project open", onSelect: () => void addWorkspace() },
        ...(autopilotOn
          ? [{ id: "new-connector", label: "New connector…", Icon: Plug, keywords: "autopilot connect discord github email", onSelect: () => { setWorkspace(AUTOPILOT); usePilotUi.getState().askConnectors(true); } }]
          : []),
      ],
    },
  ];

  const body = !state ? (
    <div className="h-full" />
  ) : autopilotPage ? (
    <AutopilotPage />
  ) : neural ? (
    <NeuralPage onSettings={() => setWorkspace(SETTINGS)} />
  ) : settingsOpen ? (
    <SettingsPage />
  ) : dashboard ? (
    <AgentsDashboard />
  ) : history ? (
    <HistoryPage />
  ) : usage ? (
    <UsagePage />
  ) : current ? (
    <WorkspaceView key={current.id} workspaceId={current.id} />
  ) : (
    <Page title="Welcome" eyebrow="NeuralAgent">
      <Empty
        Icon={FolderPlus}
        title="Add a workspace"
        detail="A workspace is a project folder. Agents you start there run in panes and keep running when you close the window."
        action={
          <Button Icon={FolderPlus} onClick={addWorkspace}>
            Add workspace
          </Button>
        }
      />
    </Page>
  );

  return (
    <AppShell
      sidebar={
        <Sidebar
          items={items}
          value={settingsOpen ? "" : selected}
          onChange={go}
          search={() => setPalette((v) => !v)}
          brand={{ mark: <BrandMark size={20} className="text-ink" />, word: <span className="text-button text-bright">NeuralAgent</span> }}
          above={(open) => <UpdateBadge open={open} />}
          footer={(open) => <AccountRow open={open} active={settingsOpen} activity={remoteWaiting} onSettings={() => setWorkspace(SETTINGS)} />}
          pinned={sidebarPinned}
          onPinnedChange={setSidebarPinned}
          onReorder={reorderWs}
          renaming={renaming}
          onRename={(id, name) => {
            setRenaming(null);
            if (name) void updateWs(id, { name });
          }}
          // macOS draws the window buttons over the top-left corner.
          className={platform.trafficLights ? "top-7" : undefined}
        />
      }
    >
      <NavPage id={selected || "welcome"} depth={0}>
        {body}
      </NavPage>
      <ConnectionPill show={disconnected} />
      <CommandPalette open={palette} onClose={() => setPalette(false)} groups={paletteGroups} placeholder="Jump to a workspace or page…" />
      {shared}
      <ConfirmSheet
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing) await client.req({ m: "workspace_remove", p: { id: removing.id } }).catch((e) => toast((e as Error).message, { tone: "danger" }));
        }}
        title={`Remove ${removing?.name ?? "workspace"}?`}
        message="It leaves NeuralAgent and its agents stop; the folder and its files stay on the computer."
        confirmLabel="Remove"
        destructive
        Icon={Trash2}
      />
      <ZoomControl />
    </AppShell>
  );
}
