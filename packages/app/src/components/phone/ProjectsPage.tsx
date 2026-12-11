// Phones: the Projects tab (every project folder on the computer, its state at a glance) and one
// project's page: its agents, a new agent, its files, its git changes, its past conversations.
import { isArchived } from "../../lib/archive";
import type { Workspace } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import {
  ActionSheet,
  ArrowTriangleBranchIcon,
  Button,
  ClockArrowCirclepathIcon,
  Dialog,
  EllipsisIcon,
  EmptyState,
  FolderBadgePlusIcon,
  FolderIcon,
  HouseIcon,
  NavigationBarButton,
  NavigationBarGroup,
  PlusIcon,
  SettingRow,
  SettingsGroup,
  type ActionSheetAction,
} from "fluid-goo";
import { useMemo, useRef, useState } from "react";
import { writeClipboard } from "../../lib/clipboard";
import { phoneRouter, usePhoneNav } from "../../lib/phoneRoute";
import { mostUrgent } from "../../lib/status";
import { useChanges, useClient, useDaemon, usePlatform } from "../../lib/store";
import { addWorkspaceFlow, changeFolderFlow } from "../AddWorkspace";
import { useFilesSupported } from "../files/support";
import { AgentStatus } from "../status/AgentStatus";
import { AgentList } from "./AgentList";
import { inboxLine, useInbox } from "./AgentsInbox";
import { NewSheet } from "./NewSheet";
import { useBackCloses } from "./overlay";
import { PhonePageFrame } from "./PhonePageFrame";
import { useHasState, Waiting } from "./Waiting";
import { useOffline } from "./ConnectionBanner";

