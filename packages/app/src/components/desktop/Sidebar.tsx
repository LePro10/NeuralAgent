// The desktop sidebar (D96), three parts for Fluid Goo's `AppShell`:
//   SidebarHead  brand + the search field that opens the palette (pinned above the rows)
//   SidebarNav   the pages, then the workspaces (Fluid Goo's `NavList`: one selection drop)
//   SidebarFoot  the account (opens Settings) and the version / Update (pinned below the rows)
//
// A row says at most one thing about status: Agents carries how many agents want you, a
// workspace carries one mark for its most urgent state (attention.ts), in the vocabulary of
// `components/status/AgentStatus`.
import type { Workspace } from "@neuralagent/protocol";
import {
  AGENT_STATUS_LABEL,
  AgentStatusSymbol,
  ArrowDownIcon,
  ArrowUpIcon,
  Badge,
  Button,
  CopyIcon,
  Dialog,
  FolderBadgePlusIcon,
  FolderFillIcon,
  FolderIcon,
  InlineEdit,
  InternaldriveIcon,
  Kbd,
  NavList,
  PencilIcon,
  PinFillIcon,
  SearchField,
  TrashIcon,
  toast,
  useContextMenu,
  type ContextMenuEntry,
  type NavSection,
} from "fluid-goo";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from "react";
import { AccountRow } from "../AccountRow";
import { addWorkspaceFlow, changeFolderFlow } from "../AddWorkspace";
import { BrandMark } from "../BrandMark";
import { UpdateBadge } from "../UpdateBadge";
import { writeClipboard } from "../../lib/clipboard";
import { PAGE, type PageDef } from "../../lib/nav";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { canMove, moveWorkspace, rowMark, type RowMark } from "./attention";

const MARK_LABEL: Record<RowMark, string> = { needs: AGENT_STATUS_LABEL.needs, failed: AGENT_STATUS_LABEL.failed, working: AGENT_STATUS_LABEL.working, done: AGENT_STATUS_LABEL.done };

/** Brand and search. `onSearch` opens the command palette (it grows out of the field). */
export function SidebarHead({ onSearch }: { onSearch: () => void }) {
  return (
    <div className="na-side__head">
      <div className="na-side__brand" data-tauri-drag-region>
        <BrandMark size={20} className="na-side__mark" />
        <span>NeuralAgent</span>
      </div>
      <div data-tour="search">
        <SearchField
          size="sm"
          readOnly
          placeholder="Search"
          aria-label="Search pages, workspaces and actions"
          aria-haspopup="dialog"
          trailing={<Kbd keys="mod+k" variant="plain" size="sm" />}
          className="na-side__search"
          onClick={onSearch}
          onKeyDown={(e) => {
            // A letter typed here belongs to the palette; Return and Space open it too.
            if (e.key === "Enter" || e.key === " " || (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey)) {
              e.preventDefault();
              onSearch();
            }
          }}
        />
      </div>
    </div>
  );
}

const stop = (e: SyntheticEvent) => e.stopPropagation();

/** A workspace's name in its row; while renaming, the same text edits where it stands. */
function WorkspaceName({ w, renaming, onRename }: { w: Workspace; renaming: boolean; onRename: (name: string | null) => void }) {
  const path = w.ssh ? `${w.ssh.host}:${w.path}` : w.path;
  if (!renaming)
    return (
      <span className="na-side__ws" title={path}>
        {w.name}
      </span>
    );
  return (
    // The row behind is a button: keys and clicks in the field stay in the field.
    <span className="na-side__rename" onClick={stop} onPointerDown={stop} onKeyDown={stop} onKeyUp={stop}>
      <InlineEdit defaultValue={w.name} defaultEditing required maxLength={80} aria-label="Workspace name" onValueChange={(name) => onRename(name.trim() || null)} onEditingChange={(editing) => !editing && onRename(null)} />
    </span>
  );
}

export interface SidebarNavProps {
  pages: PageDef[];
  workspaces: Workspace[];
  /** The selected row: a page id, a workspace id, or "" (Settings lives in the foot). */
  value: string;
  /** The workspace on screen (its finished agents count as looked at). */
  shown: string | undefined;
  /** Agents that want you (the Agents row) and Autopilot items that do. */
  counts: { agents: number; autopilot: number };
  onChange: (id: string) => void;
  /** Missing while the computer is out of reach: adding cannot work then. */
  onAdd?: () => void;
}

