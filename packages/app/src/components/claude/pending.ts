/**
 * A message the owner just sent, shown at once while the CLI has not written it into its
 * transcript yet (that takes a second or two with a real CLI, forever with an agent that is not
 * Claude Code). It stands at the end of the conversation as the owner's message with a working
 * line under it; once the transcript has a newer prompt it is gone (matched by the transcript's
 * newest prompt id, not by text: pasted text and image paths come back rewritten). If nothing
 * comes, the chat says why and offers the terminal instead of a silent blank.
 */
import type { CvMessage, CvMeta } from "@neuralagent/protocol";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface Pending {
  id: string;
  text: string;
  at: number;
  /** The transcript's newest prompt when this was sent: a newer one means the CLI took it. */
  after: string | null;
  /** Shown as the owner's message (a plain prompt or a command that starts a turn). */
  show: boolean;
}

/** No conversation file this long after a send: say so (a real CLI writes one within ~2 s). */
export const NO_FILE_AFTER = 8000;
/** The CLI has a conversation but did not take the message this long after it was sent. */
export const SLOW_AFTER = 15000;

/** Why the chat is still waiting: no transcript at all (not Claude Code?), or the CLI is slow to take it. */
export type Stall = "no-transcript" | "slow" | null;

/** Kinds of user messages that are something the owner sent (not output, summaries, notices). */
const SENT_KINDS = new Set([undefined, null, "", "prompt", "command", "shell"]);

/** Id of the newest message the owner sent, as the transcript has it. */
export function newestPrompt(messages: readonly CvMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.role === "user" && SENT_KINDS.has(m.kind)) return m.id || String(m.i);
  }
  return null;
}

/** The CLI has the message: a newer prompt in the transcript, or it sits in the CLI's queue. */
export function taken(p: Pending, messages: readonly CvMessage[], meta: Pick<CvMeta, "queued">): boolean {
  const newest = newestPrompt(messages);
  if (newest !== null && newest !== p.after) return true;
  return (meta.queued ?? []).some((q) => q.text.trim() === p.text.trim());
}

export function stallOf(p: Pending, now: number, meta: Pick<CvMeta, "transcript">): Stall {
  const waited = now - p.at;
  if (!meta.transcript && waited >= NO_FILE_AFTER) return "no-transcript";
  if (waited >= SLOW_AFTER) return "slow";
  return null;
}

/** The owner's message as the transcript will show it, until the real one arrives. */
export function pendingMessage(p: Pending): CvMessage {
  return { i: Number.MAX_SAFE_INTEGER, id: p.id, role: "user", ts: p.at, kind: "pending", blocks: [{ k: "text", text: p.text }] };
}

/**
 * The transcript's own prompt takes over the waiting one: another id, the same message. Its turn keeps the key it was
 * drawn with, else everything in it is built anew and "Thinking" goes out and comes up again.
 */
const drawnAs = new Map<string, string>();
export const keyOf = (promptId: string): string => drawnAs.get(promptId) ?? promptId;
export function takeOver(p: Pending, messages: readonly CvMessage[]): void {
  const id = newestPrompt(messages);
  if (!p.show || id === null || id === p.after || drawnAs.has(id)) return;
  if (drawnAs.size > 200) drawnAs.delete(drawnAs.keys().next().value!);
  drawnAs.set(id, p.id);
}

/** Per session, so a pane that remounts (tab switch) keeps what is on its way. */
const store = new Map<string, Pending>();
let seq = 1;

export interface PendingPrompt {
  /** The conversation with the waiting message at its end. */
  messages: CvMessage[];
  pending: Pending | null;
  stall: Stall;
  /** A message went to the CLI. `show`: draw it as the owner's message. Returns how to take it back (it was refused). */
  add: (text: string, show: boolean) => () => void;
}

export function usePendingPrompt(sid: string, messages: CvMessage[], meta: CvMeta, alive: boolean): PendingPrompt {
  const [pending, setPending] = useState<Pending | null>(() => store.get(sid) ?? null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => setPending(store.get(sid) ?? null), [sid]);

  const set = useCallback(
    (p: Pending | null) => {
      if (p) store.set(sid, p);
      else store.delete(sid);
      setPending(p);
    },
    [sid],
  );
  const newest = useRef(messages);
  newest.current = messages;
  const add = useCallback(
    (text: string, show: boolean) => {
      const at = Date.now();
      setNow(at);
      const id = `local:${seq++}`;
      set({ id, text: text.trim(), at, after: newestPrompt(newest.current), show });
      return () => store.get(sid)?.id === id && set(null);
    },
    [set, sid],
  );

  const done = !!pending && (!alive || taken(pending, messages, meta));
  // (In the very render that swaps the two.)
  if (done) takeOver(pending, messages);
  useEffect(() => {
    if (done) set(null);
  }, [done, set]);

  // Wake up when the next notice is due.
  useEffect(() => {
    if (!pending || done) return;
    const left = [NO_FILE_AFTER, SLOW_AFTER].map((ms) => pending.at + ms - Date.now()).filter((ms) => ms > 0);
    if (!left.length) return;
    const t = setTimeout(() => setNow(Date.now()), Math.min(...left) + 50);
    return () => clearTimeout(t);
  }, [pending, done, now]);

  const live = pending && !done ? pending : null;
  const shown = useMemo(() => (live?.show ? [...messages, pendingMessage(live)] : messages), [messages, live]);
  return { messages: shown, pending: live, stall: live ? stallOf(live, now, meta) : null, add };
}
