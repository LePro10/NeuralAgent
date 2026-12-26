// Settings → Workspaces: rename, approve and remove project folders, from any device. An approved
// workspace lets phones, browsers and Neural start and control agents there without asking.
import { Button, EmptyState, FolderIcon, SettingRow, SettingsGroup, TextField } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { removalText } from "../../lib/workspaceWords";
import { useLayoutMode } from "@neuralagent/ui";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { addWorkspaceFlow } from "../AddWorkspace";
import { Actions, Block, Path, PathLine, Stack, SwitchRow, Value, fail, useConfirm } from "./kit";
import { useSettingsNav } from "./nav";
import { LeftFolders } from "./LeftFolders";

export function WorkspacesPanel() {
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const sessions = useDaemon((c) => c.state?.sessions);
  const nav = useSettingsNav();
  const client = useClient();
  const platform = usePlatform();
  const phone = useLayoutMode() === "phone";
  if (!workspaces || workspaces.length === 0)
    return (
      <EmptyState
        icon={<FolderIcon />}
        title={phone ? "No projects yet" : "No workspaces yet"}
        description={phone ? "A project is a folder on your computer." : "A workspace is a project folder."}
        actions={
          <Button variant="soft" onClick={() => void addWorkspaceFlow(client, platform)}>
            Add project folder
          </Button>
        }
      />
    );
  return (
    <Stack>
      <SettingsGroup data-setting="list" footer={`In an approved ${phone ? "project" : "workspace"}, phones and browsers start and control agents without asking.`}>
        {workspaces.map((w) => {
          const running = Object.values(sessions ?? {}).filter((x) => x.workspace_id === w.id && x.alive).length;
          const about = [w.approved && "Approved", running && `${running} running`].filter(Boolean).join(" · ") || undefined;
          return (
            <SettingRow
              key={w.id}
              icon={<FolderIcon />}
              iconColor={w.approved ? "blue" : "gray"}
              label={w.name}
              // A phone has no room for a folder beside its state: the state goes under the name, the folder is on its page.
              // (So does a narrow window: settings.css shows the state at the end of the row or under the folder.)
              description={
                phone ? (
                  about
                ) : (
                  <>
                    <PathLine>{w.path}</PathLine>
                    {about && <span className="na-set-state--under">{about}</span>}
                  </>
                )
              }
              detail={phone || !about ? undefined : <span className="na-set-state--end">{about}</span>}
              onClick={() => nav.push(`ws-${w.id}`, w.name, <WorkspaceDetail id={w.id} />)}
            />
          );
        })}
      </SettingsGroup>
      <LeftFolders />
    </Stack>
  );
}

/** One workspace: name, approval, and removing it (the folder and its files stay). */
export function WorkspaceDetail({ id }: { id: string }) {
  const client = useClient();
  const nav = useSettingsNav();
  const now = useDaemon((c) => c.state?.workspaces.find((x) => x.id === id));
  const running = useDaemon((c) => Object.values(c.state?.sessions ?? {}).filter((x) => x.workspace_id === id && x.alive).length);
  // Removed: the page keeps its words while it leaves.
  const last = useRef(now);
  if (now) last.current = now;
  const w = now ?? last.current;
  const [name, setName] = useState(w?.name ?? "");
  const [confirm, confirming] = useConfirm();
  const phone = useLayoutMode() === "phone";
  useEffect(() => setName(w?.name ?? ""), [w?.name]);
  if (!w) return <EmptyState icon={<FolderIcon />} title={phone ? "Project removed" : "Workspace removed"} description="The folder and its files are still on the computer." />;
  const update = (p: object) => client.req({ m: "workspace_update", p: { id: w.id, ...p } }).catch(fail);
  const rename = () => {
    if (!name.trim()) setName(w.name);
    else if (name.trim() !== w.name) void update({ name: name.trim() });
  };
  return (
    <Stack>
      <SettingsGroup>
        <Block>
          <TextField
            label="Name"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            onBlur={rename}
            onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && rename()}
          />
        </Block>
      </SettingsGroup>
      <SettingsGroup>
        <SwitchRow label="Approved" description="Phones and browsers may start and control agents here without asking" checked={w.approved} onChange={(approved) => void update({ approved })} />
        <SettingRow label="Folder" description={<Path>{w.path}</Path>} />
        {w.git && <SettingRow label="Branch" control={<Value mono>{w.git.branch}</Value>} />}
      </SettingsGroup>
      <Actions>
        <Button
          variant="danger"
          onClick={() =>
            confirm({
              title: `Remove ${w.name}?`,
              message: removalText(running),
              label: "Remove",
              run: () => client.req({ m: "workspace_remove", p: { id: w.id } }),
              then: nav.back,
            })
          }
        >
          {phone ? "Remove project" : "Remove workspace"}
        </Button>
      </Actions>
      {confirming}
    </Stack>
  );
}
