/**
 * Messages sent while Claude works wait in the CLI's queue until the next step. The view shows
 * them as chips above the composer. Once the daemon reports the queue (`meta.queued`, A2 §1a)
 * that list is the truth; until then the client remembers what it sent while busy and drops
 * an entry when it shows up in the transcript (or the turn has been over for a while).
 * Pure so it can be tested.
 */

export interface Queued {
  id: string;
  text: string;
  /** When it was sent (ms). */
  at: number;
  /** What the owner typed, without the paths of its files and without what was pasted. */
  words?: string;
  /** Its chips, to give them back with it. */
  files?: readonly unknown[];
}

let seq = 0;
const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

/** The CLI's marks for what it made of a message: a picture's number, the wrap of a long paste. */
export const bare = (t: string) => t.replace(/\[Image #\d+\] ?|<\/?pasted_content[^>]*>/g, "").trim();

/** A message as the CLI reports it, and one this chat sent. */
function same(q: Queued, reported: string): boolean {
  const t = norm(bare(reported));
  return t === norm(q.text) || (q.words !== undefined && !!q.files?.length && t === norm(q.words));
}

export function addQueued(list: Queued[], text: string, now: number, more: Partial<Pick<Queued, "id" | "words" | "files">> = {}): Queued[] {
  const t = text.trim();
  if (!t) return list;
  return [...list, { id: `q${++seq}`, text: t, at: now, ...more }];
}

/** Drop entries that arrived as user messages (the CLI may join several into one). */
export function reconcile<Q extends Queued>(list: Q[], users: { text: string; ts: number }[]): Q[] {
  if (!list.length) return list;
  const recent = users.map((u) => ({ raw: u.text, text: norm(bare(u.text)), ts: u.ts }));
  const next = list.filter((q) => {
    const t = norm(q.text);
    // ts may be 0 or a little behind the client's clock.
    return !recent.some((u) => (!u.ts || u.ts >= q.at - 5_000) && (same(q, u.raw) || (t.length > 8 && u.text.includes(t))));
  });
  return next.length === list.length ? list : next;
}

/** Idle for a while: the CLI has sent or dropped what was queued. */
export function expire(list: Queued[], busy: boolean, idleSince: number, now: number, after = 6_000): Queued[] {
  if (!list.length || busy || !idleSince) return list;
  return now - idleSince >= after ? [] : list;
}

/** Long enough for the CLI to take it as a paste: daemons up to 0.21 leave those out of their list. */
const pastes = (t: string) => t.length > 800 || t.split("\n").length > 3;

/** The daemon's queue when it sends one (and the long messages it does not know of), else the client's guess. */
export function shownQueue(local: Queued[], fromDaemon: (string | { text: string; ts?: number })[] | null | undefined): Queued[] {
  if (!Array.isArray(fromDaemon)) return local;
  const list = fromDaemon.map((d, i): Queued => {
    const text = typeof d === "string" ? d : d.text;
    return local.find((q) => same(q, text)) ?? { id: `d${i}:${text.slice(0, 24)}`, text, at: typeof d === "string" ? 0 : (d.ts ?? 0) };
  });
  const missing = local.filter((q) => pastes(q.text) && !list.includes(q));
  return missing.length ? [...list, ...missing].sort((a, b) => a.at - b.at) : list;
}

/** Keys: Enter on an empty CLI prompt sends the queue now ("Enter to send them immediately"). */
export const SEND_NOW = "\r";
/**
 * Up on an empty CLI prompt pulls the queued messages back into its input; there Ctrl+U takes one
 * line, or the break before it, per press (several in one write count as none; Ctrl+L only draws
 * anew: the words stayed, and went out in front of the next message). A press too many does nothing.
 */
export function takeBackKeys(texts: string[]): ({ write: string } | { wait: number })[] {
  const presses = texts.reduce((n, t) => n + (pastes(t) ? 4 : 2 * t.split("\n").length + Math.ceil(t.length / 40)), 2);
  return [{ write: "\x1b[A" }, { wait: 250 }, ...Array.from({ length: Math.min(80, presses) }, () => [{ write: "\x15" }, { wait: 15 }]).flat()];
}
