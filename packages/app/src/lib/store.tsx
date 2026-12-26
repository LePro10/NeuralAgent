import { DaemonClient } from "@neuralagent/protocol";
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { setClipboardPlatform } from "./clipboard";
import { frameBatched } from "./frameBatch";
import { writingNow } from "./keyboard";
import type { Platform } from "./platform";

interface Ctx {
  client: DaemonClient;
  platform: Platform;
}

const DaemonCtx = createContext<Ctx | null>(null);

export function DaemonProvider({ client, platform, children }: Ctx & { children: ReactNode }) {
  setClipboardPlatform(platform);
  client.writing = writingNow;
  return <DaemonCtx.Provider value={{ client, platform }}>{children}</DaemonCtx.Provider>;
}

export function useClient(): DaemonClient {
  const c = useContext(DaemonCtx);
  if (!c) throw new Error("DaemonProvider missing");
  return c.client;
}

export function usePlatform(): Platform {
  const c = useContext(DaemonCtx);
  if (!c) throw new Error("DaemonProvider missing");
  return c.platform;
}

// One batched subscription per client: a burst of daemon events is one render (lib/frameBatch.ts).
const batched = new WeakMap<DaemonClient, ReturnType<typeof frameBatched>>();
function subscribeOf(client: DaemonClient) {
  let sub = batched.get(client);
  if (!sub) batched.set(client, (sub = frameBatched(client.subscribe)));
  return sub;
}

/** Selects from the synced daemon state. Selectors must return stable references. */
export function useDaemon<T>(sel: (c: DaemonClient) => T): T {
  const client = useClient();
  return useSyncExternalStore(subscribeOf(client), () => sel(client), () => sel(client));
}

/** Per-device UI state (which workspace is open, …), remembered across restarts. */
interface UiState {
  workspace: string | null;
  /** New agents in git workspaces get their own worktree. */
  worktrees: boolean;
  setWorkspace: (id: string | null) => void;
  setWorktrees: (v: boolean) => void;
  /** Claude sessions show the Claude view (true) or the terminal (false); null = never chosen, which means the Claude view (chat). */
  claudeView: boolean | null;
  setClaudeView: (v: boolean) => void;
}

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      workspace: null,
      worktrees: false,
      setWorkspace: (workspace) => set({ workspace }),
      setWorktrees: (worktrees) => set({ worktrees }),
      claudeView: null,
      setClaudeView: (claudeView) => set({ claudeView }),
    }),
    { name: "neuralagent.ui" },
  ),
);

/** The agent catalog sheet (install CLIs), opened from launchers and the dashboard. */
export const useCatalogSheet = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/** The changes sheet: a workspace, or one agent's worktree. */
export const useChanges = create<{
  target: { workspaceId: string; sessionId?: string } | null;
  show: (workspaceId: string, sessionId?: string) => void;
  close: () => void;
}>()((set) => ({
  target: null,
  show: (workspaceId, sessionId) => set({ target: { workspaceId, sessionId } }),
  close: () => set({ target: null }),
}));
