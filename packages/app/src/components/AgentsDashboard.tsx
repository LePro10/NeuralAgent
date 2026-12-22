// Desktop: the Agents page, the app's start page. It answers one question at a glance: who needs
// me, who works, what finished. The phone's inbox on a big screen: the same sections, words and
// rows (agents/rows.tsx). "Needs you" first, with the agent's question and Allow / Deny in place
// for a yes/no permission; "Working" with its live line; "Finished" (done, not looked at yet);
// then the quiet rest, folded when long. What goes on now and what is over are two lists, side by
// side on a wide window and one under the other on a narrow one, read in the same order. A row
// opens the agent in its workspace. With agents in many projects a filter in the toolbar narrows
// the lists; it never hides who needs you (agents/board.ts).
import type { Session } from "@neuralagent/protocol";
import { Page } from "@neuralagent/ui";
import {
  ArrowClockwiseIcon,
  ArrowUpForwardSquareIcon,
  Button,
  Card,
  CheckmarkIcon,
  Dialog,
  DownloadIcon,
  EllipsisCircleIcon,
  EmptyState,
  FolderBadgePlusIcon,
  FolderIcon,
  GlassScope,
  Menu,
  PencilIcon,
  PlusIcon,
  PromptDialog,
  SessionList,
  SquareStackIcon,
  StopFillIcon,
  ToolbarButton,
  TrashIcon,
  toast,
  type MenuEntry,
  type SessionListItem,
  type SessionListSection,
} from "fluid-goo";
import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { builderAgents } from "../lib/profiles";
import { shortAgo, useNow } from "../lib/agentui";
import { buildInbox } from "../lib/inbox";
import { openAgentOnDesktop } from "../lib/openAgent";
import { useCatalogSheet, useClient, useDaemon, useUi } from "../lib/store";
import { boardOf, fold, projectsOf, shownProject } from "./agents/board";
import { useAgentRows, useSwipeTap } from "./agents/rows";
import { sortWorkspaces } from "./desktop/attention";
import { useAddWorkspace } from "./desktop/Sidebar";
import { inboxLine } from "./phone/AgentsInbox";
import { useOffline } from "./phone/ConnectionBanner";
import { NewSheet } from "./phone/NewSheet";

