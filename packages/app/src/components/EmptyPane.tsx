// An empty pane is a launcher: the installed agents as one list (workspace/AgentRows.tsx), and a tap
// starts one here at once; its own composer or terminal takes the first message (D99). The one
// started last has the keyboard, so Enter is enough; 1 to 9 start the others. Or the pane becomes
// the project's files or a preview. It fits a tile of a 16-pane wall: there the words step back and
// the rows stay (workspace.css).
import type { Profile } from "@neuralagent/protocol";
import { Button, DownloadIcon, FolderIcon, GlobeIcon } from "fluid-goo";
import { useMemo, useState } from "react";
import { launchable } from "../lib/profiles";
import { useCatalogSheet, useDaemon } from "../lib/store";
import { useFilesSupported } from "./files/support";
import { AgentRows, numberOf } from "./workspace/AgentRows";
import { dedupeAgents, lastUsedProfile, orderAgents } from "./workspace/agents";
import type { PaneActions } from "./workspace/useWorkspace";

/** The agents to start, each way of running listed once, always in the same order (their numbers stay). */
export function useAgentChoices(): Profile[] {
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  return useMemo(() => orderAgents(dedupeAgents(launchable(profiles, catalog))), [profiles, catalog]);
}

/** The agent started last in this workspace (else anywhere), else the default agent (Settings → Agents): the obvious choice. */
export const useLastAgent = (workspaceId: string) => useDaemon((c) => lastUsedProfile(c.state?.sessions, workspaceId) ?? c.state?.settings.default_profile ?? undefined);

export function EmptyPane({ workspaceId, paneId, focused, actions }: { workspaceId: string; paneId: string; focused: boolean; actions: PaneActions }) {
  const agents = useAgentChoices();
  const last = useLastAgent(workspaceId);
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const filesOk = useFilesSupported();
  const workspace = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId));
  // A dev server one of this workspace's agents started, else the usual default.
  const previewUrl = useDaemon((c) => Object.values(c.state?.sessions ?? {}).find((s) => s?.workspace_id === workspaceId && s.alive && s.preview_url)?.preview_url);
  const [busy, setBusy] = useState<string | null>(null);

  const start = async (p: Profile) => {
    if (busy) return;
    setBusy(p.id);
    await actions.start(p);
    setBusy(null);
  };

  if (!agents.length) {
    return (
      <div className="na-launch">
        <div className="na-launch__inner">
          <p className="na-launch__title">No agent is installed yet</p>
          <Button variant="primary" size="sm" leadingIcon={<DownloadIcon />} onClick={() => openCatalog(true)}>
            Install agents…
          </Button>
        </div>
      </div>
    );
  }

  const title = `na-launch-${paneId}`;
  return (
    <div
      className="na-launch"
      onKeyDown={(e) => {
        const p = numberOf(e, agents);
        if (!p) return;
        e.preventDefault();
        void start(p);
      }}
    >
      <div className="na-launch__inner">
        <p className="na-launch__title" id={title}>
          Start an agent in {workspace?.name ?? "this project"}
        </p>
        <AgentRows agents={agents} last={last} active={focused} busy={busy} onStart={(p) => void start(p)} aria-labelledby={title} />
        <div className="na-launch__extras">
          {filesOk && workspace && (
            <Button variant="plain" size="sm" leadingIcon={<FolderIcon />} onClick={() => actions.setContent({ kind: "files", path: workspace.path })}>
              Files
            </Button>
          )}
          <Button variant="plain" size="sm" leadingIcon={<GlobeIcon />} onClick={() => actions.setContent({ kind: "browser", url: previewUrl ?? "http://localhost:3000/" })}>
            Preview
          </Button>
          <Button variant="plain" size="sm" leadingIcon={<DownloadIcon />} onClick={() => openCatalog(true)}>
            Install agents…
          </Button>
        </div>
      </div>
    </div>
  );
}
