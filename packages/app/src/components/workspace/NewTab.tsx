// "New tab" (⌘T, the tab strip's "+", a tab's menu): a small dialog that asks what the tab starts
// with, instead of opening an empty tab with a launcher (R4). The installed agents first, the last
// used one on top (Enter, or its number, starts it at once in the new tab, D99), then the project's
// files, a preview, or an empty tab with the launcher (for building a wall pane by pane).
import type { Profile } from "@neuralagent/protocol";
import { Button, Dialog, DownloadIcon, FolderIcon, GlobeIcon, Kbd, PlusIcon } from "fluid-goo";
import { useMemo, useRef, type KeyboardEvent } from "react";
import { useCatalogSheet, useDaemon } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { useAgentChoices } from "../EmptyPane";
import { useFilesSupported } from "../files/support";
import { choiceDetails } from "./agents";
import type { TabStart } from "./useWorkspace";

export function NewTabDialog({ open, workspaceId, onClose, onStart }: { open: boolean; workspaceId: string; onClose: () => void; onStart: (s: TabStart) => void }) {
  const agents = useAgentChoices(workspaceId);
  const details = useMemo(() => choiceDetails(agents), [agents]);
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const filesOk = useFilesSupported();
  const wsPath = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId)?.path);
  const previewUrl = useDaemon((c) => Object.values(c.state?.sessions ?? {}).find((s) => s?.workspace_id === workspaceId && s.alive && s.preview_url)?.preview_url);
  const list = useRef<HTMLDivElement>(null);
  // The dialog grows out of the strip's "+" (also when ⌘T opened it).
  const origin = useRef<HTMLElement | null>(null);
  if (open && typeof document !== "undefined") origin.current = document.querySelector<HTMLElement>(".na-wsbar__add");

  const pick = (s: TabStart) => {
    onClose();
    onStart(s);
  };
  const start = (p: Profile) => pick({ profile: p });

  // 1…9 start that agent; the arrows walk the list.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const n = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
    if (n && agents[n - 1]) {
      e.preventDefault();
      start(agents[n - 1]!);
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = [...(list.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = rows[(i + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="sm"
      originRef={origin}
      title="New tab"
      description={agents.length ? "The agent starts at once in a tab of its own." : "No agent is installed yet."}
      footer={
        <div className="na-newtab__foot">
          <Button variant="plain" size="sm" leadingIcon={<DownloadIcon />} onClick={() => (onClose(), openCatalog(true))}>
            Install agents…
          </Button>
          <span className="na-newtab__space" />
          <Button variant="soft" size="sm" onClick={onClose}>
            Cancel
          </Button>
        </div>
      }
    >
      <div className="na-newtab" onKeyDown={onKeyDown}>
        {agents.length > 0 && (
          <div ref={list} className="na-newtab__list" role="group" aria-label="Agents">
            {agents.map((p, i) => (
              <button
                key={p.id}
                type="button"
                className="na-newtab__row"
                // The obvious choice is one Enter away.
                autoFocus={i === 0}
                onClick={() => start(p)}
              >
                <span className="na-newtab__mark" aria-hidden>
                  <AgentLogo profile={p} size={22} />
                </span>
                <span className="na-newtab__text">
                  <span className="na-newtab__name">{p.name}</span>
                  {(details[p.id] || i === 0) && <span className="na-newtab__detail">{details[p.id] ?? "Last used"}</span>}
                </span>
                {i < 9 && <Kbd keys={String(i + 1)} size="sm" variant="plain" />}
              </button>
            ))}
          </div>
        )}
        <div className="na-newtab__other" role="group" aria-label="Or start with">
          {filesOk && wsPath && (
            <Button variant="soft" size="sm" leadingIcon={<FolderIcon />} onClick={() => pick({ content: { kind: "files", path: wsPath } })}>
              Files
            </Button>
          )}
          <Button variant="soft" size="sm" leadingIcon={<GlobeIcon />} onClick={() => pick({ content: { kind: "browser", url: previewUrl ?? "http://localhost:3000/" } })}>
            Preview
          </Button>
          <Button variant="soft" size="sm" leadingIcon={<PlusIcon />} autoFocus={!agents.length} onClick={() => pick(null)}>
            Empty tab
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
