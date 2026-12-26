// Phones: the Projects tab (every project folder on the computer, its state at a glance) and one
// project's page: its files and git changes, its agents, a one-tap start, its past conversations.
import { isArchived } from "../../lib/archive";
import type { Workspace } from "@neuralagent/protocol";
import { inOrder, toast } from "@neuralagent/ui";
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
import { openLine } from "../../lib/inbox";
import { phoneRouter, usePhoneNav } from "../../lib/phoneRoute";
import { mostUrgent, STATUS } from "../../lib/status";
import { useChanges, useClient, useDaemon, usePlatform } from "../../lib/store";
import { addWorkspaceFlow, changeFolderFlow } from "../AddWorkspace";
import { useFilesSupported } from "../files/support";
import { useOpenAgent } from "../../lib/openAgent";
import { AgentList } from "../agents/AgentList";
import { boardOf } from "../agents/board";
import { StartRows } from "../agents/StartRows";
import { useInbox } from "./AgentsInbox";
import { NewAgentMenu } from "./NewAgentMenu";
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
  const profiles = useDaemon((c) => c.state?.profiles);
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
      // (Out of reach, adding cannot work: the notice over the tabs says why.)
      actions={<NavigationBarButton icon={<PlusIcon />} aria-label="Add project folder" disabled={offline} onClick={() => void add()} />}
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
              const urgent = mostUrgent(own.filter((s) => s.alive || s.status === "error").map((s) => s.status));
              return (
                <SettingRow
                  key={w.id}
                  label={w.name}
                  description={[gitLine(w), openLine(own, profiles)].filter(Boolean).join(" · ")}
                  detail={urgent === "waiting" || urgent === "error" ? <span className={`na-phone__urgent na-phone__urgent--${urgent}`}>{STATUS[urgent].label}</span> : undefined}
                  onClick={() => phoneRouter().push({ k: "project", id: w.id })}
                />
              );
            })}
          </SettingsGroup>
          {/* "+" adds a folder; the home folder is the one other place to go. */}
          {home && (
            <SettingsGroup>
              <SettingRow icon={<HouseIcon />} label="Home folder" onClick={() => phoneRouter().push({ k: "files", ws: "home", path: "~" })} />
            </SettingsGroup>
          )}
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
  const board = useMemo(() => boardOf(inbox), [inbox]);
  const showChanges = useChanges((c) => c.show);
  const openAgent = useOpenAgent();
  const offline = useOffline();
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
  const browsable = files && !w.ssh && (w.approved || platform.kind === "desktop");
  const past = !isArchived("history");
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
        eyebrow={gitLine(w)}
        actions={
          <NavigationBarGroup>
            <NewAgentMenu workspaceId={w.id} trigger={<NavigationBarButton icon={<PlusIcon />} aria-label="New agent" disabled={offline} />} />
            <NavigationBarButton ref={more} icon={<EllipsisIcon />} aria-label={`More for ${w.name}`} onClick={() => setMenu(true)} />
          </NavigationBarGroup>
        }
      >
        {(browsable || w.git || past) && (
          <div className="na-phone__places">
            {browsable && (
              <Button variant="soft" leadingIcon={<FolderIcon />} onClick={() => phoneRouter().push({ k: "files", ws: w.id })}>
                Files
              </Button>
            )}
            {w.git && (
              <Button variant="soft" leadingIcon={<ArrowTriangleBranchIcon />} onClick={() => showChanges(w.id)}>
                {w.git.changed ? `Changes · ${w.git.changed}` : "Changes"}
              </Button>
            )}
            {past && (
              <Button variant="soft" leadingIcon={<ClockArrowCirclepathIcon />} onClick={() => phoneRouter().push({ k: "history", project: w.id })}>
                Past conversations
              </Button>
            )}
          </div>
        )}
        <div className="na-phone__bleed">
          {inbox.counts.all > 0 && (
            <AgentList
              touch
              label={`Agents in ${w.name}`}
              showProject={() => false}
              onOpen={openAgent}
              sections={[
                { id: "needs", label: "Needs you", items: board.needs },
                { id: "failed", label: "Failed", items: board.failed },
                { id: "working", label: "Working", items: inbox.working },
                // What was not looked at first, so folding never hides it.
              { id: "finished", label: "Finished", items: [...board.finished, ...board.others], folds: true },
              ]}
            />
          )}
          {!offline && <StartRows workspaceId={w.id} onStarted={(s) => openAgent(s.id)} />}
          {inbox.counts.all === 0 && <p className="na-list__note">Agents work inside this folder and keep running on the computer.</p>}
        </div>
      </PhonePageFrame>
      {/* A list that grows out of "…", where the finger is (the owner's call over a sheet from below). */}
      <ActionSheet open={menu} onOpenChange={setMenu} anchorRef={more} title={w.name} message={w.path} actions={actions} onAction={onAction} presentation="popover" />
      <Dialog
        open={removing}
        onOpenChange={setRemoving}
        size="sm"
        title={`Remove ${w.name}?`}
        description="It leaves NeuralAgent and its agents stop. The folder and its files stay on the computer."
        actions={inOrder(
          { label: "Remove", variant: "destructive", onClick: () => client.req({ m: "workspace_remove", p: { id: w.id } }).then(() => void phoneRouter().pop(), fail) },
          { label: "Cancel" },
        )}
      />
    </>
  );
}
