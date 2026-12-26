// What changed in a workspace, or in one agent's worktree (with merge / discard for the latter).
// The Claude Code kit's ChangesList (path, status as symbol and word, line counts; a row opens its
// diff, which is fetched then) in Fluid Goo's Drawer: from the trailing edge on the desktop, where a
// diff gets the window's height, and a bottom sheet with detents on the phone. Styles: tools.css.
import type { GitChanges, GitDiff, GitFile, GitFileStatus } from "@neuralagent/protocol";
import { Answers, inOrder, toast, useLayoutMode } from "@neuralagent/ui";
import { ArrowClockwiseIcon, ArrowTriangleBranchIcon, Banner, Button, Drawer, EmptyState, Skeleton, TrashIcon, type DiffFileStatus } from "fluid-goo";
import { Dialog } from "./Dialog";
import { ChangesList, type ChangedFile, type ChangesPanelLabels } from "fluid-goo/claude-code";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useKeysAfter } from "../lib/keyboard";
import { useChanges, useClient, useDaemon } from "../lib/store";
import { useBackCloses } from "./phone/overlay";
import { windowState } from "./workspace/windowState";

/** fluid-goo gap: the kit knows four states; untracked files read as added, conflicts as modified. */
const STATUS: Record<GitFileStatus, DiffFileStatus> = { modified: "modified", added: "added", untracked: "added", deleted: "deleted", renamed: "renamed", conflicted: "modified" };

/** A file someone asked to see the changes of (Files → Changes): opened once the list is there. */
let wanted: string | null = null;
export function showFileChange(workspaceId: string, file: string) {
  wanted = file;
  useChanges.getState().show(workspaceId);
}

/** A file's diff, or why it could not be read. */
type Diff = GitDiff | { error: string };

