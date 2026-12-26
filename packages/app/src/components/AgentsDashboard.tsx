// Desktop: the Agents page, the app's start page. It answers one question: who wants me, what are
// they all doing, and it lets me answer without leaving. One reading column: "Needs you" first, with
// the question and Allow / Deny in place; then "Failed"; "Working" with what each does now; "Finished" (done, not
// looked at yet); then the quiet rest, folded when long; then a one-tap start. The same rows as the
// phone (agents/AgentList.tsx). A row opens the agent in its workspace. With agents in many projects
// a filter in the toolbar narrows the lists; it never hides who needs you (agents/board.ts).
import type { Profile } from "@neuralagent/protocol";
import { Page, toast } from "@neuralagent/ui";
import {
  Button,
  CheckmarkIcon,
  DownloadIcon,
  EmptyState,
  FolderIcon,
  Menu,
  PlusIcon,
  SquareStackIcon,
  type MenuEntry,
} from "fluid-goo";
import { useMemo } from "react";
import { builderAgents } from "../lib/profiles";
import { buildInbox } from "../lib/inbox";
import { openAgentOnDesktop } from "../lib/openAgent";
import { useRemembered } from "../lib/remember";
import { useCatalogSheet, useClient, useDaemon, useUi } from "../lib/store";
import { AgentList } from "./agents/AgentList";
import { AgentLogo } from "./AgentLogo";
import { boardOf, projectsOf, shownProject } from "./agents/board";
import { StartRows } from "./agents/StartRows";
import { sortWorkspaces } from "./desktop/attention";
import { Welcome } from "./desktop/Welcome";
import { useAgentChoices, useNoAgent } from "./EmptyPane";
import { useOffline } from "./phone/ConnectionBanner";
import { choiceDetails } from "./workspace/agents";

export function AgentsDashboard() {
  const client = useClient();
  const sessions = useDaemon((c) => c.state?.sessions);
  const profiles = useDaemon((c) => c.state?.profiles);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const setWorkspace = useUi((u) => u.setWorkspace);
  const { none } = useNoAgent();
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  // Out of reach, nothing that needs the computer is offered (the window's banner says why).
  const offline = useOffline();

  const inbox = useMemo(() => buildInbox(sessions, profiles), [sessions, profiles]);
  const projects = useMemo(() => projectsOf(inbox, workspaces), [inbox, workspaces]);
  const [filter, setFilter] = useRemembered<string | undefined>("agents.project", undefined);
  const project = shownProject(filter, projects);
  const board = useMemo(() => boardOf(inbox, project), [inbox, project]);
  const open = (sid: string) => openAgentOnDesktop(client, setWorkspace, sid);

  const toolbar = (
    <>
      {projects.length > 1 && <ProjectFilter projects={projects} value={project} onChange={setFilter} />}
      {/* With no agents the empty state carries it. */}
      {inbox.counts.all > 0 && !offline && <NewAgent />}
    </>
  );

  return (
    // Coming back it stands where it was left; when somebody else asks by then, at the top, where they are.
    <Page title="Agents" actions={toolbar} wide calls={board.needs.map((i) => `${i.id} ${i.s.status_since}`)}>
      {inbox.counts.all === 0 ? (
        !workspaces?.length ? (
          <Welcome offline={offline} />
        ) : (
          <div className="na-board__empty">
            <EmptyState
              illustration="agents"
              title={none ? "No coding agent yet" : "No agents yet"}
              description={
                offline
                  ? "You can start one once your computer answers again."
                  : none
                    ? "NeuralAgent runs agents like Claude Code, and this computer has none. Install one, here or yourself: it shows up by itself."
                    : "Start one in a workspace. It works on its own and shows up here when it needs you."
              }
              actions={
                // One next step. ("Install agents…" is in New agent's menu too.)
                !offline &&
                (none ? (
                  <Button variant="primary" leadingIcon={<DownloadIcon />} onClick={() => openCatalog(true)}>
                    Install agents…
                  </Button>
                ) : (
                  <NewAgent prominent />
                ))
              }
            />
          </div>
        )
      ) : (
        <div className="na-board">
          <AgentList
            label="Agents"
            // A project's name on its rows, unless the list is that project's (an agent that
            // needs you from another project keeps it).
            showProject={(s) => !project || s.workspace_id !== project}
            onOpen={open}
            note={<p className="na-board__calm">Nothing needs you right now</p>}
            sections={[
              { id: "needs", label: "Needs you", items: board.needs },
              { id: "failed", label: "Failed", items: board.failed },
              { id: "working", label: "Working", items: board.working },
              { id: "finished", label: "Finished", items: board.finished },
              { id: "others", label: "Other agents", items: board.others, folds: true },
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
        <Button variant="ghost" size="sm" leadingIcon={<FolderIcon />} aria-label={name ? `Project: ${name}` : "All projects"} title="Show the agents of one project">
          <span className="na-board__filter">{name ?? "All projects"}</span>
        </Button>
      }
    />
  );
}

/**
 * "New agent": the default agent (Settings → Agents) in a workspace of your choice. The daemon puts
 * it in a pane of that workspace, which then opens. "Another agent" has the others, each with the same
 * workspaces; "Install agents…" is at the end, as in a workspace's own New agent menu.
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
  const start = async (p: Profile, wid: string, git: boolean) => {
    try {
      await client.req({ m: "session_start", p: { workspace_id: wid, profile_id: p.id, ...(git && worktrees && p.engine !== "shell" ? { worktree: true } : {}) } });
      setWorkspace(wid);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const where = (p: Profile): MenuEntry[] => sortWorkspaces(workspaces).map((w) => ({ label: w.name, icon: <FolderIcon />, onSelect: () => void start(p, w.id, !!w.git) }));
  const others = useAgentChoices().filter((p) => p.id !== agent?.id);
  const details = choiceDetails(others);
  const items: MenuEntry[] = [
    ...(agent && workspaces?.length ? [{ heading: `Start ${agent.name} in` }, ...where(agent), { separator: true as const }] : []),
    ...(others.length && workspaces?.length
      ? [{ label: "Another agent", icon: <PlusIcon />, children: others.map((p) => ({ label: details[p.id] ? `${p.name} (${details[p.id]})` : p.name, icon: <AgentLogo profile={p} size={18} />, children: where(p) })) }]
      : []),
    { label: "Install agents…", icon: <DownloadIcon />, onSelect: () => openCatalog(true) },
  ];
  return (
    <Menu
      aria-label="New agent"
      placement={prominent ? "bottom-start" : "bottom-end"}
      items={items}
      // A word in the toolbar, as in a workspace; blue only where it is all there is to do.
      trigger={
        <Button variant={prominent ? "primary" : "ghost"} size={prominent ? "md" : "sm"} leadingIcon={<PlusIcon />}>
          New agent
        </Button>
      }
    />
  );
}