export function AgentsDashboard() {
  const client = useClient();
  const sessions = useDaemon((c) => c.state?.sessions);
  const profiles = useDaemon((c) => c.state?.profiles);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const setWorkspace = useUi((u) => u.setWorkspace);
  const addWorkspace = useAddWorkspace();
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const now = useNow(15000);
  // Out of reach, nothing that needs the computer is offered (the window's banner says why).
  const offline = useOffline();

  const inbox = useMemo(() => buildInbox(sessions, profiles), [sessions, profiles]);
  const projects = useMemo(() => projectsOf(inbox, workspaces), [inbox, workspaces]);
  const [filter, setFilter] = useState<string>();
  const project = shownProject(filter, projects);
  const board = useMemo(() => boardOf(inbox, project), [inbox, project]);
  const [restOpen, setRestOpen] = useState(false);
  const rest = fold(board.others, restOpen);

  const open = (sid: string) => openAgentOnDesktop(client, setWorkspace, sid);
  const fail = (e: unknown) => void toast.danger((e as Error).message);
  const [closing, setClosing] = useState<Session | null>(null);
  const [renaming, setRenaming] = useState<Session | null>(null);

  // A project's name under the title, unless the list is that project's (an agent that needs
  // you from another project keeps it).
  const rows = useAgentRows((s) => !project || s.workspace_id !== project);
  const active = rows([...board.needs, ...board.working]);
  // The quiet rest says no more than its title, project and status.
  const after = [...rows(board.finished), ...rows(rest.shown).map((r) => ({ ...r, preview: undefined }))];
  const byId = useMemo(() => new Map(Object.values(sessions ?? {}).map((s) => [s.id, s])), [sessions]);
  const section = (label: string, items: { id: string }[]): SessionListSection => ({ label, ids: items.map((i) => i.id) });

  const actions = (item: SessionListItem): MenuEntry[] => {
    const s = byId.get(item.id);
    if (!s) return [];
    const req = (m: "session_stop" | "session_restart") => void client.req({ m, p: { id: s.id } }).catch(fail);
    return [
      { label: "Open", icon: <ArrowUpForwardSquareIcon />, onSelect: () => open(s.id) },
      { label: "Rename…", icon: <PencilIcon />, onSelect: () => setRenaming(s) },
      { separator: true },
      ...(s.alive ? [{ label: "Stop", icon: <StopFillIcon />, onSelect: () => req("session_stop") }] : []),
      { label: "Restart", icon: <ArrowClockwiseIcon />, onSelect: () => req("session_restart") },
      { label: "Close…", icon: <TrashIcon />, danger: true, onSelect: () => setClosing(s) },
    ];
  };
  const list = { actions, open, now };
  // Where "Needs you" would be: said once, quietly.
  const calm = board.needs.length === 0 && <p className="na-board__calm">Nothing needs you right now</p>;

  const toolbar = (
    <>
      {projects.length > 1 && <ProjectFilter projects={projects} value={project} onChange={(id) => (setFilter(id), setRestOpen(false))} />}
      {/* With no agents the empty state carries it. */}
      {inbox.counts.all > 0 && !offline && <NewAgent />}
    </>
  );

  return (
    <Page title="Agents" eyebrow={inboxLine(inbox)} actions={toolbar} wide>
      {inbox.counts.all === 0 ? (
        <div className="na-board__empty">
          <EmptyState
            illustration="agents"
            title="No agents yet"
            description={
              offline
                ? "You can start one once your computer answers again."
                : workspaces?.length
                  ? "Start one in a project. It works on its own and shows up here when it needs you."
                  : "Add a project (a folder on your computer), then start an agent in it."
            }
            actions={
              !offline && (
                <>
                  {!!workspaces?.length && <NewAgent prominent />}
                  <Button variant={workspaces?.length ? "plain" : "primary"} leadingIcon={<FolderBadgePlusIcon />} onClick={() => void addWorkspace().then((id) => id && setWorkspace(id))}>
                    Add project
                  </Button>
                  {/* With workspaces, "Install agents…" is in New agent's menu. */}
                  {!workspaces?.length && (
                    <Button variant="plain" leadingIcon={<DownloadIcon />} onClick={() => openCatalog(true)}>
                      Install agents
                    </Button>
                  )}
                </>
              )
            }
          />
        </div>
      ) : (
        // Opaque cards (the surface, like a pane tile): sixty rows carry no backdrop filter. The
        // section titles scroll with their rows (desktop.css).
        // What goes on now (needs you, working) and what is over (finished, the others): one column,
        // or side by side on a wide window when both have rows, read in the same order.
        <GlassScope glass={false}>
          <div className={"na-board" + (active.length && after.length ? " na-board--two" : "")}>
            {active.length > 0 && (
              <Card variant="solid" radius="lg" padding={1} className="na-board__card">
                {calm}
                <BoardList {...list} label="Needs you and working" sessions={active} sections={[section("Needs you", board.needs), section("Working", board.working)]} />
              </Card>
            )}
            {after.length > 0 && (
              <Card variant="solid" radius="lg" padding={1} className="na-board__card" footer={rest.more > 0 || restOpen ? <More more={rest.more} open={restOpen} onToggle={() => setRestOpen((o) => !o)} /> : undefined}>
                {!active.length && calm}
                <BoardList {...list} label="Finished and other agents" sessions={after} sections={[section("Finished", board.finished), section("Other agents", rest.shown)]} />
              </Card>
            )}
          </div>
        </GlassScope>
      )}
      <Dialog
        open={closing !== null}
        onOpenChange={(o) => !o && setClosing(null)}
        size="sm"
        title={`Close “${closing?.title ?? ""}”?`}
        description={closing?.alive ? "The agent stops and its pane closes." : "Its pane closes and it leaves the list."}
        actions={[
          { label: "Cancel" },
          { label: "Close agent", variant: "destructive", onClick: () => (closing ? client.req({ m: "session_close", p: { id: closing.id } }).catch(fail) : undefined) },
        ]}
      />
      <PromptDialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
        title="Rename agent"
        label="Name"
        defaultValue={renaming?.title ?? ""}
        confirmLabel="Rename"
        onSubmit={(title) => (renaming && title !== renaming.title ? client.req({ m: "session_rename", p: { id: renaming.id, title } }) : undefined)}
      />
    </Page>
  );
}

/** "Show 23 more" under the folded rest, and back. */
function More({ more, open, onToggle }: { more: number; open: boolean; onToggle: () => void }) {
  return (
    <Button size="sm" variant="plain" onClick={onToggle} className="na-board__more">
      {open ? "Show fewer" : `Show ${more} more`}
    </Button>
  );
}

/**
 * One of the page's lists. Selection follows the keys (arrows; Return opens); a click opens the
 * agent at once. The row's menu button and the answer buttons keep their clicks to themselves
 * (SessionList, rows.tsx).
 */
