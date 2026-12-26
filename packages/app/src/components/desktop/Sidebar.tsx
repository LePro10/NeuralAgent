// The desktop sidebar (D96), three parts for Fluid Goo's `AppShell`:
//   SidebarHead  the search field that opens the palette (pinned above the rows), under the row with
//                the window's buttons and the sidebar's own toggle. No brand: you know where you are
//   SidebarNav   the pages, then the workspaces (Fluid Goo's `NavList`: one selection drop)
//   SidebarFoot  the account (opens Settings), and Update when there is one (pinned below the rows)
//
// The sidebar is the list of your agents: a workspace opens to its agents by name, and a click goes
// to that agent's pane. The one selection drop stands on the agent that has the keyboard. The
// workspace you open unfolds and stays so (a row never leaves from under the pointer); the chevron
// folds it.
// A row says at most one thing about status: Agents carries how many agents want you, an agent
// its own mark, a folded workspace the most urgent one of its agents (attention.ts), in the
// vocabulary of `components/status/AgentStatus`.
import { inOrder, toast } from "@neuralagent/ui";
import type { Session, Workspace } from "@neuralagent/protocol";
import {
  AGENT_STATUS_LABEL,
  AgentStatusSymbol,
  ArrowClockwiseIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  Badge,
  Button,
  CopyIcon,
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
  StopFillIcon,
  TrashIcon,
  type ContextMenuEntry,
  type NavItem,
  type NavSection,
} from "fluid-goo";
import { Dialog } from "../Dialog";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type SyntheticEvent } from "react";
import { AccountRow } from "../AccountRow";
import { addWorkspaceFlow, changeFolderFlow } from "../AddWorkspace";
import { UpdateBadge } from "../UpdateBadge";
import { writeClipboard } from "../../lib/clipboard";
import { PAGE, type PageDef } from "../../lib/nav";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { aim } from "../workspace/warm";
import { AGENT_ROW, agentRows, attentionLabel, canMove, focusedAgent, moveWorkspace, rowMark, visibleSessions, type AgentRow, type RowMark } from "./attention";

const MARK_LABEL: Record<RowMark, string> = { needs: AGENT_STATUS_LABEL.needs, failed: AGENT_STATUS_LABEL.failed, working: AGENT_STATUS_LABEL.working, done: AGENT_STATUS_LABEL.done };

/** Agent rows and workspace rows share one list: an agent's value carries this prefix. */

const Mark = ({ mark }: { mark: RowMark }) => <AgentStatusSymbol status={mark} size="small" label={MARK_LABEL[mark]} />;

/** Search. `onSearch` opens the command palette (it grows out of the field). */
export function SidebarHead({ onSearch }: { onSearch: (typed: string) => void }) {
  return (
    <div className="na-side__head">
      <div className="na-side__top" data-tauri-drag-region />
      <div data-tour="search">
        <SearchField
          size="sm"
          readOnly
          placeholder="Search"
          aria-label="Search pages, workspaces and actions"
          aria-haspopup="dialog"
          trailing={<Kbd keys="mod+k" variant="plain" size="sm" />}
          className="na-side__search"
          // It is a button: a click never leaves the keyboard's ring on it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onSearch("")}
          onKeyDown={(e) => {
            // A letter typed here belongs to the palette; Return and Space open it too.
            if (e.key === "Enter" || e.key === " " || (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey)) {
              e.preventDefault();
              onSearch(e.key.length === 1 ? e.key.trim() : "");
            }
          }}
        />
      </div>
    </div>
  );
}

const stop = (e: SyntheticEvent) => e.stopPropagation();
/** Space let go in a field inside a button presses the button: the row would open in the middle of a name. */
const stopKeyUp = (e: KeyboardEvent) => (e.stopPropagation(), e.key === " " && e.preventDefault());

