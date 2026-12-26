// Text typed into a file and not saved yet. It belongs to the file, not to the viewer that is open: going
// to another file, back, closing the pane, its tab or its workspace takes nothing away, and on the computer
// itself it also outlasts the app being quit. Only "Save" and "Discard" end it. The folder's list says
// which files have some ("Not saved"). Pure apart from the storage it is given (drafts.test.ts).
import { create } from "zustand";

export interface Draft {
  text: string;
  /** The file's time when editing began: saving over a newer version asks first. */
  mtime: number;
  /** The file's own line ends are Windows'. */
  crlf?: boolean;
  /** It says something else than the file did (editing alone is nothing to keep). */
  dirty: boolean;
}

const KEPT = "neuralagent.draft:";
/**
 * So many letters of all drafts together. The page has room for about 2.5 million, and shares it with the open
 * project, the theme and the messages being written: with none left, choosing another project fails.
 */
export const MOST_KEPT = 1_500_000;
export const draftKey = (workspaceId: string, path: string) => `${workspaceId}:${path}`;
export const pathOfDraft = (key: string) => key.slice(key.indexOf(":") + 1);

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/** What was kept over a restart. */
export function readKept(store: Store): Record<string, Draft> {
  const out: Record<string, Draft> = {};
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k?.startsWith(KEPT)) continue;
    try {
      const d = JSON.parse(store.getItem(k)!) as Draft;
      if (typeof d.text === "string" && typeof d.mtime === "number") out[k.slice(KEPT.length)] = { ...d, dirty: true };
    } catch {
      // Not ours, or cut off: nothing to bring back.
    }
  }
  return out;
}

/** The letters of the other drafts that are kept. */
function others(store: Store, own: string): number {
  let n = 0;
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(KEPT) && k !== own) n += store.getItem(k)?.length ?? 0;
  }
  return n;
}

/** Each draft under its own name, so one that is too big for the storage takes no other with it. */
export function writeKept(store: Store, key: string, draft: Draft | undefined): void {
  try {
    const text = draft?.dirty ? JSON.stringify(draft) : null;
    if (text !== null && text.length + others(store, KEPT + key) <= MOST_KEPT) store.setItem(KEPT + key, text);
    else store.removeItem(KEPT + key);
  } catch {
    // Too big: it lasts while the app runs. An older, shorter one must not come back in its place.
    store.removeItem(KEPT + key);
  }
}

/** Only this computer's own app writes a file's text to its disk; a browser somewhere else keeps it in memory. */
const disk = (): Store | null => (typeof document !== "undefined" && "__TAURI_INTERNALS__" in window ? window.localStorage : null);

interface Drafts {
  all: Record<string, Draft>;
  set: (key: string, draft: Draft | undefined) => void;
}

const waiting = new Map<string, ReturnType<typeof setTimeout>>();
const flush = (key: string) => {
  clearTimeout(waiting.get(key));
  waiting.delete(key);
  const to = disk();
  if (to) writeKept(to, key, useDrafts.getState().all[key]);
};

export const useDrafts = create<Drafts>()((set) => ({
  all: disk() ? readKept(disk()!) : {},
  set: (key, draft) => {
    set((s) => {
      const all = { ...s.all };
      if (draft) all[key] = draft;
      else delete all[key];
      return { all };
    });
    // (While somebody types: a moment later. What ends a draft: now.)
    clearTimeout(waiting.get(key));
    if (draft) waiting.set(key, setTimeout(() => flush(key), 300));
    else flush(key);
  },
}));

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => [...waiting.keys()].forEach(flush));
  // A browser tab has no such disk: it asks before it goes.
  window.addEventListener("beforeunload", (e) => !disk() && Object.values(useDrafts.getState().all).some((d) => d.dirty) && e.preventDefault());
}

/** The words as the file has its line ends. */
export const outText = (d: Draft) => (d.crlf ? d.text.replace(/\r?\n/g, "\r\n") : d.text);
