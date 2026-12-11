import { applyCv, emptyConversation, fromAttach, prepend, sortTasks, type Conversation, type CvTask } from "@neuralagent/protocol";
import type { CvHistoryResult } from "@neuralagent/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useClient } from "../../lib/store";

/**
 * The last conversation seen per session (newest last): a chat built again (a tab or workspace
 * mounted again, the phone opening an agent again) starts from it instead of from nothing, so its
 * transcript, model and mode ("Bypass permissions") do not pop in once the daemon answers (R19).
 * The daemon's reset replaces it a moment later.
 */
const lastSeen = new Map<string, Conversation>();
const LAST_SEEN_MAX = 24;
function remember(key: string, conv: Conversation) {
  lastSeen.delete(key);
  lastSeen.set(key, conv);
  if (lastSeen.size > LAST_SEEN_MAX) lastSeen.delete(lastSeen.keys().next().value!);
}

/**
 * The conversation of a Claude session, live from the daemon (reconnects included). With
 * `agent`, one subagent's own transcript instead (`CvTask.id`); an older daemon simply answers
 * with nothing for it. `skip`: attach nothing yet (a subagent whose id is not known yet).
 */
export function useConversation(sid: string, startedAt: number, opts?: { agent?: string; skip?: boolean }) {
  const client = useClient();
  const agent = opts?.agent;
  const skip = !!opts?.skip;
  const key = `${sid}|${startedAt}|${agent ?? ""}`;
  const [conv, setConv] = useState<Conversation>(() => (!skip && lastSeen.get(key)) || emptyConversation());
  const [loadingOlder, setLoadingOlder] = useState(false);
  const convRef = useRef(conv);
  convRef.current = conv;

  useEffect(() => {
    // The same object as the first state on a mount, so React skips this render.
    setConv((!skip && lastSeen.get(key)) || emptyConversation());
    if (skip) return;
    return client.attachCv(
      sid,
      {
        reset: (r) => setConv(fromAttach(r)),
        event: (ev) => setConv((c) => applyCv(c, ev)),
      },
      agent ? { agent } : undefined,
    );
  }, [client, sid, startedAt, agent, skip, key]);
  useEffect(() => {
    if (!skip && conv.ready) remember(key, conv);
  }, [key, skip, conv]);

  const loadOlder = useCallback(async () => {
    const c = convRef.current;
    const first = c.messages[0];
    if (!first || !c.more || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const r = await client.req<CvHistoryResult>({ m: "cv_history", p: { sid, before: first.i, ...(agent ? { agent } : {}) } });
      setConv((cur) => prepend(cur, r.messages, r.more));
    } catch {
      // try again on the next scroll
    } finally {
      setLoadingOlder(false);
    }
  }, [client, sid, agent, loadingOlder]);

  return { conv, loadOlder, loadingOlder };
}

/** Running count and the sorted list of a conversation's background tasks. */
export interface Tasks {
  /** Running first, newest first. */
  list: CvTask[];
  running: number;
  /** Subagents only (cards in the transcript). */
  agents: CvTask[];
}

/** Derives the task list (pure, memoised on the array identity). */
export function useTaskList(tasks: CvTask[], runningHint?: number): Tasks {
  return useMemo(() => {
    const list = sortTasks(tasks);
    const counted = list.filter((t) => t.status === "running").length;
    return { list, running: Math.max(counted, list.length ? counted : (runningHint ?? 0)), agents: list.filter((t) => t.kind === "agent") };
  }, [tasks, runningHint]);
}