/** A workspace's or an agent's name in its row; while renaming, the same text edits where it stands. */
function RowName({ name, nth, hint = name, what, className, renaming, onRename }: { name: string; nth?: number; hint?: string; what: string; className: string; renaming: boolean; onRename: (name: string | null) => void }) {
  if (!renaming)
    return (
      <span className={className} title={hint}>
        <span className="na-side__words">{name}</span>
        {nth && <span className="na-side__nth"> {nth}</span>}
      </span>
    );
  return (
    // The row behind is a button: keys and clicks in the field stay in the field.
    <span className="na-side__rename" onClick={stop} onPointerDown={stop} onKeyDown={stop} onKeyUp={stopKeyUp}>
      <InlineEdit defaultValue={name} defaultEditing required maxLength={80} aria-label={what} onValueChange={(next) => onRename(next.trim() || null)} onEditingChange={(editing) => !editing && onRename(null)} />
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
  /** Who waits for you, and what failed unseen (the Agents row). */
  counts: { waiting: number; broken: number };
  onChange: (id: string) => void;
  /** An agent's row was picked: its pane comes to the front. */
  onAgent: (sid: string) => void;
  /** Missing while the computer is out of reach: adding cannot work then. */
  onAdd?: () => void;
}

export function SidebarNav({ pages, workspaces, value, shown, counts, onChange, onAgent, onAdd }: SidebarNavProps) {
  const client = useClient();
  const platform = usePlatform();
  const profiles = useDaemon((c) => c.state?.profiles);
  // What the rows show, as one string: a session that only changed its text or its clock (every
  // second while it works) does not build the list again.
  const rowsKey = useDaemon((c) => {
    const st = c.state;
    if (!st) return "{}";
    const by = new Map<string, Session[]>();
    for (const s of Object.values(st.sessions)) by.set(s.workspace_id, [...(by.get(s.workspace_id) ?? []), s]);
    return JSON.stringify(
      Object.fromEntries(
        st.workspaces.map((w) => {
          const list = by.get(w.id) ?? [];
          const seen = w.id === shown ? visibleSessions(st.layouts[w.id]) : new Set<string>();
          return [w.id, { mark: rowMark(list, w.id === shown), agents: agentRows(st.layouts[w.id], list, seen), focus: focusedAgent(st.layouts[w.id]) }];
        }),
      ),
    );
  });
  const rows = useMemo(() => JSON.parse(rowsKey) as Record<string, { mark?: RowMark; agents: AgentRow[]; focus?: string }>, [rowsKey]);
  const root = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Workspace | null>(null);
  // The dialog keeps the name while it leaves.
  const lastRemoving = useRef<Workspace | null>(null);
  if (removing) lastRemoving.current = removing;

  // The field is gone with the name it edited: the keyboard stays on the row.
  const named = (value: string) => {
    setRenaming(null);
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      root.current?.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"] .fg-nav__item`)?.focus({ preventScroll: true });
    });
  };
  const update = (id: string, p: { name?: string; pinned?: boolean; order?: number }) => client.req({ m: "workspace_update", p: { id, ...p } }).catch((e) => void toast.error((e as Error).message));
  const move = (w: Workspace, by: -1 | 1) => moveWorkspace(workspaces, w.id, by).forEach((p) => void update(p.id, { order: p.order }));

  const menuFor = (w: Workspace): ContextMenuEntry[] => [
    { label: "Rename", icon: <PencilIcon />, onSelect: () => setRenaming(w.id) },
    { label: w.pinned ? "Unpin" : "Pin to top", icon: <PinFillIcon />, onSelect: () => void update(w.id, { pinned: !w.pinned }) },
    { label: "Move up", icon: <ArrowUpIcon />, disabled: !canMove(workspaces, w.id, -1), onSelect: () => move(w, -1) },
    { label: "Move down", icon: <ArrowDownIcon />, disabled: !canMove(workspaces, w.id, 1), onSelect: () => move(w, 1) },
    { separator: true },
    { label: "Change folder…", icon: <FolderIcon />, onSelect: () => void changeFolderFlow(client, platform, w) },
    { label: "Copy folder path", icon: <CopyIcon />, onSelect: () => void writeClipboard(w.path, platform).then((ok) => (ok ? toast("Path copied") : toast.error("Could not copy the path"))) },
    { separator: true },
    { label: "Remove…", icon: <TrashIcon />, danger: true, onSelect: () => setRemoving(w) },
  ];
  const agentMenu = (id: string): ContextMenuEntry[] => {
    const alive = !!client.state?.sessions[id]?.alive;
    const send = (m: "session_restart" | "session_stop") => client.req({ m, p: { id } }).catch((e) => void toast.error((e as Error).message));
    return [
      { label: "Rename", icon: <PencilIcon />, onSelect: () => setRenaming(AGENT_ROW + id) },
      { separator: true },
      { label: "Restart", icon: <ArrowClockwiseIcon />, onSelect: () => void send("session_restart") },
      ...(alive ? [{ label: "Stop", icon: <StopFillIcon />, onSelect: () => void send("session_stop") }] : []),
    ];
  };
  // Right-click, touch and hold or Shift+F10 on a row.
  const rowMenu = (item: NavItem): ContextMenuEntry[] | undefined => {
    if (renaming === item.value) return undefined;
    if (item.value.startsWith(AGENT_ROW)) return agentMenu(item.value.slice(AGENT_ROW.length));
    const w = workspaces.find((x) => x.id === item.value);
    return w && menuFor(w);
  };

  const sections = useMemo<NavSection[]>(() => {
    // Orange: how many wait for you. With nobody waiting, red: how many failed and were not looked at.
    const { waiting, broken } = counts;
    const badge = waiting || broken ? <Badge tone={waiting ? "warning" : "danger"} size="sm" aria-label={waiting ? attentionLabel(waiting, 0) : attentionLabel(0, broken)}>{waiting || broken}</Badge> : undefined;
    return [
      {
        id: "pages",
        items: pages.map((p) => ({
          value: p.id,
          label: p.label,
          icon: <p.Icon />,
          badge: p.id === PAGE.agents ? badge : undefined,
        })),
      },
      {
        id: "workspaces",
        label: "Workspaces",
        items: [
          ...workspaces.map((w) => {
            const { mark, agents = [] } = rows[w.id] ?? {};
            return {
              value: w.id,
              label: <RowName className="na-side__ws" name={w.name} hint={w.ssh ? `${w.ssh.host}:${w.path}` : w.path} what="Workspace name" renaming={renaming === w.id} onRename={(name) => (name && name !== w.name && void update(w.id, { name }), named(w.id))} />,
              icon: w.ssh ? <InternaldriveIcon /> : <FolderIcon />,
              activeIcon: w.ssh ? undefined : <FolderFillIcon />,
              badge: mark ? <Mark mark={mark} /> : undefined,
              children: agents.length
                ? agents.map((a) => ({
                    value: AGENT_ROW + a.id,
                    label: (
                      <RowName
                        className="na-side__agent"
                        name={a.title}
                        nth={a.nth}
                        what="Agent name"
                        renaming={renaming === AGENT_ROW + a.id}
                        onRename={(name) => {
                          named(AGENT_ROW + a.id);
                          if (name && name !== a.title) client.req({ m: "session_rename", p: { id: a.id, title: name } }).catch((e) => void toast.error((e as Error).message));
                        }}
                      />
                    ),
                    icon: <AgentLogo profile={profiles?.find((p) => p.id === a.profile)} size={14} tone="mono" />,
                    badge: a.mark ? <Mark mark={a.mark} /> : undefined,
                  }))
                : undefined,
            };
          }),
        ],
      },
    ];
    // `update` and the setters are stable enough: rows are rebuilt when their data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, workspaces, rows, profiles, counts.waiting, counts.broken, renaming]);

  // fluid-goo gap: a NavSection takes no attributes, so the tour's target is set on the section's element.
  useEffect(() => {
    root.current?.querySelectorAll(".fg-nav__group")[1]?.setAttribute("data-tour", "workspaces");
    // Nor can a fold button say whose agents it shows: its own words and the row's name are put together here.
    root.current?.querySelectorAll<HTMLElement>(".fg-nav__slot--parent").forEach((slot) => {
      const [fold, words] = [slot.querySelector(".fg-nav__disclosure"), slot.querySelector(".na-side__words")];
      if (!fold || !words) return;
      fold.id = `na-fold-${slot.dataset.value}`;
      words.id = `na-name-${slot.dataset.value}`;
      fold.setAttribute("aria-labelledby", `${fold.id} ${words.id}`);
    });
  });

  // On a workspace the drop stands on the agent with the keyboard (the library unfolds the way to it).
  const focus = value && value === shown ? rows[value]?.focus : undefined;
  const selected = focus && rows[value]?.agents.some((a) => a.id === focus) ? AGENT_ROW + focus : value;
  // However it was chosen (⌘J, ⌘3, the palette), the chosen row is in sight: at once, and again when its workspace has unfolded.
  useEffect(() => {
    const nav = root.current;
    if (!nav || !selected) return;
    const show = () => nav.querySelector(`[data-value="${CSS.escape(selected)}"]`)?.scrollIntoView({ block: "nearest" });
    show();
    const unfolded = (e: TransitionEvent) => (e.target as Element).classList.contains("fg-nav__sub") && show();
    const done = () => {
      nav.removeEventListener("transitionend", unfolded);
      window.removeEventListener("wheel", done);
      clearTimeout(t);
    };
    const t = setTimeout(done, 600);
    nav.addEventListener("transitionend", unfolded);
    window.addEventListener("wheel", done, { passive: true });
    return done;
  }, [selected]);
  // The workspace the pointer rests on is made ready behind the one on screen (workspace/warm.ts).
  const aimAt = (e: PointerEvent) => {
    const row = (e.target as Element).closest<HTMLElement>(".fg-nav__slot")?.dataset.value;
    const ws = row?.startsWith(AGENT_ROW) ? client.state?.sessions[row.slice(AGENT_ROW.length)]?.workspace_id : row;
    aim(workspaces.some((w) => w.id === ws) ? ws! : null);
  };
  const pick = (id: string) => (id.startsWith(AGENT_ROW) ? onAgent(id.slice(AGENT_ROW.length)) : onChange(id));

  const shownRemoving = removing ?? lastRemoving.current;
  return (
    <div ref={root} className="na-side__nav" data-tour="sidebar" onPointerOver={aimAt} onPointerLeave={() => aim(null)}>
      <NavList aria-label="Main" sections={sections} value={selected} onValueChange={pick} itemContextMenu={rowMenu} contextMenuLabel="Row actions" expandLabel="Show its agents" collapseLabel="Hide its agents" />
      {/* Not a row of the list: it is an action, and the selection must not travel to it. */}
      {onAdd && (
        <Button variant="ghost" size="sm" className="na-side__add" leadingIcon={<FolderBadgePlusIcon />} onClick={onAdd}>
          Add workspace
        </Button>
      )}
      <Dialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        size="sm"
        title={`Remove ${shownRemoving?.name ?? "workspace"}?`}
        description="It leaves NeuralAgent and its agents stop. The folder and its files stay on the computer."
        actions={inOrder(
          {
            label: "Remove",
            variant: "destructive",
            onClick: () => (removing ? client.req({ m: "workspace_remove", p: { id: removing.id } }).catch((e) => void toast.error((e as Error).message)) : undefined),
          },
          { label: "Cancel" },
        )}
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
