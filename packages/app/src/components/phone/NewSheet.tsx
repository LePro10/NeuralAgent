// Phones: "+" on Agents, in a project or on an agent's screen; the desktop's "Another agent…" on
// Agents. A dialog that grows out of the "+"
// (Fluid Goo's Dialog; the owner wants no sheet from below): the project (when it was not opened
// from one), its own worktree where the project has git, then the agents. A tap on an agent starts
// it and opens its screen. No prompt field: the agent's own composer (the chat, or the terminal's
// prompt field) takes the first message, the same as the desktop's launcher.
import type { Profile, Session } from "@neuralagent/protocol";
import { haptic, toast, useLayoutMode } from "@neuralagent/ui";
import { Button, ChipGroup, Dialog, FolderBadgePlusIcon, SettingRow, SettingsGroup, Spinner, Switch } from "fluid-goo";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useOpenAgent } from "../../lib/openAgent";
import { launchable } from "../../lib/profiles";
import { useCatalogSheet, useClient, useDaemon, usePlatform, useUi } from "../../lib/store";
import { useWorktreeStart } from "../../lib/worktree";
import { addWorkspaceFlow } from "../AddWorkspace";
import { AgentLogo } from "../AgentLogo";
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

/** Up to this many projects the chips wrap onto more lines (none cut at the dialog's edge). */
const WRAP_PROJECTS = 8;

/** What tells two agents of the same name apart: their command line ("claude --model haiku"). */
const commandLine = (p: Profile) => [p.command.split("/").pop() ?? p.command, ...p.args].join(" ").trim();

export function NewSheet({ open, onClose, workspaceId }: { open: boolean; onClose: () => void; workspaceId?: string }) {
  const client = useClient();
  const platform = usePlatform();
  const openAgent = useOpenAgent();
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const all = useDaemon((c) => c.state?.workspaces);
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  const def = useDaemon((c) => c.state?.settings.default_profile);
  const { worktrees, setWorktrees, setWorkspace } = useUi();
  const phone = useLayoutMode() === "phone";
  useBackCloses(open, onClose);
  const workspaces = useMemo(() => [...(all ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order), [all]);
  // The last one used first, then the default agent, the others, the terminal last: this dialog is about agents.
  const agents = useMemo(() => {
    const list = launchable(profiles, catalog);
    const last = readLast().profile;
    const rank = (p: Profile) => (p.id === last ? 0 : p.id === def ? 1 : p.engine === "shell" ? 3 : 2);
    return list.map((p, i) => [p, i] as const).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(([p]) => p);
    // Read once per opening (the last choice changes when it is used).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profiles, catalog, open, def]);
  const twins = useMemo(() => {
    const seen = new Map<string, number>();
    for (const p of agents) seen.set(p.name, (seen.get(p.name) ?? 0) + 1);
    return seen;
  }, [agents]);

  const [project, setProject] = useState<string>("");
  const [starting, setStarting] = useState<string | null>(null);
  // A fresh choice each time, on the project it was opened from (else the last one used).
  useEffect(() => {
    if (!open) return;
    const last = readLast();
    const has = (id?: string) => !!id && workspaces.some((w) => w.id === id);
    setProject(has(workspaceId) ? workspaceId! : has(last.project) ? last.project! : (workspaces[0]?.id ?? ""));
    setStarting(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const ws = workspaces.find((w) => w.id === project);
  const fixed = !!workspaceId && ws?.id === workspaceId;
  const worktree = useWorktreeStart(project);

  const addFolder = async () => {
    const w = await addWorkspaceFlow(client, platform);
    if (w) setProject(w.id);
  };

  const start = async (chosen: Profile) => {
    if (!ws || starting) return;
    setStarting(chosen.id);
    haptic("select");
    try {
      const s = (await client.req({ m: "session_start", p: { workspace_id: ws.id, profile_id: chosen.id, ...worktree(chosen.engine) } })) as Session;
      writeLast({ project: ws.id, profile: chosen.id });
      onClose();
      if (!phone) setWorkspace(ws.id);
      openAgent(s.id);
    } catch (e) {
      toast((e as Error).message, { tone: "danger" });
    } finally {
      setStarting(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="New agent" description={fixed && ws ? `In ${ws.name}` : undefined}>
      <div className="na-phone__sheet">
        {!fixed && (
          <Field label="Project">
            {workspaces.length === 0 ? (
              <Button variant="soft" leadingIcon={<FolderBadgePlusIcon />} onClick={() => void addFolder()}>
                Add a project folder
              </Button>
            ) : (
              // All projects in view, on as many lines as they need; a long list stays one row
              // that scrolls sideways (its edges fade) so the agents stay in reach.
              <ChipGroup type="single" aria-label="Project" wrap={workspaces.length <= WRAP_PROJECTS} value={project} onValueChange={(v) => v && setProject(v)} options={workspaces.map((w) => ({ value: w.id, label: w.name }))} />
            )}
          </Field>
        )}
        {ws?.git && <Switch label="Own worktree" description="It works on its own branch in a separate folder; you review and merge its changes." checked={worktrees} onCheckedChange={setWorktrees} />}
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
          <SettingsGroup title="Agent">
            {agents.map((p) => (
              <SettingRow
                key={p.id}
                icon={<AgentLogo profile={p} size={18} />}
                iconColor="gray"
                label={p.name}
                description={(twins.get(p.name) ?? 0) > 1 ? commandLine(p) : undefined}
                detail={starting === p.id ? <Spinner size="sm" label="Starting" /> : undefined}
                disabled={!ws || (!!starting && starting !== p.id)}
                onClick={() => void start(p)}
              />
            ))}
          </SettingsGroup>
        )}
      </div>
    </Dialog>
  );
}
