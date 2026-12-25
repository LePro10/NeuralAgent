// "Start an agent", one tap, under a list of agents. In a project the rows are the installed
// agents; across projects they are the recent projects, each with the agent used there last.
import type { Profile, Session } from "@neuralagent/protocol";
import { PlusIcon, Spinner } from "fluid-goo";
import { useMemo } from "react";
import { launchable } from "../../lib/profiles";
import { useDaemon, useUi } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { sortWorkspaces } from "../desktop/attention";
import { agentFor, orderAgents, readLast, recentProjects } from "./start";
import { useStartAgent } from "./useStartAgent";

interface Row {
  key: string;
  workspace: string;
  profile: Profile;
  label: string;
  detail?: string;
}

/** What tells two agents of the same name apart: their command line ("claude --model haiku"). */
export const commandLine = (p: Profile) => [p.command.split("/").pop() ?? p.command, ...p.args].join(" ").trim();

/** Projects offered across the computer, and agents in one project ("+" has all of them). */
const PROJECTS = 3;
const AGENTS = 4;

export function StartRows({ workspaceId, onStarted }: { workspaceId?: string; onStarted: (s: Session) => void }) {
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const sessions = useDaemon((c) => c.state?.sessions);
  const worktrees = useUi((u) => u.worktrees);
  const { start, starting } = useStartAgent(onStarted);

  const rows = useMemo<Row[]>(() => {
    const agents = launchable(profiles, catalog);
    const last = readLast();
    if (workspaceId) {
      const names = new Map<string, number>();
      for (const p of agents) names.set(p.name, (names.get(p.name) ?? 0) + 1);
      return orderAgents(agents, last.by?.[workspaceId] ?? last.profile).slice(0, AGENTS).map((p) => ({
        key: p.id,
        workspace: workspaceId,
        profile: p,
        label: p.name,
        detail: (names.get(p.name) ?? 0) > 1 ? commandLine(p) : undefined,
      }));
    }
    return recentProjects(sortWorkspaces(workspaces), Object.values(sessions ?? {}), last, PROJECTS).flatMap((w) => {
      const p = agentFor(agents, w.id, last);
      return p ? [{ key: w.id, workspace: w.id, profile: p, label: w.name, detail: p.name }] : [];
    });
  }, [profiles, catalog, workspaces, sessions, workspaceId]);

  if (!rows.length) return null;
  const own = worktrees && !!workspaces?.find((w) => w.id === workspaceId)?.git;
  return (
    <section className="na-list" aria-label="Start an agent">
      <h2 className="na-list__heading">Start an agent</h2>
      <ul className="na-list__rows">
        {rows.map((r) => (
          <li key={r.key} className="na-agent-row">
            <button type="button" className="na-start" aria-label={workspaceId ? `Start ${r.label}` : `Start ${r.detail} in ${r.label}`} disabled={!!starting && starting !== r.key} onClick={() => void start(r.workspace, r.profile, r.key)}>
              <AgentLogo profile={r.profile} size={18} />
              <span className="na-start__label">{r.label}</span>
              {r.detail && <span className="na-start__detail">{r.detail}</span>}
              <span className="na-start__go" aria-hidden>
                {starting === r.key ? <Spinner size="sm" label="Starting" /> : <PlusIcon />}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {own && <p className="na-list__note">Each gets its own worktree. Change that under +.</p>}
    </section>
  );
}
