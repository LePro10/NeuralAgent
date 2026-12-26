// Settings → Workspaces: rename, approve and remove project folders, from any device. An approved
// workspace lets phones, browsers and Neural start and control agents there without asking.
import { Button, EmptyState, FolderIcon, SettingRow, SettingsGroup, TextField } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { removalText } from "../../lib/workspaceWords";
import { useClient, useDaemon } from "../../lib/store";
import { Actions, Block, Path, Stack, SwitchRow, Value, fail, useConfirm } from "./kit";
import { useSettingsNav } from "./nav";

export function WorkspacesPanel() {
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const sessions = useDaemon((c) => c.state?.sessions);
  const nav = useSettingsNav();
  if (!workspaces || workspaces.length === 0)
    return <EmptyState icon={<FolderIcon />} title="No workspaces yet" description="A workspace is a project folder. Add one from the sidebar, or from Projects on a phone." />;
  return (
    <Stack>
      <SettingsGroup data-setting="list" footer="In an approved workspace, phones and browsers start and control agents without asking.">
        {workspaces.map((w) => {
          const running = Object.values(sessions ?? {}).filter((x) => x.workspace_id === w.id && x.alive).length;
          return (
            <SettingRow
              key={w.id}
              icon={<FolderIcon />}
              iconColor={w.approved ? "blue" : "gray"}
              label={w.name}
              description={<Path>{w.path}</Path>}
              detail={[w.approved && "Approved", running && `${running} running`].filter(Boolean).join(" · ") || undefined}
              onClick={() => nav.push(`ws-${w.id}`, w.name, <WorkspaceDetail id={w.id} />)}
            />
          );
        })}
      </SettingsGroup>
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
  useEffect(() => setName(w?.name ?? ""), [w?.name]);
  if (!w) return <EmptyState icon={<FolderIcon />} title="Workspace removed" description="The folder and its files are still on the computer." />;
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
          Remove workspace
        </Button>
      </Actions>
      {confirming}
    </Stack>
  );
}
