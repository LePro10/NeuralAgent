// An empty pane is a launcher: the installed agents as tiles with their marks (the last used one
// first), and a tap starts one here at once; its own composer or terminal takes the first message.
// Agents that share a name say what differs on a second line. Or the pane becomes the project's
// files or a preview. It fits a tile of a 16-pane wall: in a small pane the tiles turn into rows and
// the extras step back (workspace.css).
import type { Profile } from "@neuralagent/protocol";
import { Button, Card, DownloadIcon, FolderIcon, GlobeIcon, Spinner } from "fluid-goo";
import { useEffect, useMemo, useRef, useState } from "react";
import { launchable } from "../lib/profiles";
import { useCatalogSheet, useDaemon } from "../lib/store";
import { AgentLogo } from "./AgentLogo";
import { useFilesSupported } from "./files/support";
import { choiceDetails, dedupeAgents, lastUsedProfile, orderAgents } from "./workspace/agents";
import type { PaneActions } from "./workspace/useWorkspace";

/** The agents a new pane offers, the last used one first (the obvious default), each way of running listed once. Shared with the toolbar's "New agent". */
export function useAgentChoices(workspaceId: string): Profile[] {
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  const last = useDaemon((c) => lastUsedProfile(c.state?.sessions, workspaceId));
  return useMemo(() => orderAgents(dedupeAgents(launchable(profiles, catalog)), last), [profiles, catalog, last]);
}

export function EmptyPane({ workspaceId, focused, actions }: { workspaceId: string; paneId: string; focused: boolean; actions: PaneActions }) {
  const agents = useAgentChoices(workspaceId);
  const details = useMemo(() => choiceDetails(agents), [agents]);
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const filesOk = useFilesSupported();
  const wsPath = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId)?.path);
  // A dev server one of this workspace's agents started, else the usual default.
  const previewUrl = useDaemon((c) => Object.values(c.state?.sessions ?? {}).find((s) => s?.workspace_id === workspaceId && s.alive && s.preview_url)?.preview_url);
  const [busy, setBusy] = useState<string | null>(null);
  const first = useRef<HTMLDivElement>(null);

  // The focused launcher has the keyboard: the obvious choice is one Enter away.
  useEffect(() => {
    if (focused) first.current?.focus({ preventScroll: true });
  }, [focused]);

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

  return (
    <div className="na-launch">
      <div className="na-launch__inner">
        <p className="na-launch__title" id={`na-launch-${workspaceId}`}>
          Start an agent
        </p>
        <div className="na-launch__grid" role="group" aria-labelledby={`na-launch-${workspaceId}`}>
          {agents.map((p, i) => {
            const detail = details[p.id];
            return (
              <Card
                key={p.id}
                ref={i === 0 ? first : undefined}
                className="na-launch__agent"
                variant="material"
                thickness="thin"
                radius="md"
                padding={3}
                pressable
                aria-label={detail ? `Start ${p.name} (${detail})` : `Start ${p.name}`}
                aria-busy={busy === p.id || undefined}
                onClick={() => void start(p)}
              >
                <span className="na-launch__mark">{busy === p.id ? <Spinner size="sm" /> : <AgentLogo profile={p} size={26} />}</span>
                <span className="na-launch__text">
                  <span className="na-launch__name">{p.name}</span>
                  {detail && <span className="na-launch__detail">{detail}</span>}
                </span>
              </Card>
            );
          })}
        </div>
        <div className="na-launch__extras">
          {filesOk && wsPath && (
            <Button variant="plain" size="sm" leadingIcon={<FolderIcon />} onClick={() => actions.setContent({ kind: "files", path: wsPath })}>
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