export function SidebarNav({ pages, workspaces, value, shown, counts, onChange, onAdd }: SidebarNavProps) {
  const client = useClient();
  const platform = usePlatform();
  const sessions = useDaemon((c) => c.state?.sessions);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Workspace | null>(null);
  // The dialog keeps the name while it leaves.
  const lastRemoving = useRef<Workspace | null>(null);
  if (removing) lastRemoving.current = removing;

  const update = (id: string, p: { name?: string; pinned?: boolean; order?: number }) => client.req({ m: "workspace_update", p: { id, ...p } }).catch((e) => void toast.danger((e as Error).message));
  const move = (w: Workspace, by: -1 | 1) => moveWorkspace(workspaces, w.id, by).forEach((p) => void update(p.id, { order: p.order }));

  const menuFor = (w: Workspace): ContextMenuEntry[] => [
    { label: "Rename", icon: <PencilIcon />, onSelect: () => setRenaming(w.id) },
    { label: w.pinned ? "Unpin" : "Pin to top", icon: <PinFillIcon />, onSelect: () => void update(w.id, { pinned: !w.pinned }) },
    { label: "Move up", icon: <ArrowUpIcon />, disabled: !canMove(workspaces, w.id, -1), onSelect: () => move(w, -1) },
    { label: "Move down", icon: <ArrowDownIcon />, disabled: !canMove(workspaces, w.id, 1), onSelect: () => move(w, 1) },
    { separator: true },
    { label: "Change folder…", icon: <FolderIcon />, onSelect: () => void changeFolderFlow(client, platform, w) },
    { label: "Copy folder path", icon: <CopyIcon />, onSelect: () => void writeClipboard(w.path, platform).then((ok) => (ok ? toast("Path copied") : toast.danger("Could not copy the path"))) },
    { separator: true },
    { label: "Remove…", icon: <TrashIcon />, danger: true, onSelect: () => setRemoving(w) },
  ];
  const menu = useContextMenu<Workspace>({ items: menuFor, "aria-label": "Workspace" });

  // fluid-goo gap: NavList rows take no handlers, so the right-click menu is found from the row
  // the event came from (`li[data-value]`) and opened on that row.
  const rowOf = (target: EventTarget): { el: HTMLElement; w: Workspace } | null => {
    const li = target instanceof Element ? target.closest<HTMLElement>("li[data-value]") : null;
    const w = li && workspaces.find((x) => x.id === li.dataset.value);
    const el = li?.querySelector<HTMLElement>("button") ?? li;
    return w && el ? { el, w } : null;
  };
  const onContextMenu = (e: MouseEvent) => {
    const row = rowOf(e.target);
    if (!row || renaming === row.w.id) return;
    e.preventDefault();
    menu.openFor(row.el, row.w);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!((e.key === "F10" && e.shiftKey) || e.key === "ContextMenu")) return;
    const row = rowOf(e.target);
    if (!row) return;
    e.preventDefault();
    menu.openFor(row.el, row.w);
  };

  const sections = useMemo<NavSection[]>(() => {
    const count = (n: number, what: string) => (n > 0 ? <Badge tone="warning" size="sm" aria-label={`${n} ${what}`}>{n}</Badge> : undefined);
    return [
      {
        id: "pages",
        items: pages.map((p) => ({
          value: p.id,
          label: p.label,
          icon: <p.Icon />,
          badge: p.id === PAGE.agents ? count(counts.agents, counts.agents === 1 ? "agent needs you" : "agents need you") : p.id === PAGE.autopilot ? count(counts.autopilot, "to look at") : undefined,
        })),
      },
      {
        id: "workspaces",
        label: "Workspaces",
        items: [
          ...workspaces.map((w) => {
            const mark = rowMark(Object.values(sessions ?? {}).filter((s) => s.workspace_id === w.id), w.id === shown);
            return {
              value: w.id,
              label: <WorkspaceName w={w} renaming={renaming === w.id} onRename={(name) => (name && name !== w.name && void update(w.id, { name }), setRenaming(null))} />,
              icon: w.ssh ? <InternaldriveIcon /> : <FolderIcon />,
              activeIcon: w.ssh ? undefined : <FolderFillIcon />,
              badge: mark ? <AgentStatusSymbol status={mark} size="small" label={MARK_LABEL[mark]} /> : undefined,
            };
          }),
        ],
      },
    ];
    // `update` and the setters are stable enough: rows are rebuilt when their data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, workspaces, sessions, shown, counts.agents, counts.autopilot, renaming]);

  // fluid-goo gap: a NavSection takes no attributes, so the tour's target is set on the section's element.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    root.current?.querySelectorAll(".fg-nav__group")[1]?.setAttribute("data-tour", "workspaces");
  });

  const shownRemoving = removing ?? lastRemoving.current;
  return (
    <div ref={root} className="na-side__nav" data-tour="sidebar" onContextMenu={onContextMenu} onKeyDown={onKeyDown}>
      <NavList aria-label="Main" sections={sections} value={value} onValueChange={onChange} />
      {/* Not a row of the list: it is an action, and the selection must not travel to it. */}
      {onAdd && (
        <Button variant="ghost" size="sm" className="na-side__add" leadingIcon={<FolderBadgePlusIcon />} onClick={onAdd}>
          Add workspace
        </Button>
      )}
      {menu.menu}
      <Dialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        size="sm"
        icon={<TrashIcon />}
        tint="var(--fg-system-red)"
        title={`Remove ${shownRemoving?.name ?? "workspace"}?`}
        description="It leaves NeuralAgent and its agents stop. The folder and its files stay on the computer."
        actions={[
          {
            label: "Remove",
            variant: "destructive",
            onClick: () => (removing ? client.req({ m: "workspace_remove", p: { id: removing.id } }).catch((e) => void toast.danger((e as Error).message)) : undefined),
          },
          { label: "Cancel" },
        ]}
      />
    </div>
  );
}

/** "Add workspace": this computer (system dialog) or another one over SSH; resolves with the new id. */
export function useAddWorkspace(): () => Promise<string | null> {
  const client = useClient();
  const platform = usePlatform();
  return async () => (await addWorkspaceFlow(client, platform))?.id ?? null;
}

export function SidebarFoot({ settingsOpen, onSettings }: { settingsOpen: boolean; onSettings: () => void }) {
  return (
    <div className="na-side__foot" data-tour="phone">
      <AccountRow active={settingsOpen} onSettings={onSettings} />
      <UpdateBadge />
    </div>
  );
}
