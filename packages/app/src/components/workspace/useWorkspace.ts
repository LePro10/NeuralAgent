// The workspace's data and everything you can do to it, apart from how it looks (WorkspaceView,
// WorkspaceBar, Pane). Edits are pure functions of lib/layout.ts, saved with `layout_set`; the
// daemon echoes the layout to every device. Pane actions are stable per pane (memoised panes do
// not re-render when a neighbour changes) and always act on the newest layout.
import { toast } from "@neuralagent/ui";
import type { PaneContent, Profile, Session, SplitDir, Tab, WorkspaceLayout } from "@neuralagent/protocol";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  MAX_PANES,
  activeTab,
  arrange as arrangeTab,
  evenOut as evenOutTab,
  freeTabTitle,
  inUse,
  movePane,
  newTab,
  panes,
  placeAgent,
  removePane,
  setContent,
  setSizes,
  splitDirFor,
  splitPane,
  splitThatFits,
  updateTab,
  usePane,
  withoutTab,
  type DropEdge,
} from "../../lib/layout";
import { useClient, useDaemon } from "../../lib/store";
import { questionGone } from "../../lib/keyboard";
import { useWorktreeStart } from "../../lib/worktree";
import { useCloseAsk } from "../trees/tree";
import { wallAtRest } from "./wallMotion";
import { pickSessions, type Sessions } from "./wsSessions";
import { useWsUi } from "./wsUi";

export interface PaneActions {
  focus: () => void;
  split: (dir: SplitDir) => void;
  /** Closes the pane; asks first when its agent still runs. */
  close: () => void;
  zoom: () => void;
  setContent: (content: PaneContent) => void;
  /** Shows `url` in the tab's browser pane, or opens one beside this pane. */
  preview: (url: string) => void;
  /** This pane was dropped on `target`: swap on its middle, move beside it on an edge. */
  moveTo: (target: string, edge: DropEdge) => void;
  /** Starts an agent in this (empty) pane. */
  start: (profile: Profile, prompt?: string) => Promise<void>;
}

/** What waits for an answer in a dialog: closing a pane or a tab with running agents, renaming a tab, what a new tab starts with. */
export type Ask =
  | { kind: "new-tab" }
  | { kind: "close-pane"; tabId: string; paneId: string; title: string }
  | { kind: "close-tab"; tab: Tab; live: number }
  | { kind: "rename-tab"; tab: Tab };

/** What a new tab starts with: an agent (started at once, D99), a pane's content (files, a preview), or the launcher. */
export type TabStart = { profile: Profile } | { content: PaneContent } | null;

export const sessionsOf = (t: Tab): string[] => panes(t.root).flatMap((p) => (p.content.kind === "terminal" ? [p.content.session] : []));

/** The sessions of one workspace; a new object only when one of them changes (wsSessions.ts). */
export function useWorkspaceSessions(workspaceId: string): Sessions | undefined {
  const last = useRef<Sessions | undefined>(undefined);
  return useDaemon((c) => (last.current = pickSessions(c.state?.sessions, workspaceId, last.current)));
}

