// An empty pane is a launcher: the installed agents as one list (workspace/AgentRows.tsx), and a tap
// starts one here at once; its own composer or terminal takes the first message (D99). The one
// started last has the keyboard, so Enter is enough; 1 to 9 start the others. Or the pane becomes
// the project's files or a preview. It fits a tile of a 16-pane wall: there the words step back and
// the rows stay (workspace.css).
import type { CatalogEntry, Profile } from "@neuralagent/protocol";
import { Button, DownloadIcon, FolderIcon, GlobeIcon, TerminalIcon } from "fluid-goo";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLookForAgents } from "../lib/findAgents";
import { keysTaken } from "../lib/keyboard";
import { codingAgents, installable, launchable } from "../lib/profiles";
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

/** No coding agent on this computer: what can be installed here (while it is shown, the computer looks for one again and again). */
export function useNoAgent(): { none: boolean; offer: CatalogEntry | undefined } {
  const agents = useAgentChoices();
  const catalog = useDaemon((c) => c.state?.catalog);
  const none = codingAgents(agents, catalog) === "none";
  useLookForAgents(none);
  return { none, offer: none ? installable(catalog) : undefined };
}

/** The installer as something to start: it runs where everybody can see it. */
export const installer = (a: CatalogEntry) => ({ id: `install:${a.id}`, name: `Install ${a.name}`, engine: "install" }) as Profile;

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

  const { none, offer } = useNoAgent();
  // As the first agent of the list elsewhere: Enter is enough.
  const install = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (none && focused && !keysTaken(install.current)) install.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
  }, [none, focused]);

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
        {none ? (
          <>
            <p className="na-launch__title">No coding agent yet</p>
            <p className="na-launch__text">NeuralAgent runs agents like Claude Code, and this computer has none. Install one here, or yourself: it shows up by itself.</p>
            <Button ref={install} variant="primary" loading={!!offer && busy === `install:${offer.id}`} leadingIcon={<DownloadIcon />} onClick={() => (offer ? void start(installer(offer)) : openCatalog(true))}>
              {offer ? `Install ${offer.name}` : "Install agents…"}
            </Button>
          </>
        ) : (
          <>
            <p className="na-launch__title" id={title}>
              Start an agent in {workspace?.name ?? "this project"}
            </p>
            <AgentRows agents={agents} last={last} active={focused} busy={busy} onStart={(p) => void start(p)} aria-labelledby={title} />
          </>
        )}
        <div className="na-launch__extras">
          {none &&
            agents.map((p) => (
              <Button key={p.id} variant="plain" size="sm" leadingIcon={<TerminalIcon />} onClick={() => void start(p)}>
                {p.name}
              </Button>
            ))}
          {filesOk && workspace && (
            <Button variant="plain" size="sm" leadingIcon={<FolderIcon />} onClick={() => actions.setContent({ kind: "files", path: workspace.path })}>
              Files
            </Button>
          )}
          <Button variant="plain" size="sm" leadingIcon={<GlobeIcon />} onClick={() => actions.setContent({ kind: "browser", url: previewUrl ?? "http://localhost:3000/" })}>
            Preview
          </Button>
          <Button variant="plain" size="sm" leadingIcon={<DownloadIcon />} onClick={() => openCatalog(true)}>
            {none ? "Other agents…" : "Install agents…"}
          </Button>
        </div>
      </div>
    </div>
  );
}