function useWorkspaces(): Workspace[] {
  const all = useDaemon((c) => c.state?.workspaces);
  return useMemo(() => [...(all ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order), [all]);
}

/** Phones and browsers browse the computer's folders; adds the project and opens it. */
function useAddProject() {
  const client = useClient();
  const platform = usePlatform();
  return async () => {
    const w = await addWorkspaceFlow(client, platform);
    if (w) phoneRouter().push({ k: "project", id: w.id });
  };
}

const gitLine = (w: Workspace) => (w.git ? (w.git.changed ? `${w.git.branch} · ${w.git.changed} changed` : w.git.branch) : undefined);

export function ProjectsPage() {
  const workspaces = useWorkspaces();
  const sessions = useDaemon((c) => c.state?.sessions);
  const retap = usePhoneNav((s) => (s.tab === "projects" ? s.retap : 0));
  const add = useAddProject();
  const loaded = useHasState();
  const offline = useOffline();
  const platform = usePlatform();
  // The home folder, once it is allowed on the computer (Settings → Files).
  const home = useDaemon((c) => c.has("files") && c.state?.settings.remote_files_home === true) && platform.kind !== "desktop";
  return (
    <PhonePageFrame
      title="Projects"
      eyebrow={workspaces.length ? `${workspaces.length} ${workspaces.length === 1 ? "folder" : "folders"} on your computer` : undefined}
      scrollTopKey={retap}
      actions={<NavigationBarButton icon={<PlusIcon />} aria-label="Add project folder" onClick={() => void add()} />}
    >
      {!loaded ? (
        <Waiting />
      ) : workspaces.length === 0 ? (
        <div className="na-phone__center">
          <EmptyState
            illustration="files"
            title="Add a project"
            description={
              offline
                ? "You can add one once your computer answers again."
                : "A project is a folder on your computer. Agents you start there keep working when you put the phone away."
            }
            actions={
              // Out of reach, adding cannot work (the notice over the tabs says why).
              !offline && (
                <Button variant="primary" leadingIcon={<FolderBadgePlusIcon />} onClick={() => void add()}>
                  Add project folder
                </Button>
              )
            }
          />
        </div>
      ) : (
        <>
          <SettingsGroup>
            {workspaces.map((w) => {
              const own = Object.values(sessions ?? {}).filter((s) => s.workspace_id === w.id);
              const alive = own.filter((s) => s.alive).length;
              const urgent = mostUrgent(own.filter((s) => s.alive || s.status === "error").map((s) => s.status));
              return (
                <SettingRow
                  key={w.id}
                  icon={<FolderIcon />}
                  iconColor="gray"
                  label={w.name}
                  description={[gitLine(w), alive ? `${alive} ${alive === 1 ? "agent" : "agents"}` : "No agents"].filter(Boolean).join(" · ")}
                  detail={urgent === "waiting" || urgent === "error" ? <AgentStatus status={urgent} /> : undefined}
                  onClick={() => phoneRouter().push({ k: "project", id: w.id })}
                />
              );
            })}
          </SettingsGroup>
          <SettingsGroup>
            <SettingRow icon={<FolderBadgePlusIcon />} iconColor="gray" label="Add project folder" onClick={() => void add()} />
            {home && <SettingRow icon={<HouseIcon />} iconColor="gray" label="Home folder" onClick={() => phoneRouter().push({ k: "files", ws: "home", path: "~" })} />}
          </SettingsGroup>
        </>
      )}
    </PhonePageFrame>
  );
}

export function ProjectPage({ id }: { id: string }) {
  const client = useClient();
  const platform = usePlatform();
  const w = useDaemon((c) => c.state?.workspaces.find((x) => x.id === id));
  const inbox = useInbox(id);
  const showChanges = useChanges((c) => c.show);
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState(false);
  const [removing, setRemoving] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  const loaded = useHasState();
  const files = useFilesSupported();
  useBackCloses(menu, () => setMenu(false));
  useBackCloses(removing, () => setRemoving(false));
  if (!w) {
    return (
      <PhonePageFrame title="Project">
        {!loaded ? (
          <Waiting />
        ) : (
          <div className="na-phone__center">
            <EmptyState illustration="files" title="This project is gone" description="It was removed on the computer." />
          </div>
        )}
      </PhonePageFrame>
    );
  }
  const fail = (e: unknown) => void toast((e as Error).message, { tone: "danger" });
  const actions: ActionSheetAction[] = [
    { id: "pin", label: w.pinned ? "Unpin" : "Pin to top" },
    { id: "folder", label: "Change folder" },
    { id: "copy", label: "Copy folder path" },
    { id: "remove", label: "Remove project", destructive: true },
  ];
  const onAction = (a: string) => {
    if (a === "pin") void client.req({ m: "workspace_update", p: { id: w.id, pinned: !w.pinned } }).catch(fail);
    if (a === "folder") void changeFolderFlow(client, platform, w);
    if (a === "copy") void writeClipboard(w.path, platform).then((ok) => toast(ok ? "Path copied" : "Could not copy the path", ok ? undefined : { tone: "danger" }));
    if (a === "remove") setRemoving(true);
  };
  return (
    <>
      <PhonePageFrame
        title={w.name}
        eyebrow={[gitLine(w), inboxLine(inbox)].filter(Boolean).join(" · ") || undefined}
        actions={
          <NavigationBarGroup>
            <NavigationBarButton icon={<PlusIcon />} aria-label="New agent" onClick={() => setAdding(true)} />
            <NavigationBarButton ref={more} icon={<EllipsisIcon />} aria-label={`More for ${w.name}`} onClick={() => setMenu(true)} />
          </NavigationBarGroup>
        }
      >
        {inbox.counts.all > 0 && <AgentList inbox={inbox} showProject={false} label={`Agents in ${w.name}`} />}
        <SettingsGroup footer={inbox.counts.all === 0 ? "Agents work inside this folder and keep running on the computer." : undefined}>
          <SettingRow icon={<PlusIcon />} iconColor="gray" label="New agent" onClick={() => setAdding(true)} />
          {files && !w.ssh && (w.approved || platform.kind === "desktop") && <SettingRow icon={<FolderIcon />} iconColor="gray" label="Files" onClick={() => phoneRouter().push({ k: "files", ws: w.id })} />}
          {w.git && <SettingRow icon={<ArrowTriangleBranchIcon />} iconColor="gray" label="Changes" detail={w.git.changed ? String(w.git.changed) : "None"} onClick={() => showChanges(w.id)} />}
          {!isArchived("history") && <SettingRow icon={<ClockArrowCirclepathIcon />} iconColor="gray" label="Past conversations" onClick={() => phoneRouter().push({ k: "history", project: w.id })} />}
        </SettingsGroup>
        <p className="na-phone__foot">{w.path}</p>
      </PhonePageFrame>
      <NewSheet open={adding} onClose={() => setAdding(false)} workspaceId={w.id} />
      {/* A list that grows out of "…", where the finger is (the owner's call over a sheet from below). */}
      <ActionSheet open={menu} onOpenChange={setMenu} anchorRef={more} title={w.name} actions={actions} onAction={onAction} presentation="popover" />
      <Dialog
        open={removing}
        onOpenChange={setRemoving}
        size="sm"
        title={`Remove ${w.name}?`}
        description="It leaves NeuralAgent and its agents stop. The folder and its files stay on the computer."
        actions={[
          { label: "Cancel" },
          { label: "Remove", variant: "destructive", onClick: () => client.req({ m: "workspace_remove", p: { id: w.id } }).then(() => void phoneRouter().pop(), fail) },
        ]}
      />
    </>
  );
}