export function ChangesSheet() {
  const { target, close } = useChanges();
  const client = useClient();
  const phone = useLayoutMode() === "phone";
  const session = useDaemon((c) => (target?.sessionId ? c.state?.sessions[target.sessionId] : undefined));
  const workspace = useDaemon((c) => c.state?.workspaces.find((w) => w.id === target?.workspaceId));
  const [changes, setChanges] = useState<GitChanges | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [diffs, setDiffs] = useState<Record<string, Diff>>({});
  const [expanded, setExpanded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const p = target ? { workspace_id: target.workspaceId, ...(target.sessionId ? { session_id: target.sessionId } : {}) } : null;
  const key = p ? `${p.workspace_id}/${target?.sessionId ?? ""}` : "";
  useBackCloses(!!target && phone, close);
  useKeysAfter(!!target);
  useBackCloses(asking, () => setAsking(false));

  /** The diffs asked for since the list was read: after a refresh the old one stands until the new one is there. */
  const fetched = useRef(new Set<string>());

  const seen = useRef("");
  const open = useRef(key);
  open.current = key;
  /** `quiet`: nobody asked, so an answer that is the same draws nothing, and none leaves what stands there. */
  const load = useCallback(async (quiet = false) => {
    if (!p) return;
    if (!quiet) setError(null);
    try {
      const c = (await client.req({ m: "git_changes", p })) as GitChanges;
      if (open.current !== key) return; // (another list was opened meanwhile)
      setError(null);
      // Numbers count as numbers, as in Files: part 2 before part 10.
      c.files.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true, sensitivity: "base" }));
      const said = JSON.stringify(c);
      if (quiet && said === seen.current) return;
      seen.current = said;
      fetched.current = new Set();
      setChanges(c);
      const asked = wanted;
      wanted = null;
      const hit = asked && c.files.find((f) => asked === f.path || asked.endsWith(`/${f.path}`));
      setExpanded((open) => (hit ? [hit.path] : open.filter((path) => c.files.some((f) => f.path === path))));
    } catch (e) {
      if (quiet || open.current !== key) return;
      seen.current = "";
      setError((e as Error).message);
      setChanges(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, key]);

  // The agents go on working under it: the list follows them.
  useEffect(() => {
    if (!key) return;
    const t = setInterval(() => windowState().focused && void load(true), 4000);
    return () => clearInterval(t);
  }, [key, load]);

  useEffect(() => {
    setChanges(null);
    setDiffs({});
    setExpanded([]);
    fetched.current = new Set();
    void load();
  }, [load]);

  // An opened file's diff is fetched once (again after a refresh).
  useEffect(() => {
    if (!p || !changes) return;
    for (const path of expanded) {
      const asked = fetched.current;
      if (asked.has(path)) continue;
      asked.add(path);
      // (What another list asked for, or this one before a refresh, comes too late.)
      const put = (d: Diff) => fetched.current === asked && setDiffs((x) => ({ ...x, [path]: d }));
      client.req({ m: "git_diff", p: { ...p, path } }).then(
        (d) => put(d as GitDiff),
        (e) => put({ error: (e as Error).message }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, key, expanded, changes]);

  const files = useMemo<ChangedFile[]>(
    () =>
      (changes?.files ?? []).map((f: GitFile) => {
        const d = diffs[f.path];
        const text = d && "text" in d ? d.text : undefined;
        return {
          path: f.path,
          status: STATUS[f.status],
          previousPath: f.from ?? undefined,
          added: f.additions,
          removed: f.deletions,
          patch: text?.trim() ? text : undefined,
          binary: text !== undefined && !text.trim(),
        };
      }),
    [changes, diffs],
  );
  const loading = expanded.some((path) => !diffs[path]);
  const failed = expanded.map((path) => diffs[path]).find((d): d is { error: string } => !!d && "error" in d);
  const truncated = expanded.some((path) => {
    const d = diffs[path];
    return !!d && "truncated" in d && d.truncated;
  });
  const labels: ChangesPanelLabels = {
    noDiff: loading ? "Loading the diff…" : (failed?.error ?? "No diff to show"),
    binary: "No text changes (a binary file or a mode change)",
    status: { added: "Added", modified: "Modified", deleted: "Deleted", renamed: "Renamed" },
  };

  const wt = session?.worktree;
  const base = workspace?.git?.branch ?? "the workspace";
  const merge = async () => {
    if (!session) return;
    setBusy(true);
    try {
      const msg = (await client.req({ m: "worktree_merge", p: { session_id: session.id } })) as string;
      toast(msg, { tone: "success" });
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const discard = async () => {
    if (!session) return;
    await client.req({ m: "worktree_discard", p: { session_id: session.id } }).catch((e) => toast((e as Error).message, { tone: "danger" }));
    close();
  };

  const branch = changes && (
    <div className="na-changes__branch">
      <ArrowTriangleBranchIcon size={15} aria-hidden />
      <span className="na-changes__name">{wt ? wt.branch : changes.branch}</span>
      <span className="na-changes__where">
        {wt
          ? `from ${base} at ${wt.base.slice(0, 7)}`
          : changes.ahead > 0 || changes.behind > 0
            ? `${changes.ahead} ahead · ${changes.behind} behind`
            : "nothing to push or pull"}
      </span>
    </div>
  );

  const body = (
    <div className="na-changes">
      <div className="na-changes__top">
        {branch ?? <span />}
        <Button variant="ghost" size={phone ? "md" : "sm"} leadingIcon={<ArrowClockwiseIcon />} aria-label="Refresh" title="Refresh" onClick={() => void load()} />
      </div>
      {error && (
        <Banner tone="danger" size="sm">
          {error}
        </Banner>
      )}
      {!changes && !error && <Skeleton lines={5} label="Loading the changes" />}
      {changes && changes.files.length === 0 && (
        <EmptyState size="sm" icon={<ArrowTriangleBranchIcon />} title="No changes" description={wt ? "The agent has not changed anything yet." : "The working tree is clean."} />
      )}
      {changes && changes.files.length > 0 && (
        <ChangesList files={files} expanded={expanded} onExpandedChange={setExpanded} labels={labels} diffMaxHeight={phone ? 420 : 560} autoFocus={!phone && !!target} />
      )}
      {truncated && <p className="na-changes__note">A diff is too long to show completely.</p>}
    </div>
  );

  const footer = wt ? (
    <div className="na-changes__footer">
      <p className="na-changes__note">Merging commits the agent's work, merges it into {base} and closes the agent.</p>
      <div className="na-changes__actions">
        <Answers
          yes={
            <Button variant="primary" size={phone ? "lg" : "md"} loading={busy} onClick={() => void merge()} className="na-changes__merge">
              Merge into {base}
            </Button>
          }
          out={
            <Button variant="soft" size={phone ? "lg" : "md"} leadingIcon={<TrashIcon />} onClick={() => setAsking(true)}>
              Discard
            </Button>
          }
        />
      </div>
    </div>
  ) : undefined;

  const title = wt ? (session?.title ?? "Agent") : (workspace?.name ?? "Workspace");
  return (
    <>
      <Drawer
        open={!!target}
        onOpenChange={(o) => !o && close()}
        title="Changes"
        description={title}
        footer={footer}
        {...(phone ? { side: "bottom" as const, detents: ["medium", "large"] } : { side: "right" as const, size: "lg" as const })}
        className="na-changes-sheet na-reading-drawer"
      >
        {body}
      </Drawer>
      <Dialog
        open={asking}
        onOpenChange={setAsking}
        size="sm"
        title="Discard this worktree?"
        description={`Everything ${session?.title ?? "the agent"} changed on ${wt?.branch ?? "its branch"} is deleted and the agent closes.`}
        actions={inOrder({ label: "Discard", variant: "destructive", onClick: discard }, { label: "Cancel" })}
      />
    </>
  );
}
