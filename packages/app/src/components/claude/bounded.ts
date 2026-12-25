/**
 * How much of a conversation the client keeps (pure; tested in `lib/cvBounded.test.ts`).
 *
 * A session that runs for days writes thousands of messages. Kept all of them, every live message
 * cost more the longer the app was open. So the client holds the newest few hundred; older ones
 * leave memory and come back from the daemon (`cv_history`) when the reader scrolls up, exactly like
 * those from before the app was opened.
 *
 * What still needs the part that left is small and kept apart (`Past`): the owner's prompts (the
 * rewind list, the prompt over a long running turn, its clock) and the lines each edit changed.
 */
import type { Conversation, CvMessage } from "@neuralagent/protocol";
import { isResultOnly, NOTICE_KINDS, startsPiece } from "./entries.ts";
import { changeRows, diffStat, inputOf, isEdit, str, type Res, type Use } from "./toolText.ts";

/** Trimmed once there are more than this many messages… */
export const MAX_MESSAGES = 300;
/** …down to about this many (cut where a new piece starts, so nothing on screen changes). */
export const KEEP_MESSAGES = 180;
/** One unbroken run of tool calls has no such place: it is cut anyway at this length. */
const HARD_MAX = 900;
/** A reader further up keeps everything from their place on, up to this many messages (days in a tab nobody visits). */
const MAX_HELD = 5000;
/** A prompt list and edits this long are more than the CLI's own rewind list shows. */
const MAX_PROMPTS = 500;
const MAX_EDITS = 5000;

/** One file change that left memory. */
export interface PastEdit {
  /** Position of its message (`CvMessage.i`). */
  i: number;
  path: string;
  added: number;
  removed: number;
}

export interface Past {
  /** The owner's prompts, oldest first. */
  prompts: readonly CvMessage[];
  edits: readonly PastEdit[];
}

export const NO_PAST: Past = { prompts: [], edits: [] };

/** A message the owner sent (not output, results or notices). */
const isPrompt = (m: CvMessage) => m.role === "user" && !isResultOnly(m) && !NOTICE_KINDS.has(m.kind ?? "");

/** The change of one edit call; null without a path, or when it failed. */
export function editOf(use: Use, res: Res | undefined): { path: string; added: number; removed: number } | null {
  const path = str(inputOf(use).file_path ?? inputOf(use).notebook_path);
  if (!path || res?.is_error) return null;
  const key = res ?? use;
  let stat = stats.get(key);
  if (!stat) stats.set(key, (stat = diffStat(changeRows(use, res) ?? [])));
  return { path, added: stat.add, removed: stat.del };
}
/** Counting a diff's lines again for every row that asks is what made the rewind list slow. */
const stats = new WeakMap<object, { add: number; del: number }>();

function pastOf(gone: readonly CvMessage[], past: Past): Past {
  const prompts = [...past.prompts];
  const edits = [...past.edits];
  const res = new Map<string, Res>();
  for (const m of gone) for (const b of m.blocks) if (b.k === "tool_result") res.set(b.tool_use_id, b);
  for (const m of gone) {
    if (isPrompt(m)) prompts.push(m);
    if (m.role !== "assistant") continue;
    for (const b of m.blocks) {
      const e = b.k === "tool_use" && isEdit(b.name) ? editOf(b, res.get(b.id)) : null;
      if (e) edits.push({ i: m.i, ...e });
    }
  }
  return { prompts: prompts.slice(-MAX_PROMPTS), edits: edits.slice(-MAX_EDITS) };
}

/** Where to cut `messages`, at most at `want`: the nearest message that starts a piece; 0 for none. */
function cutAt(messages: readonly CvMessage[], want: number): number {
  for (let i = want; i > 0; i--) if (isPrompt(messages[i]!) || startsPiece(messages[i]!)) return i;
  return messages.length > HARD_MAX ? want : 0;
}

/** The first message (`CvMessage.i`) that is on screen for someone further up, and that is drawn at the end. */
export interface Floors {
  read: number;
  drawn: number;
}

/**
 * `c` without the messages nobody needs. From the reader's place on everything stays. So does what a
 * view at the end draws: it holds a whole run of steps, one line, that can be longer than the rest
 * (taken away it would only be loaded again), but only up to `HARD_MAX`.
 */
export function trim(c: Conversation, past: Past, floors: Floors = { read: Infinity, drawn: Infinity }): { conv: Conversation; past: Past } {
  const n = c.messages.length;
  if (n <= MAX_MESSAGES) return { conv: c, past };
  const floor = n <= HARD_MAX ? Math.min(floors.read, floors.drawn) : n <= MAX_HELD ? floors.read : Infinity;
  let want = n - KEEP_MESSAGES;
  if (c.messages[want]!.i > floor) want = Math.max(0, c.messages.findIndex((m) => m.i >= floor) - 1);
  const cut = cutAt(c.messages, want);
  if (cut <= 0) return { conv: c, past };
  return { conv: { ...c, messages: c.messages.slice(cut), more: true }, past: pastOf(c.messages.slice(0, cut), past) };
}

/** `past` without what is in memory again from message `first` on (older history was loaded). */
export function untrim(past: Past, first: CvMessage | undefined): Past {
  if (!first || (!past.prompts.length && !past.edits.length)) return past;
  const prompts = past.prompts.filter((m) => m.i < first.i);
  const edits = past.edits.filter((e) => e.i < first.i);
  return prompts.length === past.prompts.length && edits.length === past.edits.length ? past : { prompts, edits };
}

/** An update of a message that left memory (a late checkpoint, a shell's output): kept apart too, never appended. */
export function isPast(c: Conversation, m: CvMessage): boolean {
  const first = c.messages[0];
  return !!first && c.more && m.i < first.i && !c.messages.some((x) => x.id === m.id);
}
export function updatePast(past: Past, m: CvMessage): Past {
  if (!past.prompts.some((p) => p.id === m.id)) return past;
  return { ...past, prompts: past.prompts.map((p) => (p.id === m.id ? m : p)) };
}

/**
 * The messages to draw: in the middle of a long turn the prompt it answers goes first, so the turn
 * stays the same turn (its rule, its state, its clock) however much of it left memory.
 */
export function withPrompt(messages: CvMessage[], past: Past): CvMessage[] {
  const first = messages[0];
  const prompt = past.prompts.at(-1);
  return first && prompt && !isPrompt(first) ? [prompt, ...messages] : messages;
}