function BoardList({ label, sessions, sections, actions, open, now }: { label: string; sessions: SessionListItem[]; sections: SessionListSection[]; actions: (s: SessionListItem) => MenuEntry[]; open: (sid: string) => void; now: number }) {
  const { list, quiet } = useSwipeTap();
  const [selected, setSelected] = useState<string | null>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: PointerEvent) => void (down.current = { x: e.clientX, y: e.clientY });
  const onClick = (e: MouseEvent) => {
    const row = (e.target as Element).closest<HTMLElement>(".fg-session-list__row");
    const from = down.current;
    if (!row || quiet.current || row.classList.contains("is-swiped")) return;
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 8) return;
    const id = sessions.find((it) => row.id.endsWith(`-${it.id}`))?.id;
    if (id) open(id);
  };
  // fluid-goo gap: SessionList wraps a row's menu in an element that stops every key there, so the
  // menu's own Escape listener (on the document) never hears it and the menu stays open. Escape
  // pressed inside that menu is passed on to the document once.
  const onKeyDownCapture = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !(e.target instanceof Element) || !e.target.closest("[role=menu]")) return;
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
  };
  return (
    <div onPointerDownCapture={onPointerDown} onClick={onClick} onKeyDownCapture={onKeyDownCapture}>
      <SessionList
        ref={list}
        aria-label={label}
        sessions={sessions}
        sections={sections.filter((s) => s.ids.length)}
        value={selected}
        onValueChange={setSelected}
        onOpen={(it) => open(it.id)}
        actions={actions}
        relativeTime={(d) => shortAgo(+d, now)}
      />
    </div>
  );
}

/** Toolbar: which project's agents (all by default). The shown one wears a checkmark for its symbol. */
function ProjectFilter({ projects, value, onChange }: { projects: { id: string; name: string; agents: number }[]; value?: string; onChange: (id?: string) => void }) {
  const items: MenuEntry[] = [
    { label: "All projects", icon: value ? <SquareStackIcon /> : <CheckmarkIcon />, onSelect: () => onChange(undefined) },
    { separator: true },
    ...projects.map((p) => ({ label: `${p.name} (${p.agents})`, icon: p.id === value ? <CheckmarkIcon /> : <FolderIcon />, onSelect: () => onChange(p.id) })),
  ];
  const name = projects.find((p) => p.id === value)?.name;
  return (
    <Menu
      aria-label="Show agents of"
      placement="bottom-end"
      items={items}
      trigger={
        <ToolbarButton icon={<FolderIcon />} active={!!name} aria-label={name ? `Project: ${name}` : "All projects"} title="Show the agents of one project">
          <span className="na-board__filter">{name ?? "All projects"}</span>
        </ToolbarButton>
      }
    />
  );
}

/**
 * "New agent": the default agent (Settings → Agents) in a workspace of your choice. The daemon puts
 * it in a pane of that workspace, which then opens. "Another agent…" asks which one (the same dialog
 * as on phones); "Install agents…" is at the end, as in a workspace's own New agent menu.
 */
function NewAgent({ prominent }: { prominent?: boolean }) {
  const client = useClient();
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  const def = useDaemon((c) => c.state?.settings.default_profile);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const worktrees = useUi((u) => u.worktrees);
  const setWorkspace = useUi((u) => u.setWorkspace);
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const agent = builderAgents(profiles, catalog, def)[0];
  const start = async (wid: string, git: boolean) => {
    if (!agent) return;
    try {
      await client.req({ m: "session_start", p: { workspace_id: wid, profile_id: agent.id, ...(git && worktrees ? { worktree: true } : {}) } });
      setWorkspace(wid);
    } catch (e) {
      toast.danger((e as Error).message);
    }
  };
  const [picking, setPicking] = useState(false);
  const items: MenuEntry[] = [
    ...(agent && workspaces?.length
      ? [{ heading: `Start ${agent.name} in` }, ...sortWorkspaces(workspaces).map((w) => ({ label: w.name, icon: <FolderIcon />, onSelect: () => void start(w.id, !!w.git) })), { separator: true as const }]
      : []),
    ...(agent && workspaces?.length ? [{ label: "Another agent…", icon: <EllipsisCircleIcon />, onSelect: () => setPicking(true) }] : []),
    { label: "Install agents…", icon: <DownloadIcon />, onSelect: () => openCatalog(true) },
  ];
  return (
    <>
    <NewSheet open={picking} onClose={() => setPicking(false)} />
    <Menu
      aria-label="New agent"
      placement={prominent ? "bottom-start" : "bottom-end"}
      items={items}
      trigger={
        <Button variant="primary" size={prominent ? "md" : "sm"} leadingIcon={<PlusIcon />}>
          New agent
        </Button>
      }
    />
    </>
  );
}
