import type { Profile, Session } from "@neuralagent/protocol";
import { haptic, toast } from "@neuralagent/ui";
import { useRef, useState } from "react";
import { useClient, useDaemon, useUi } from "../../lib/store";
import { writeLast } from "./start";

/** Starts an agent in a project (in its own worktree when that is chosen) and remembers both. */
export function useStartAgent(started: (s: Session) => void) {
  const client = useClient();
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const worktrees = useUi((u) => u.worktrees);
  const [starting, setStarting] = useState<string | null>(null);
  // A second tap before the first one is on screen must not start a second agent.
  const busy = useRef(false);
  const start = async (workspaceId: string, p: Profile, key = p.id) => {
    if (busy.current) return;
    busy.current = true;
    setStarting(key);
    haptic("select");
    try {
      const own = worktrees && p.engine !== "shell" && !!workspaces?.find((w) => w.id === workspaceId)?.git;
      const s = (await client.req({ m: "session_start", p: { workspace_id: workspaceId, profile_id: p.id, ...(own ? { worktree: true } : {}) } })) as Session;
      writeLast(workspaceId, p.id);
      started(s);
    } catch (e) {
      toast((e as Error).message, { tone: "danger" });
    } finally {
      busy.current = false;
      setStarting(null);
    }
  };
  return { start, starting };
}
