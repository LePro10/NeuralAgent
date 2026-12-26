// "New tab" (⌘T, the tab strip's "+", a tab's menu): a small dialog that asks what the tab starts
// with, instead of opening an empty tab with a launcher (R4). The same list as an empty pane's
// (AgentRows.tsx: Enter or a number starts one at once in the new tab, D99), then the project's
// files, a preview, or an empty tab with the launcher (for building a wall pane by pane).
import type { Profile } from "@neuralagent/protocol";
import { Button, DownloadIcon, FolderIcon, GlobeIcon, PlusIcon } from "fluid-goo";
import { Dialog } from "../Dialog";
import { useRef } from "react";
import { useCatalogSheet, useDaemon } from "../../lib/store";
import { installer, useAgentChoices, useLastAgent, useNoAgent } from "../EmptyPane";
import { useFilesSupported } from "../files/support";
import { AgentRows, numberOf } from "./AgentRows";
import type { TabStart } from "./useWorkspace";

export function NewTabDialog({ open, workspaceId, onClose, onStart }: { open: boolean; workspaceId: string; onClose: () => void; onStart: (s: TabStart) => void }) {
  const agents = useAgentChoices();
  const last = useLastAgent(workspaceId);
  const { none, offer } = useNoAgent();
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const filesOk = useFilesSupported();
  const wsPath = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId)?.path);
  const previewUrl = useDaemon((c) => Object.values(c.state?.sessions ?? {}).find((s) => s?.workspace_id === workspaceId && s.alive && s.preview_url)?.preview_url);
  // The dialog grows out of what makes tabs: the strip's "+", else the Layout menu (also for ⌘T).
  const origin = useRef<HTMLElement | null>(null);
  if (open && typeof document !== "undefined") origin.current = document.querySelector<HTMLElement>("[data-new-tab]");

  const pick = (s: TabStart) => {
    onClose();
    onStart(s);
  };
  const start = (p: Profile) => pick({ profile: p });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="sm"
      className="na-held-dialog"
      originRef={origin}
      title="New tab"
      description={none ? "No coding agent is on this computer yet." : "The agent starts at once in a tab of its own."}
    >
      <div
        className="na-newtab"
        onKeyDown={(e) => {
          const p = numberOf(e, agents);
          if (!p) return;
          e.preventDefault();
          start(p);
        }}
      >
        {agents.length > 0 && <AgentRows agents={agents} last={last} active={open} onStart={start} />}
        <div className="na-newtab__other" role="group" aria-label="Or start with">
          {filesOk && wsPath && (
            <Button variant="soft" size="sm" leadingIcon={<FolderIcon />} onClick={() => pick({ content: { kind: "files", path: wsPath } })}>
              Files
            </Button>
          )}
          <Button variant="soft" size="sm" leadingIcon={<GlobeIcon />} onClick={() => pick({ content: { kind: "browser", url: previewUrl ?? "http://localhost:3000/" } })}>
            Preview
          </Button>
          <Button variant="soft" size="sm" leadingIcon={<PlusIcon />} onClick={() => pick(null)}>
            Empty tab
          </Button>
          {none && (
            <Button variant="primary" size="sm" leadingIcon={<DownloadIcon />} onClick={() => (offer ? start(installer(offer)) : (onClose(), openCatalog(true)))}>
              {offer ? `Install ${offer.name}` : "Install agents…"}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
