/**
 * The words that are not Claude's yet, per session, kept on this device over a reload: the draft,
 * and what is on its way (sent, but not seen in the conversation). A message only counts as sent
 * when Claude has it; until then it can always come back into the field.
 */
import type { Queued } from "./queue";

/** Something sent: `text` as it went out, `words` as it was typed. */
export interface Held extends Queued {
  words: string;
  /** The daemon typed it into the CLI. */
  accepted: boolean;
  /** It was a memory note. */
  note?: boolean;
  /** Nobody can say whether it went out (a reload, a lost connection), since then. */
  unsure?: number;
}

/** An attachment that is on the computer already, or a long paste. */
export interface KeptChip {
  name: string;
  size: number;
  path?: string;
  text?: string;
}

export interface Draft {
  text: string;
  note?: boolean;
  chips?: KeptChip[];
  held?: Pick<Held, "id" | "text" | "words" | "at" | "accepted" | "note">[];
  at: number;
}

const KEY = "na-draft:";
/** Nobody comes back for a draft this old. */
const KEEP = 30 * 24 * 3600_000;
/** A log pasted into the draft is not worth the page's storage. */
const MOST = 300_000;

const store = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function readDraft(sid: string): Draft | null {
  try {
    const d = JSON.parse(store()?.getItem(KEY + sid) ?? "null") as Draft | null;
    return d && typeof d.text === "string" ? d : null;
  } catch {
    return null;
  }
}

export function writeDraft(sid: string, d: Omit<Draft, "at">, now = Date.now()): void {
  const s = store();
  if (!s) return;
  try {
    if (!d.text && !d.chips?.length && !d.held?.length) return s.removeItem(KEY + sid);
    const text = JSON.stringify({ ...d, at: now });
    s.setItem(KEY + sid, text.length <= MOST ? text : JSON.stringify({ text: d.text.slice(0, MOST), held: d.held?.filter((h) => h.text.length < 20_000), at: now }));
  } catch {
    // Full or blocked: the draft lives as long as the page.
  }
}

/** Forgets drafts nobody came back for (once per page). */
export function forgetOld(now = Date.now()): void {
  const s = store();
  if (!s) return;
  try {
    for (const k of Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => !!k?.startsWith(KEY))) {
      const at = (JSON.parse(s.getItem(k) ?? "{}") as { at?: number }).at ?? 0;
      if (now - at > KEEP) s.removeItem(k);
    }
  } catch {
    // (see above)
  }
}

/** Accepted by the CLI but never seen in the conversation: after this long it will not be. */
export const SEEN_WITHIN = 45_000;
/** After a reload or a lost connection: how long a message that was on its way may still turn up. */
export const TURN_UP = 4_000;

const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * What becomes of the messages that are not in the conversation yet. `back`: Claude did not get
 * them, they return to the field. `keep`: still on their way, or waiting in the CLI's queue.
 */
export function settleHeld<H extends Held>(held: readonly H[], { alive, queued, now }: { alive: boolean; queued: readonly string[]; now: number }): { back: H[]; keep: H[] } {
  if (!alive) return { back: [...held], keep: [] };
  const waiting = new Set(queued.map(norm));
  const back: H[] = [];
  const keep: H[] = [];
  for (const h of held) {
    if (waiting.has(norm(h.text))) keep.push(h);
    else if (h.accepted) now - h.at < SEEN_WITHIN && keep.push(h);
    else if (h.unsure !== undefined && now - h.unsure >= TURN_UP) back.push(h);
    else keep.push(h);
  }
  return { back, keep };
}

/** What came back goes in front of what was typed since. */
export const joinDraft = (back: readonly string[], now: string): string => [...back.map((t) => t.trim()), now].filter(Boolean).join("\n");
