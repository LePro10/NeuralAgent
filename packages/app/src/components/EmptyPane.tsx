// An empty pane is a launcher: pick an agent (the installed ones, the last used first and already
// chosen), optionally say what it should do, Enter starts it here. Or open the project's files or
// a preview in this pane. It fits a tile of a 16-pane wall: below ~380 px wide the prompt and the
// extras step back (workspace.css), the choice and Start stay.
import type { Profile } from "@neuralagent/protocol";
import { Button, ChipGroup, DownloadIcon, FolderIcon, GlobeIcon, Kbd, TextArea } from "fluid-goo";
import { useEffect, useMemo, useRef, useState } from "react";
import { launchable } from "../lib/profiles";
import { useCatalogSheet, useDaemon } from "../lib/store";
import { AgentGlyph } from "./AgentGlyph";
import { useFilesSupported } from "./files/support";
import { lastUsedProfile, orderAgents } from "./workspace/agents";
import type { PaneActions } from "./workspace/useWorkspace";

/** The agents a new pane offers, the last used one first (the obvious default). Shared with the toolbar's "New agent". */
export function useAgentChoices(workspaceId: string): Profile[] {
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  const last = useDaemon((c) => lastUsedProfile(c.state?.sessions, workspaceId));
  return useMemo(() => orderAgents(launchable(profiles, catalog), last), [profiles, catalog, last]);
}

export function EmptyPane({ workspaceId, focused, actions }: { workspaceId: string; paneId: string; focused: boolean; actions: PaneActions }) {
  const agents = useAgentChoices(workspaceId);
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const filesOk = useFilesSupported();
  const wsPath = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId)?.path);
  // A dev server one of this workspace's agents started, else the usual default.
  const previewUrl = useDaemon((c) => Object.values(c.state?.sessions ?? {}).find((s) => s?.workspace_id === workspaceId && s.alive && s.preview_url)?.preview_url);
  const [pick, setPick] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const chosen = agents.find((p) => p.id === pick) ?? agents[0];

  // The focused launcher has the keyboard: type, Enter.
  useEffect(() => {
    if (focused) field.current?.focus({ preventScroll: true });
  }, [focused]);

  const start = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    await actions.start(chosen, prompt);
    setBusy(false);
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
      <form
        className="na-launch__inner"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <p className="na-launch__title">Start an agent</p>
        <ChipGroup
          type="single"
          wrap
          size="sm"
          aria-label="Agent"
          value={chosen?.id}
          onValueChange={(v) => {
            setPick(v);
            field.current?.focus({ preventScroll: true });
          }}
          options={agents.map((p) => ({ value: p.id, label: p.name, icon: <AgentGlyph engine={p.engine} size={14} /> }))}
        />
        <TextArea
          ref={field}
          className="na-launch__prompt"
          wrapperClassName="na-launch__field"
          aria-label="What should it do? (optional)"
          placeholder="What should it do? (optional)"
          size="sm"
          minRows={2}
          maxRows={6}
          value={prompt}
          onChange={(e) => setPrompt(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void start();
            }
          }}
        />
        <div className="na-launch__row">
          <Button type="submit" variant="primary" size="sm" loading={busy}>
            Start {chosen?.name}
          </Button>
          <Kbd keys="enter" size="sm" variant="plain" className="na-launch__hint" />
          <span className="na-launch__space" />
          <span className="na-launch__extras">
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
          </span>
        </div>
      </form>
    </div>
  );
}
