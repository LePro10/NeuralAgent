// Settings → Workspaces: the folders agents worked in on their own (git worktrees NeuralAgent made) that no
// agent uses any more. A row says whether something in it is nowhere else; its page has Open, Merge and Discard.
import type { WorktreeLeft, WorktreeSize } from "@neuralagent/protocol";
import { toast, useLayoutMode } from "@neuralagent/ui";
import { ArrowTriangleBranchIcon, Button, EmptyState, FolderIcon, SettingRow, SettingsGroup } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { useClient, useDaemon, usePlatform } from "../../lib/store";
import { ago } from "../../lib/time";
import { discardText, empties, filesWords, hasWork, leftWords, mergeWords, nothingLost, sizeWords, stateWords, notOpen } from "../../lib/treeWords";
import { Actions, Path, Stack, Value, fail, useConfirm } from "./kit";
import { useSettingsNav } from "./nav";

const useLeft = create<{ all: WorktreeLeft[]; sizes: Record<string, WorktreeSize> }>()(() => ({ all: [], sizes: {} }));

const nameOf = (t: WorktreeLeft) => t.title ?? t.path.split(/[/\\]/).at(-1) ?? t.path;

/** Reads the list again. An older service does not know it: then there is nothing to show. */
function useReload() {
  const client = useClient();
  return () => client.req({ m: "worktrees_left" }).then((l) => useLeft.setState({ all: notOpen(l as WorktreeLeft[], (client.state?.workspaces ?? []).map((w) => w.path)) }), () => useLeft.setState({ all: [] }));
}

export function LeftFolders() {
  const client = useClient();
  const nav = useSettingsNav();
  const reload = useReload();
  const { all, sizes } = useLeft();
  const workspaces = useDaemon((c) => c.state?.workspaces);
  // An agent that is closed or started changes the list.
  const agents = useDaemon((c) => Object.keys(c.state?.sessions ?? {}).join());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void reload();
    // (A folder that has just been left is tidied up a moment later.)
    const t = setTimeout(() => void reload(), 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, agents]);
  // One after the other: a folder can be large, and nothing waits for it.
  const paths = all.filter((t) => !t.work?.gone).map((t) => t.path).join("\n");
  useEffect(() => {
    let on = true;
    void (async () => {
      for (const path of paths ? paths.split("\n") : []) {
        if (!on) return;
        if (useLeft.getState().sizes[path]) continue;
        const s = (await client.req({ m: "worktree_left_size", p: { path } }).catch(() => null)) as WorktreeSize | null;
        if (s) useLeft.setState((x) => ({ sizes: { ...x.sizes, [path]: s } }));
      }
    })();
    return () => void (on = false);
  }, [client, paths]);

  if (!all.length) return null;
  const empty = empties(all);
  const clear = async () => {
    setBusy(true);
    try {
      const gone = (await client.req({ m: "worktrees_left_clear", p: { paths: empty.map((t) => t.path) } })) as number;
      toast(gone === 1 ? "Removed 1 folder" : `Removed ${gone} folders`, { tone: "success" });
    } catch (e) {
      fail(e);
    }
    await reload();
    setBusy(false);
  };
  return (
    <SettingsGroup
      data-setting="left"
      title="Folders no agent uses"
      footer="Agents worked here on branches of their own. A folder counts as empty when nothing in it is only there; what programs make again, such as node_modules and dist, does not count."
    >
      {all.map((t) => (
        <SettingRow
          key={t.path}
          icon={<ArrowTriangleBranchIcon />}
          iconColor={t.work && nothingLost(t.work.only_here) ? "gray" : "blue"}
          label={nameOf(t)}
          description={
            <>
              {[workspaces?.find((w) => w.id === t.workspace_id)?.name, ago(t.used_at), sizes[t.path] && sizeWords(sizes[t.path]!)].filter(Boolean).join(" · ")}
              <br />
              {leftWords(t)}
            </>
          }
          onClick={() => nav.push(`left-${t.path}`, nameOf(t), <LeftFolder path={t.path} />)}
        />
      ))}
      {empty.length > 0 && (
        <SettingRow
          label={empty.length === 1 ? "1 folder is empty" : `${empty.length} folders are empty`}
          control={
            <Button size="sm" variant="soft" loading={busy} onClick={() => void clear()}>
              {empty.length === 1 ? "Remove it" : "Remove all that are empty"}
            </Button>
          }
        />
      )}
    </SettingsGroup>
  );
}

