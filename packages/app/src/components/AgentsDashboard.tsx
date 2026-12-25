// Desktop: the Agents page, the app's start page. It answers one question: who wants me, what are
// they all doing, and it lets me answer without leaving. One reading column: "Needs you" first, with
// the question and Allow / Deny in place; "Working" with what each does now; "Finished" (done, not
// looked at yet); then the quiet rest, folded when long; then a one-tap start. The same rows as the
// phone (agents/AgentList.tsx). A row opens the agent in its workspace. With agents in many projects
// a filter in the toolbar narrows the lists; it never hides who needs you (agents/board.ts).
import { Page } from "@neuralagent/ui";
import {
  Button,
  CheckmarkIcon,
  DownloadIcon,
  EmptyState,
  FolderBadgePlusIcon,
  FolderIcon,
  Menu,
  PlusIcon,
  SquareStackIcon,
  ToolbarButton,
  toast,
  type MenuEntry,
} from "fluid-goo";
import { useMemo, useState } from "react";
import { builderAgents } from "../lib/profiles";
import { buildInbox } from "../lib/inbox";
import { openAgentOnDesktop } from "../lib/openAgent";
import { useCatalogSheet, useClient, useDaemon, useUi } from "../lib/store";
import { AgentList } from "./agents/AgentList";
import { boardOf, fold, projectsOf, shownProject } from "./agents/board";
import { StartRows } from "./agents/StartRows";
import { sortWorkspaces } from "./desktop/attention";
import { useAddWorkspace } from "./desktop/Sidebar";
import { useOffline } from "./phone/ConnectionBanner";

export function AgentsDashboard() {
  const client = useClient();
  const sessions = useDaemon((c) => c.state?.sessions);
  const profiles = useDaemon((c) => c.state?.profiles);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const setWorkspace = useUi((u) => u.setWorkspace);
  const addWorkspace = useAddWorkspace();
  const openCatalog = useCatalogSheet((c) => c.setOpen);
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

  const toolbar = (
    <>
      {projects.length > 1 && <ProjectFilter projects={projects} value={project} onChange={(id) => (setFilter(id), setRestOpen(false))} />}
      {/* With no agents the empty state carries it. */}
      {inbox.counts.all > 0 && !offline && <NewAgent />}
    </>
  );

  return (
    <Page title="Agents" actions={toolbar} wide>
      {inbox.counts.all === 0 ? (
        <div className="na-board__empty">
          <EmptyState
            illustration="agents"
            title="No agents yet"
            description={
              offline
                ? "You can start one once your computer answers again."
                : workspaces?.length
                  ? "Start one in a workspace. It works on its own and shows up here when it needs you."
                  : "Add a project folder as a workspace, then start an agent in it."
            }
            actions={
              // One next step. With a workspace, "Install agents…" is in New agent's menu.
              !offline &&
              (workspaces?.length ? (
                <NewAgent prominent />
              ) : (
                <>
                  <Button variant="primary" leadingIcon={<FolderBadgePlusIcon />} onClick={() => void addWorkspace().then((id) => id && setWorkspace(id))}>
                    Add workspace
                  </Button>
                  <Button variant="plain" leadingIcon={<DownloadIcon />} onClick={() => openCatalog(true)}>
                    Install agents
                  </Button>
                </>
              ))
            }
          />
        </div>
      ) : (
        <div className="na-board">
          <AgentList
            label="Agents"
            // A project's name on its rows, unless the list is that project's (an agent that
            // needs you from another project keeps it).
            showProject={(s) => !project || s.workspace_id !== project}
            onOpen={open}
            note={board.needs.length === 0 && <p className="na-board__calm">Nothing needs you right now</p>}
            sections={[
              { id: "needs", label: "Needs you", items: board.needs },
              { id: "working", label: "Working", items: board.working },
              { id: "finished", label: "Finished", items: board.finished },
              {
                id: "others",
                label: "Other agents",
                items: rest.shown,
                footer:
                  rest.more > 0 || restOpen ? (
                    <Button size="sm" variant="plain" className="na-board__more" onClick={() => setRestOpen((o) => !o)}>
                      {restOpen ? "Show fewer" : `Show ${rest.more} more`}
                    </Button>
                  ) : undefined,
              },
            ]}
          />
          {!offline && <StartRows workspaceId={project} onStarted={(s) => setWorkspace(s.workspace_id)} />}
        </div>
      )}
    </Page>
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
 * it in a pane of that workspace, which then opens. "Install agents…" is at the end, as in a
 * workspace's own New agent menu.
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
  const items: MenuEntry[] = [
    ...(agent
      ? [{ heading: `Start ${agent.name} in` }, ...sortWorkspaces(workspaces).map((w) => ({ label: w.name, icon: <FolderIcon />, onSelect: () => void start(w.id, !!w.git) })), { separator: true as const }]
      : []),
    { label: "Install agents…", icon: <DownloadIcon />, onSelect: () => openCatalog(true) },
  ];
  return (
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
  );
}
