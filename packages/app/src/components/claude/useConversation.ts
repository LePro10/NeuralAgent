import { sortTasks, type CvTask } from "@neuralagent/protocol";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useClient } from "../../lib/store";
import { conversationOf, NOTHING, type Live, type LiveConversation } from "./conversationStore";

const noop = () => () => {};

/**
 * The conversation of a Claude session, live from the daemon (reconnects included). With
 * `agent`, one subagent's own transcript instead (`CvTask.id`); an older daemon simply answers
 * with nothing for it. `skip`: attach nothing yet (a subagent whose id is not known yet).
 * `keep`: the first message this view shows while its reader is further up (null: it follows the end).
 * `paused`: nobody sees this view: it stays as it is until somebody does (conversationStore.ts).
 */
export function useConversation(sid: string, startedAt: number, opts?: { agent?: string; skip?: boolean; paused?: boolean }): Live & { loadOlder: () => void; keep: (from: number | null) => void } {
  const client = useClient();
  const agent = opts?.agent;
  const skip = !!opts?.skip;
  const live = useMemo(() => (skip ? null : conversationOf(client, sid, startedAt, agent)), [client, sid, startedAt, agent, skip]);
  useEffect(() => live?.mount(), [live]);

  const shown = useRef<{ of: LiveConversation | null; at: Live }>({ of: null, at: NOTHING });
  // A chat that has shown nothing yet does not pause: it would come back empty.
  const paused = !!opts?.paused && shown.current.of === live && shown.current.at.conv.ready;
  const held = shown.current.at;
  const now = useSyncExternalStore(paused || !live ? noop : live.subscribe, paused ? () => held : (live?.get ?? (() => NOTHING)));
  shown.current = { of: live, at: now };

  const loadOlder = useCallback(() => void live?.loadOlder(), [live]);
  const view = useRef({}).current;
  const keep = useCallback((from: number | null) => live?.keep(view, from), [live, view]);
  useEffect(() => () => live?.keep(view, null), [live, view]);
  return { ...now, loadOlder, keep };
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