function LeftFolder({ path }: { path: string }) {
  const client = useClient();
  const platform = usePlatform();
  const nav = useSettingsNav();
  const reload = useReload();
  const phone = useLayoutMode() === "phone";
  const now = useLeft((s) => s.all.find((t) => t.path === path));
  const size = useLeft((s) => s.sizes[path]);
  // Gone: the page keeps its words while it leaves.
  const last = useRef(now);
  if (now) last.current = now;
  const t = now ?? last.current;
  const project = useDaemon((c) => c.state?.workspaces.find((w) => w.id === t?.workspace_id)?.name);
  const [busy, setBusy] = useState(false);
  const [confirm, confirming] = useConfirm();
  if (!t) return <EmptyState icon={<FolderIcon />} title="This folder is gone" />;
  const w = t.work;
  const merge = async () => {
    setBusy(true);
    try {
      toast((await client.req({ m: "worktree_left_merge", p: { path } })) as string, { tone: "success" });
      nav.back();
    } catch (e) {
      // It stays until it was read: it says what to do.
      confirm({ title: "Not merged", message: (e as Error).message, label: "OK", safe: true, run: () => {} });
    }
    await reload();
    setBusy(false);
  };
  const discard = () => client.req({ m: "worktree_left_discard", p: { path, ...(w && { seen: w.mark }) } }).finally(reload);
  const state = w ? stateWords(w) : "";
  return (
    <Stack>
      <SettingsGroup>
        {project && <SettingRow label={phone ? "Project" : "Workspace"} control={<Value>{project}</Value>} />}
        <SettingRow label="Last used" control={<Value>{ago(t.used_at)}</Value>} />
        {size && <SettingRow label="Size" control={<Value>{sizeWords(size)}</Value>} />}
        <SettingRow label="Folder" description={<Path>{t.path}</Path>} />
        {w && <SettingRow label="Branch" description={<span className="na-set-mono">{w.branch}</span>} />}
      </SettingsGroup>
      <SettingsGroup>
        {w && hasWork(w) && <SettingRow label={`Not in ${w.into ?? "the project"} yet`} description={[`${filesWords(w)}${w.files ? `, +${w.additions} −${w.deletions}` : ""}`, state].filter(Boolean).join(" · ")} />}
        <SettingRow label={w && nothingLost(w.only_here) ? "Empty" : "What is only here"} description={w && nothingLost(w.only_here) && !hasWork(w) ? "It can go: nothing in it would be lost." : leftWords(t).replace(/^Only here: /, "")} />
      </SettingsGroup>
      <Actions>
        {platform.kind === "desktop" && platform.openPath && !w?.gone && (
          <Button variant="soft" onClick={() => void platform.openPath!(t.path).catch(fail)}>
            Open
          </Button>
        )}
        {w && hasWork(w) && (
          <Button variant="soft" loading={busy} onClick={() => void merge()}>
            {mergeWords(w)}
          </Button>
        )}
        {w && (
          <Button
            variant="danger"
            disabled={busy}
            onClick={() =>
              nothingLost(w.only_here)
                ? void discard().then(nav.back, fail)
                : confirm({ title: `Discard “${nameOf(t)}”?`, message: discardText(w.only_here, false), label: "Discard", run: discard, then: nav.back })
            }
          >
            Discard
          </Button>
        )}
      </Actions>
      {confirming}
    </Stack>
  );
}
