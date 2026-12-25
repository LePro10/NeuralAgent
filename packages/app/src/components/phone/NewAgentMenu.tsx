// Phones: "+" on Agents and on a project's page. A menu that pours out of the "+" (Fluid Goo's
// Menu): the installed agents, one tap starts one and opens its screen. It starts in the project of
// the page, else in the one used last (the first row changes that without leaving the menu). No prompt
// field: the agent's own composer takes the first message, as with the desktop's launcher.
import type { Session } from "@neuralagent/protocol";
import { DownloadIcon, FolderBadgePlusIcon, FolderIcon, Menu, type MenuEntry } from "fluid-goo";
import { useMemo, useState, type ReactNode } from "react";
import { useOpenAgent } from "../../lib/openAgent";
import { launchable } from "../../lib/profiles";
import { useCatalogSheet, useClient, useDaemon, usePlatform, useUi } from "../../lib/store";
import { addWorkspaceFlow } from "../AddWorkspace";
import { AgentLogo } from "../AgentLogo";
import { sortWorkspaces } from "../desktop/attention";
import { readLast } from "../agents/start";
import { choiceDetails, dedupeAgents, orderAgents } from "../workspace/agents";
import { useStartAgent } from "../agents/useStartAgent";
import { useBackCloses } from "./overlay";

export function NewAgentMenu({ trigger, workspaceId }: { trigger: ReactNode; workspaceId?: string }) {
  const client = useClient();
  const platform = usePlatform();
  const openAgent = useOpenAgent();
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const all = useDaemon((c) => c.state?.workspaces);
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  const { worktrees, setWorktrees } = useUi();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string>();
  // The project list takes the menu's place (one glass, never a second menu over the first).
  const [choosing, setChoosing] = useState(false);
  const show = (on: boolean) => {
    setOpen(on);
    // A fresh choice each time: the agents, in the project used last.
    if (on) {
      setChoosing(false);
      setPicked(undefined);
    }
  };
  useBackCloses(open, () => show(false));
  const { start } = useStartAgent((s: Session) => openAgent(s.id));

  const workspaces = useMemo(() => sortWorkspaces(all), [all]);
  const last = readLast();
  const has = (id?: string) => (id && workspaces.some((w) => w.id === id) ? id : undefined);
  const project = workspaces.find((w) => w.id === (has(workspaceId) ?? has(picked) ?? has(last.project) ?? workspaces[0]?.id));
  // The one fixed order of every launcher: an agent keeps its place.
  const agents = orderAgents(dedupeAgents(launchable(profiles, catalog)));
  const details = choiceDetails(agents);

  const addFolder = () =>
    void addWorkspaceFlow(client, platform).then((w) => {
      if (!w) return;
      // Back in the menu, in the new project: one tap starts there.
      setPicked(w.id);
      setChoosing(false);
      setOpen(true);
    });
  const folder: MenuEntry = { label: "Add a project folder", icon: <FolderBadgePlusIcon />, onSelect: addFolder };

  // An (empty) block of our own makes the panel grow and shrink with what it holds.
  const reshape: MenuEntry = { content: null };
  const install: MenuEntry = { label: "Install agents…", icon: <DownloadIcon />, onSelect: () => openCatalog(true) };
  const items: MenuEntry[] = !project
    ? [folder, install]
    : choosing
      ? [
          reshape,
          { heading: "Start in" },
          ...workspaces.map((w) => ({
            label: w.name,
            checked: w.id === project.id,
            radio: true,
            keepOpen: true,
            onSelect: () => {
              setPicked(w.id);
              setChoosing(false);
            },
          })),
          { separator: true },
          folder,
        ]
      : [
        reshape,
        // Where it starts stands first: the one thing to check before the tap.
        ...(workspaceId
          ? [{ heading: `Start in ${project.name}` }]
          : [{ label: <span className="na-menu__change">In {project.name}<small>Change</small></span>, icon: <FolderIcon />, keepOpen: true, onSelect: () => setChoosing(true) }, { separator: true as const }]),
        ...agents.map((p) => ({
          label:
            details[p.id] ? (
              <span className="na-menu__two">
                {p.name}
                <small>{details[p.id]}</small>
              </span>
            ) : (
              p.name
            ),
          icon: <AgentLogo profile={p} size={18} />,
          onSelect: () => void start(project.id, p),
        })),
        { separator: true },
        ...(project.git ? [{ label: "Own worktree", checked: worktrees, keepOpen: true, onSelect: () => setWorktrees(!worktrees) }] : []),
        install,
      ];

  return <Menu aria-label="New agent" placement="bottom-end" open={open} onOpenChange={show} items={items} trigger={trigger} />;
}
