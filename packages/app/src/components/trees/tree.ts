// An agent's own folder (its git worktree) at the end of its work: what is in it, and the three
// answers to it (Merge, Keep, Discard). The questions themselves: TreeQuestions.tsx.
import type { DaemonClient, Session, WorktreeWork } from "@neuralagent/protocol";
import { RequestError } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { useClient, useDaemon } from "../../lib/store";
import { goesOn, hasWork, isFinished, nothingLost } from "../../lib/treeWords";
import { windowState } from "../workspace/windowState";
import { useWallShown } from "../workspace/wallShown";

export type TreeAsk =
  /** It is being closed and has work in its folder. `close`: how it is closed where that was asked. */
  | { kind: "close"; session: Session; work: WorktreeWork; close: () => unknown }
  /** `work`: null when the service cannot say what is in it. `again`: it changed after the first yes. */
  | { kind: "discard"; session: Session; work: WorktreeWork | null; done?: () => unknown; again?: boolean }
  /** Why it was not merged. `conflict`: the agent itself can solve it. */
  | { kind: "problem"; session: Session; into?: string; message: string; conflict: boolean };

export const useTreeAsk = create<{ ask: TreeAsk | null; set: (ask: TreeAsk | null) => void }>()((set) => ({ ask: null, set: (ask) => set({ ask }) }));

/** "Keep", per agent: the state of its folder it was said about. Another state is a new question. */
const KEPT = "neuralagent.trees.kept";
const readKept = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};
const useKept = create<{ kept: Record<string, string>; keep: (sid: string, mark: string) => void }>()((set, get) => ({
  kept: readKept(),
  keep: (sid, mark) => {
    const kept = Object.fromEntries([...Object.entries(get().kept).filter(([id]) => id !== sid).slice(-100), [sid, mark]]);
    set({ kept });
    try {
      localStorage.setItem(KEPT, JSON.stringify(kept));
    } catch {
      // Private window: until it is closed.
    }
  },
}));

/** What the folder of a finished agent has in it; null while it works, when there is nothing, or after "Keep". */
export function useTreeWork(session: Session | undefined): WorktreeWork | null {
  const client = useClient();
  const shown = useWallShown();
  const [work, setWork] = useState<{ sid: string; w: WorktreeWork } | null>(null);
  const sid = session?.id;
  const over = !!session?.worktree && isFinished(session.status, session.alive);
  const since = session?.status_since;
  const kept = useKept((k) => (sid ? k.kept[sid] : undefined));
  useEffect(() => {
    if (!sid || !over) return setWork(null);
    if (!shown) return;
    let on = true;
    const look = () =>
      client.req({ m: "worktree_work", p: { session_id: sid } }).then(
        (w) => on && setWork((old) => (old?.sid === sid && old.w.mark === (w as WorktreeWork).mark ? old : { sid, w: w as WorktreeWork })),
        // An older service does not know the question, and a broken folder has no answer: the agent is as it was.
        () => on && setWork(null),
      );
    void look();
    // Somebody may commit or merge by hand meanwhile.
    const t = setInterval(() => windowState().focused && void look(), 15_000);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [client, sid, over, since, shown]);
  return over && work?.sid === sid && hasWork(work!.w) && work!.w.mark !== kept ? work!.w : null;
}

/** What is in its folder now; null when the service cannot say (an older one, a broken folder). */
export const lookAt = (client: DaemonClient, sid: string) =>
  client.req({ m: "worktree_work", p: { session_id: sid } }).then(
    (w) => w as WorktreeWork,
    () => null,
  );

let last: Promise<unknown> = Promise.resolve();
/** Merges of this window take turns: two at once in one repository meet each other's locks. */
export const mergeInTurn = (client: DaemonClient, sid: string): Promise<string> => {
  const mine = last.then(() => client.req({ m: "worktree_merge", p: { session_id: sid } })) as Promise<string>;
  last = mine.catch(() => {});
  return mine;
};

export function useTreeAnswers() {
  const client = useClient();
  const ask = useTreeAsk((s) => s.set);
  const keep = useKept((k) => k.keep);

  const merge = async (session: Session, into?: string): Promise<boolean> => {
    try {
      toast(await mergeInTurn(client, session.id), { tone: "success" });
      return true;
    } catch (e) {
      ask({ kind: "problem", session, into, message: (e as Error).message, conflict: e instanceof RequestError && e.code === "conflict" });
      return false;
    }
  };
  const newest = (session: Session) => client.state?.sessions[session.id] ?? session;
  /**
   * After the yes; false when it is asked again. Of a finished agent only what was shown goes. One that
   * goes on writes all the time: there the question said "everything".
   */
  const discardNow = async (session: Session, work: WorktreeWork | null, done?: () => unknown): Promise<boolean> => {
    const seen = work && !goesOn(session) ? work.mark : undefined;
    try {
      await client.req({ m: "worktree_discard", p: { session_id: session.id, ...(seen && { seen }) } });
      return true;
    } catch (e) {
      const w = seen ? await lookAt(client, session.id) : null;
      if (!w || w.mark === seen) throw e;
      ask({ kind: "discard", session: newest(session), work: w, done, again: true });
      return false;
    }
  };
  /** Asks once more only when something would be lost. */
  const discard = async (session: Session, work: WorktreeWork | null, done?: () => unknown) => {
    const now = newest(session);
    if (!work || goesOn(now) || !nothingLost(work.only_here)) return ask({ kind: "discard", session: now, work, done });
    try {
      if (!(await discardNow(now, work, done))) return;
      ask(null);
      await done?.();
    } catch (e) {
      toast((e as Error).message, { tone: "danger" });
    }
  };
  return { merge, discard, discardNow, keep: (session: Session, work: WorktreeWork) => keep(session.id, work.mark) };
}

/** So long a close waits for what is in the folder. After that it goes on as ever: the service keeps every folder with work in it. */
const CLOSE_WAIT_MS = 1500;
/** Those being looked at: a second press on Close is the same press. */
const looking = new Set<string>();

/**
 * Closing an agent: with work in its own folder it is asked what becomes of that, otherwise `plain` goes on as ever.
 * `close` closes it for good, wherever that was asked.
 */
export function useCloseAsk() {
  const client = useClient();
  const ask = useTreeAsk((s) => s.set);
  const git = useDaemon((c) => c.status === "open");
  return async (session: Session | undefined, close: () => unknown, plain: () => unknown) => {
    if (session?.worktree && git) {
      if (looking.has(session.id)) return;
      looking.add(session.id);
      const w = await Promise.race([lookAt(client, session.id), new Promise<null>((r) => setTimeout(r, CLOSE_WAIT_MS, null))]);
      looking.delete(session.id);
      if (w && (hasWork(w) || !nothingLost(w.only_here))) return ask({ kind: "close", session, work: w, close });
    }
    plain();
  };
}