export function useWorkspace(workspaceId: string, box: { current: HTMLElement | null }) {
  const client = useClient();
  const layout = useDaemon((c) => c.state?.layouts[workspaceId]);
  const sessions = useWorkspaceSessions(workspaceId);
  const wsPath = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId)?.path);
  const worktree = useWorktreeStart(workspaceId);
  const askClose = useCloseAsk();
  const tab = layout ? activeTab(layout) : undefined;
  const [ask, setAsk] = useState<Ask | null>(null);

  // The newest values for callbacks that outlive a render (pane actions, keys, menus).
  const now = useRef({ layout, sessions, wsPath, worktree, askClose });
  now.current = { layout, sessions, wsPath, worktree, askClose };

  const save = useCallback(
    (l: WorkspaceLayout) => client.req({ m: "layout_set", p: { workspace_id: workspaceId, layout: l } }).then(() => {}, (e: Error) => toast.error(e.message)),
    [client, workspaceId],
  );
  /** Edits one tab (default: the one in front) of the newest layout. */
  const edit = useCallback(
    (f: (t: Tab) => Tab, tabId?: string) => {
      const l = now.current.layout;
      const t = l && (tabId ? l.tabs.find((x) => x.id === tabId) : activeTab(l));
      if (l && t) return save(updateTab(l, t.id, f));
      return Promise.resolve();
    },
    [save],
  );
  const aspect = () => {
    const el = box.current;
    return el && el.clientHeight > 0 ? el.clientWidth / el.clientHeight : 16 / 10;
  };

  const liveIn = (paneId: string, l = now.current.layout): Session | undefined => {
    for (const t of l?.tabs ?? []) {
      const p = panes(t.root).find((x) => x.id === paneId);
      if (p?.content.kind === "terminal") return now.current.sessions?.[p.content.session];
    }
    return undefined;
  };
  const tabOfPane = (paneId: string) => now.current.layout?.tabs.find((t) => panes(t.root).some((p) => p.id === paneId));

  const closeNow = useCallback(
    async (paneId: string) => {
      const l = now.current.layout;
      const t = tabOfPane(paneId);
      if (!l || !t) return;
      const pane = panes(t.root).find((p) => p.id === paneId);
      // The last empty pane of a tab closes the tab (when there is another one), as a browser does.
      if (panes(t.root).length === 1 && pane?.content.kind === "empty" && l.tabs.length > 1) {
        await save(withoutTab(l, t.id));
        return;
      }
      await save(updateTab(l, t.id, (x) => removePane(x, paneId)));
      // Its last picture goes with the frame; the agent ends when that is gone.
      await wallAtRest();
      if (pane?.content.kind === "terminal") await client.req({ m: "session_close", p: { id: pane.content.session } }).catch(() => {});
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [client, save],
  );

  const startIn = useCallback(
    async (paneId: string | undefined, p: Profile, prompt?: string) => {
      const ui = useWsUi.getState();
      if (paneId) ui.setPending(paneId, p.name);
      try {
        const text = prompt?.trim();
        await client.req({
          m: "session_start",
          p: { workspace_id: workspaceId, profile_id: p.id, ...(paneId && { pane_id: paneId }), ...(text && { prompt: text }), ...now.current.worktree(p.engine) },
        });
        // "Starting" stays until the agent stands in the pane (Pane.tsx).
      } catch (e) {
        toast.error((e as Error).message);
        if (paneId) ui.setPending(paneId, null);
      }
    },
    [client, workspaceId],
  );

  // Stable per pane: the same object for as long as the workspace is open.
  const cache = useRef(new Map<string, PaneActions>());
  const actionsFor = useCallback(
    (paneId: string): PaneActions => {
      let a = cache.current.get(paneId);
      if (a) return a;
      const inMine = (f: (t: Tab) => Tab) => {
        const t = tabOfPane(paneId);
        return t ? edit(f, t.id) : Promise.resolve();
      };
      a = {
        focus: () => {
          const l = now.current.layout;
          const t = tabOfPane(paneId);
          if (!l || !t || (l.active_tab === t.id && t.focused === paneId && inUse(t) === paneId)) return;
          void save({ ...updateTab(l, t.id, (x) => usePane(x, paneId)), active_tab: t.id });
        },
        split: (dir) => {
          const t = tabOfPane(paneId);
          if (!t) return;
          const fits = splitThatFits(t, paneId, dir, box.current?.clientWidth ?? 0, box.current?.clientHeight ?? 0);
          if (fits) void inMine((x) => splitPane(x, paneId, fits));
          else toast(panes(t.root).length >= MAX_PANES ? `A tab holds ${MAX_PANES} panes` : "No room to split this pane");
        },
        zoom: () => void inMine((x) => ({ ...x, zoomed: x.zoomed === paneId || panes(x.root).length === 1 ? undefined : paneId, focused: paneId })),
        close: () => {
          const s = liveIn(paneId);
          const plain = () => {
            const t = tabOfPane(paneId);
            if (s?.alive && t) setAsk({ kind: "close-pane", tabId: t.id, paneId, title: s.title });
            else void closeNow(paneId);
          };
          void now.current.askClose(s, () => closeNow(paneId), plain);
        },
        setContent: (content) => void inMine((x) => setContent(x, paneId, content)),
        preview: (url) =>
          void inMine((x) => {
            const browser = panes(x.root).find((p) => p.content.kind === "browser");
            if (browser) return { ...setContent(x, browser.id, { kind: "browser", url }), zoomed: undefined };
            return splitPane(x, paneId, "row", { kind: "browser", url });
          }),
        moveTo: (target, edge) => void inMine((x) => movePane(x, paneId, target, edge)),
        start: (p, prompt) => startIn(paneId, p, prompt),
      };
      cache.current.set(paneId, a);
      return a;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [edit, save, closeNow, startIn],
  );

  const focusedActions = () => {
    const t = now.current.layout && activeTab(now.current.layout);
    return t ? actionsFor(inUse(t)) : null;
  };

  const ops = useMemo(
    () => ({
      selectTab: (id: string) => {
        const l = now.current.layout;
        if (l && l.active_tab !== id) void save({ ...l, active_tab: id });
      },
      stepTab: (by: number) => {
        const l = now.current.layout;
        if (!l || l.tabs.length < 2) return;
        const i = l.tabs.findIndex((t) => t.id === l.active_tab);
        void save({ ...l, active_tab: l.tabs[(i + by + l.tabs.length) % l.tabs.length]!.id });
      },
      /** ⌘T, "+": asks what the new tab starts with (NewTab.tsx). */
      addTab: () => setAsk({ kind: "new-tab" }),
      /** A new tab in front, named after what it starts with; an agent starts in it at once. */
      openTab: async (start: TabStart) => {
        const l = now.current.layout;
        if (!l) return;
        const title = start && "profile" in start ? start.profile.name : start?.content.kind === "files" ? "Files" : start?.content.kind === "browser" ? "Preview" : freeTabTitle(l);
        const base = newTab(title);
        const t = start && "content" in start && base.root.type === "pane" ? { ...base, root: { ...base.root, content: start.content } } : base;
        if (start && "profile" in start) useWsUi.getState().setPending(t.focused, start.profile.name);
        await save({ tabs: [...l.tabs, t], active_tab: t.id });
        if (start && "profile" in start) await startIn(t.focused, start.profile);
      },
      closeTab: (t: Tab) => {
        const live = sessionsOf(t).filter((s) => now.current.sessions?.[s]?.alive).length;
        if (live > 0) setAsk({ kind: "close-tab", tab: t, live });
        else void closeTabNow(t);
      },
      renameTab: (t: Tab) => setAsk({ kind: "rename-tab", tab: t }),
      setTabTitle: (tabId: string, title: string) => edit((t) => ({ ...t, title }), tabId),
      split: (dir: SplitDir) => focusedActions()?.split(dir),
      evenOut: () => void edit(evenOutTab),
      arrange: (n: number) => void edit((t) => arrangeTab(t, n)),
      /** The Files pane, as it stands or at `to` (a link in a chat). */
      openFiles: (to?: { path: string; file?: string }) => {
        const path = to?.path ?? now.current.wsPath;
        if (!path) return;
        void edit((t) => {
          const all = panes(t.root);
          const have = all.find((p) => p.content.kind === "files");
          const content: PaneContent = { kind: "files", path, ...(to?.file ? { file: to.file } : {}) };
          if (have) return { ...(to ? setContent(t, have.id, content) : t), focused: have.id, zoomed: undefined };
          const at = all.find((p) => p.id === inUse(t)) ?? all[0]!;
          if (at.content.kind === "empty") return { ...setContent(t, at.id, content), focused: at.id, zoomed: undefined };
          const next = splitPane(t, at.id, splitDirFor(t, at.id, aspect()), content);
          return { ...next, zoomed: undefined };
        });
      },
      /** "New agent" from the toolbar: where it makes sense (lib/layout.ts `placeAgent`), then start it there. */
      startAgent: async (p: Profile) => {
        const l = now.current.layout;
        if (!l) return startIn(undefined, p);
        const { layout: next, paneId } = placeAgent(l, aspect());
        useWsUi.getState().setPending(paneId, p.name);
        await save(next);
        await startIn(paneId, p);
      },
      /** ⌘N: an empty pane with the launcher where the agent would go, focused (Enter starts the default). */
      newAgentPane: () => {
        const l = now.current.layout;
        if (!l) return;
        const { layout: next } = placeAgent(l, aspect());
        void save(next);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [save, edit, startIn, actionsFor],
  );

  async function closeTabNow(t: Tab) {
    const l = now.current.layout;
    // (As it is now: an agent may have been started in it from the phone while the question stood.)
    const cur = l?.tabs.find((x) => x.id === t.id);
    if (!l || !cur) return;
    await save(withoutTab(l, t.id));
    for (const s of sessionsOf(cur)) await client.req({ m: "session_close", p: { id: s } }).catch(() => {});
  }

  /** The answer to the open dialog. */
  const answer = async () => {
    if (!ask) return;
    await questionGone();
    if (ask.kind === "close-pane") await closeNow(ask.paneId);
    if (ask.kind === "close-tab") await closeTabNow(ask.tab);
  };

  const onSizes = useCallback((splitId: string, sizes: number[]) => void edit((t) => setSizes(t, splitId, sizes)), [edit]);

  return { client, layout, tab, sessions, wsPath, actionsFor, onSizes, ops, ask, setAsk, answer, closeNow };
}

export type WorkspaceApi = ReturnType<typeof useWorkspace>;
