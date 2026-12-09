// Phones: "+" on Agents or in a project. Pick the project and the agent, say what it should do
// (the first prompt goes along with the start), optionally its own worktree; Start opens the
// agent's screen. An iOS sheet (Fluid Goo's Drawer from the bottom).
import type { Profile, Session } from "@neuralagent/protocol";
import { haptic, toast } from "@neuralagent/ui";
import { Button, ChipGroup, Drawer, FolderBadgePlusIcon, Switch, TextArea } from "fluid-goo";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useOpenAgent } from "../../lib/openAgent";
import { launchable } from "../../lib/profiles";
import { useCatalogSheet, useClient, useDaemon, usePlatform, useUi } from "../../lib/store";
import { useWorktreeStart } from "../../lib/worktree";
import { addWorkspaceFlow } from "../AddWorkspace";
import { useBackCloses } from "./overlay";

const LAST = "neuralagent.newAgent";
type Last = { project?: string; profile?: string };
const readLast = (): Last => {
  try {
    return JSON.parse(localStorage.getItem(LAST) ?? "{}") as Last;
  } catch {
    return {};
  }
};
const writeLast = (l: Last) => {
  try {
    localStorage.setItem(LAST, JSON.stringify(l));
  } catch {
    // private mode
  }
};

/** A labelled choice (not a <label>: a tap on the words must not press the first chip). */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="na-phone__field">
      <div className="na-phone__label">{label}</div>
      {children}
    </div>
  );
}

export function NewSheet({ open, onClose, workspaceId }: { open: boolean; onClose: () => void; workspaceId?: string }) {
  const client = useClient();
  const platform = usePlatform();
  const openAgent = useOpenAgent();
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const all = useDaemon((c) => c.state?.workspaces);
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  const { worktrees, setWorktrees } = useUi();
  useBackCloses(open, onClose);
  const workspaces = useMemo(() => [...(all ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order), [all]);
  // Agents first (the terminal last): this sheet is about agents.
  const agents = useMemo(() => {
    const list = launchable(profiles, catalog);
    return [...list.filter((p) => p.engine !== "shell"), ...list.filter((p) => p.engine === "shell")];
  }, [profiles, catalog]);

  const [project, setProject] = useState<string>("");
  const [profile, setProfile] = useState<string>("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // A fresh form each time, on the project it was opened from (else the last one used).
  useEffect(() => {
    if (!open) return;
    const last = readLast();
    const has = (id?: string) => !!id && workspaces.some((w) => w.id === id);
    setProject(has(workspaceId) ? workspaceId! : has(last.project) ? last.project! : (workspaces[0]?.id ?? ""));
    setProfile(agents.some((p) => p.id === last.profile) ? last.profile! : (agents[0]?.id ?? ""));
    setText("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const ws = workspaces.find((w) => w.id === project);
  const chosen: Profile | undefined = agents.find((p) => p.id === profile);
  const agent = chosen && chosen.engine !== "shell";
  const worktree = useWorktreeStart(project);

  const addFolder = async () => {
    const w = await addWorkspaceFlow(client, platform);
    if (w) setProject(w.id);
  };

  const start = async () => {
    if (!ws || !chosen || busy) return;
    setBusy(true);
    haptic("select");
    try {
      const prompt = text.trim();
      const s = (await client.req({ m: "session_start", p: { workspace_id: ws.id, profile_id: chosen.id, ...(prompt && agent ? { prompt } : {}), ...worktree(chosen.engine) } })) as Session;
      writeLast({ project: ws.id, profile: chosen.id });
      onClose();
      openAgent(s.id);
    } catch (e) {
      toast((e as Error).message, { tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      side="bottom"
      size="auto"
      title="New agent"
      footer={
        <Button variant="primary" size="lg" fullWidth loading={busy} disabled={!ws || !chosen} onClick={() => void start()}>
          Start
        </Button>
      }
    >
      <div className="na-phone__sheet">
        {agent !== false && (
          <TextArea
            label="What should it do?"
            description="Optional. It gets this as its first prompt."
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Fix the failing tests in api/"
            minRows={2}
            maxRows={5}
            enterKeyHint="enter"
          />
        )}
        <Field label="Project">
          {workspaces.length === 0 ? (
            <Button variant="soft" leadingIcon={<FolderBadgePlusIcon />} onClick={() => void addFolder()}>
              Add a project folder
            </Button>
          ) : (
            <ChipGroup type="single" aria-label="Project" value={project} onValueChange={(v) => v && setProject(v)} options={workspaces.map((w) => ({ value: w.id, label: w.name }))} />
          )}
        </Field>
        <Field label="Agent">
          {agents.length === 0 ? (
            <Button
              variant="soft"
              onClick={() => {
                onClose();
                openCatalog(true);
              }}
            >
              Install agents
            </Button>
          ) : (
            <ChipGroup type="single" aria-label="Agent" value={profile} onValueChange={(v) => v && setProfile(v)} options={agents.map((p) => ({ value: p.id, label: p.name }))} />
          )}
        </Field>
        {ws?.git && agent && <Switch label="Own worktree" description="It works on its own branch in a separate folder; you review and merge its changes." checked={worktrees} onCheckedChange={setWorktrees} />}
      </div>
    </Drawer>
  );
}
