// Files explorer: loading a folder (kept per path, so going back shows it at once and refreshes
// behind) and opening a file (its first part; the rest on request; pictures and media whole).
import { RequestError, type DaemonClient, type FileChunk, type FileEntry, type FileListing } from "@neuralagent/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { useClient, useDaemon } from "../../lib/store";
import { useOnScreen } from "../workspace/onScreen";
import { windowState } from "../workspace/windowState";
import { Aborted, listFolder, readPiece, readWhole, searchFiles } from "./api";
import { CHUNK, type DiskLook, MAX_MEDIA, MAX_TEXT, PREVIEW_BYTES, b64ToBytes, decodeChecked, diskMoved, type Encoding, type FileKind, kindOf } from "./model";
import { useFilePrefs } from "./prefs";
import { useFilesSupported } from "./support";

const folders = new Map<string, FileListing>();
const KEEP = 60;
const keyOf = (path: string, hidden: boolean) => `${hidden ? 1 : 0}:${path}`;

async function read(client: DaemonClient, path: string, hidden: boolean): Promise<FileListing> {
  const l = await listFolder(client, path, hidden);
  const key = keyOf(path, hidden);
  folders.delete(key);
  folders.set(key, l);
  if (folders.size > KEEP) folders.delete(folders.keys().next().value!);
  return l;
}

/** Reads a project's folder while nothing else is asked for, so that its pane opens with the list in it. */
export function useFolderReady(path: string | undefined): void {
  const client = useClient();
  const ok = useFilesSupported();
  const hidden = useFilePrefs((p) => p.hidden);
  useEffect(() => {
    if (!path || !ok || folders.has(keyOf(path, hidden))) return;
    const t = setTimeout(() => void read(client, path, hidden).catch(() => {}), 500);
    return () => clearTimeout(t);
  }, [client, path, ok, hidden]);
}

/** What was on screen stays while the next thing is read, for this long; then the place says that it loads. */
const HOLD = 200;

export interface FolderState {
  /** For a moment still the folder before: `listing.path` says which one it is. */
  listing: FileListing | null;
  error: string | null;
  /** Reading takes long enough to say so. */
  late: boolean;
  reload: () => void;
  /** How long the last reading took (ms). */
  took: { current: number };
}

export function useFolder(path: string | null | undefined, hidden: boolean): FolderState {
  const client = useClient();
  const key = path ? keyOf(path, hidden) : "";
  const [state, setState] = useState<{ key: string; listing: FileListing | null; error: string | null; late: boolean }>(() => ({ key, listing: folders.get(key) ?? null, error: null, late: false }));
  const [tick, setTick] = useState(0);
  const took = useRef(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    const asked = performance.now();
    const known = folders.get(key);
    if (known) setState((s) => (s.key === key ? s : { key, listing: known, error: null, late: false }));
    const wait = known ? undefined : setTimeout(() => setState((s) => (s.key === key && s.listing ? s : { key, listing: null, error: null, late: true })), HOLD);
    read(client, path, hidden).then(
      // (Read again and nothing changed: nothing is drawn again.)
      (l) => live && setState((s) => (s.key === key && !s.error && !s.late && JSON.stringify(s.listing) === JSON.stringify(l) ? s : { key, listing: l, error: null, late: false })),
      (e: Error) => {
        // Gone or locked: what was read before is no longer there. (Out of reach for a moment, it stays.)
        const gone = e instanceof RequestError;
        if (gone) folders.delete(key);
        if (live) setState((s) => ({ key, listing: !gone && s.key === key ? s.listing : null, error: e.message, late: false }));
      },
    ).finally(() => {
      took.current = performance.now() - asked;
      clearTimeout(wait);
    });
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [client, path, hidden, key, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { listing: state.listing, error: state.error, late: state.late, reload, took };
}

/**
 * Changes when the files of a project may have: git counts another number, or an agent there has begun, asked or
 * ended. (Much says nothing here, as a new file in a folder that is new itself: `useFolderFollows` looks too.)
 */
export const useFilesStamp = (workspaceId: string): string =>
  useDaemon((c) => {
    const git = c.state?.workspaces.find((w) => w.id === workspaceId)?.git;
    const agents = Object.values(c.state?.sessions ?? {}).flatMap((s) => (s?.workspace_id === workspaceId ? [`${s.id}${s.status}`] : []));
    return `${git ? `${git.branch} ${git.changed}` : ""} ${agents.join()}`;
  });

/**
 * The folder in view is read again, quietly: when `stamp` says so, when the window comes to the front, and every few
 * seconds while it is there. (`took`: the last reading. A folder that takes long is asked less often.)
 */
export function useFolderFollows(reload: () => void, stamp: string, took: { current: number }): void {
  const seen = useOnScreen();
  const read = useRef({ stamp, seen });
  useEffect(() => {
    if (!seen || (read.current.stamp === stamp && read.current.seen)) return void (read.current.seen = seen);
    read.current = { stamp, seen };
    reload();
  }, [seen, stamp, reload]);
  useEffect(() => {
    if (!seen) return;
    const front = () => reload();
    window.addEventListener("focus", front);
    let t: ReturnType<typeof setTimeout>;
    const next = () => void (t = setTimeout(() => (windowState().focused && reload(), next()), Math.max(4000, 40 * took.current)));
    next();
    return () => {
      window.removeEventListener("focus", front);
      clearTimeout(t);
    };
  }, [seen, reload, took]);
}

/** Name search under `path` (debounced); null while there is no query. */
export function useFileSearch(path: string | null | undefined, query: string, hidden: boolean): { results: FileEntry[] | null; busy: boolean } {
  const client = useClient();
  const [st, setSt] = useState<{ q: string; results: FileEntry[] | null; busy: boolean }>({ q: "", results: null, busy: false });
  const q = query.trim();
  useEffect(() => {
    if (!path || q.length < 2) {
      setSt({ q: "", results: null, busy: false });
      return;
    }
    let live = true;
    setSt((s) => ({ ...s, busy: true }));
    const t = setTimeout(() => {
      searchFiles(client, path, q, hidden).then(
        (r) => live && setSt({ q, results: r, busy: false }),
        () => live && setSt({ q, results: [], busy: false }),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [client, path, q, hidden]);
  return { results: q.length < 2 ? null : st.results, busy: st.busy };
}

export interface OpenFile {
  /** The path it was opened with (the head names the resolved one). */
  src: string;
  head: FileChunk;
  kind: FileKind;
  /** Text shown (the first part, or all of it). */
  text: string | null;
  /** All of the text is loaded (it can be edited). */
  complete: boolean;
  /** The text is not all UTF-8: shown, never saved back. */
  lossy?: boolean;
  /** Not UTF-8: how it was decoded (shown, read-only). */
  encoding?: Encoding;
  /** Pictures, PDFs, audio, video: the whole file. */
  blob: Blob | null;
  url: string | null;
}

export interface FileState {
  /** For a moment still the file before (`src` says which one), until the next one is there whole. */
  file: OpenFile | null;
  /** The path this is about: `file.src`, or the asked one once it takes long or failed; null while there is nothing to show yet. */
  shown: string | null;
  error: string | null;
  /** It was deleted or moved while it stood here: `file` is how it was. */
  gone: boolean;
  /** Bytes loaded while a whole file comes in. */
  progress: { done: number; total: number } | null;
  loadAll: () => void;
  /** The whole file as a Blob (for download/share/open), reading what is missing. */
  fetchBlob: (onProgress?: (done: number, total: number) => void, signal?: AbortSignal) => Promise<Blob>;
  reload: () => void;
  /** After a save: the new text and times. */
  replace: (src: string, text: string, entry: FileEntry) => void;
}

/** Aborts when either signal does. */
function eitherSignal(a?: AbortSignal, b?: AbortSignal): AbortSignal | undefined {
  if (!a || !b) return a ?? b;
  const ac = new AbortController();
  const stop = () => ac.abort();
  if (a.aborted || b.aborted) stop();
  a.addEventListener("abort", stop, { once: true });
  b.addEventListener("abort", stop, { once: true });
  return ac.signal;
}

const isMedia = (k: FileKind) => k === "image" || k === "pdf" || k === "audio" || k === "video";
const isText = (k: FileKind) => k === "markdown" || k === "code" || k === "text";

async function whole(client: DaemonClient, path: string, first: FileChunk | undefined, set: (p: { done: number; total: number } | null) => void, signal: AbortSignal) {
  const r = await readWhole(client, path, { first, signal, onProgress: (done, total) => set(total > CHUNK ? { done, total } : null) });
  set(null);
  return r;
}

/** The file as it is on the computer now. `all`: also the part of a long text that is read on request. */
async function openFile(client: DaemonClient, path: string, signal: AbortSignal, o: { all?: boolean; progress?: (p: { done: number; total: number } | null) => void; part?: (f: OpenFile) => void } = {}): Promise<OpenFile> {
  const progress = o.progress ?? (() => {});
  const stop = () => {
    if (signal.aborted) throw new Aborted();
  };
  const head = await readPiece(client, path, 0, PREVIEW_BYTES);
  stop();
  const kind = kindOf(head.name, head.mime, head.text);
  const bare: OpenFile = { src: path, head, kind, text: null, complete: false, blob: null, url: null };
  if (isText(kind) || (kind === "binary" && head.text)) {
    if (!head.eof && o.all && head.size <= MAX_TEXT) {
      const { blob, head: h } = await whole(client, path, undefined, progress, signal);
      const read = decodeChecked(new Uint8Array(await blob.arrayBuffer()), true);
      stop();
      return { ...bare, head: { ...h, data: "" }, ...read, complete: true };
    }
    return { ...bare, ...decodeChecked(b64ToBytes(head.data), head.eof), complete: head.eof };
  }
  if (!isMedia(kind) || head.size > MAX_MEDIA) return bare;
  o.part?.(bare);
  const { blob, head: h } = await whole(client, path, head.size <= PREVIEW_BYTES ? head : undefined, progress, signal);
  // (A page handed to the PDF viewer by a wrong name is no PDF: it gets the card, never a frame.)
  const real = kind !== "pdf" || (await blob.slice(0, 1024).text()).includes("%PDF-");
  stop();
  return { ...bare, head: h, kind: real ? kind : "binary", complete: true, blob, url: real ? URL.createObjectURL(blob) : null };
}

/** `every`: how often it is compared with the one on the computer (ms), 0 while nobody can see it. Agents change files all the time. */
export function useFile(path: string | null | undefined, every: number): FileState {
  const client = useClient();
  const [file, setFile] = useState<OpenFile | null>(null);
  const [late, setLate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [tick, setTick] = useState(0);
  const ctl = useRef<AbortController | null>(null);
  const fileRef = useRef<OpenFile | null>(null);
  fileRef.current = file;

  useEffect(() => {
    if (!path) return;
    const ac = new AbortController();
    ctl.current = ac;
    // Only its head so far: shown once the rest takes long (how far it is, then).
    let part: OpenFile | null = null;
    let slow = false;
    const wait = setTimeout(() => {
      slow = true;
      setLate(path);
      setFile((f) => part ?? (f?.src === path ? f : null));
    }, HOLD);
    const land = (f: OpenFile | null, failed: string | null = null) => {
      clearTimeout(wait);
      setLate(path);
      setProgress(null);
      setError(failed);
      setGone(null);
      setFile(f);
    };
    openFile(client, path, ac.signal, { progress: setProgress, part: (f) => ((part = f), slow && setFile(f)) }).then(
      (f) => land(f),
      (e: Error) => !(e instanceof Aborted) && !ac.signal.aborted && land(null, e.message),
    );
    return () => {
      ac.abort();
      clearTimeout(wait);
    };
  }, [client, path, tick]);

  // While somebody looks, the computer is asked now and then whether the file is still the one shown (one byte and
  // its time). A newer one takes its place where it stands: the same place, the same scroll position.
  const failed = error !== null;
  useEffect(() => {
    if (!path || !every) return;
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let last: DiskLook | null = null;
    const look = async () => {
      const f = fileRef.current;
      // (Still reading the one before it.)
      if (!failed && (f?.src !== path || (!f.complete && !isText(f.kind) && f.kind !== "binary"))) return;
      let now: DiskLook;
      try {
        const h = await readPiece(client, path, 0, 1);
        now = { mtime: h.mtime, size: h.size };
      } catch (e) {
        // (Out of reach for a moment says nothing about the file.)
        if (!(e instanceof RequestError)) return;
        now = "gone";
        if (!ac.signal.aborted && !failed && last === "gone") setGone(path);
      }
      if (ac.signal.aborted) return;
      const before = last;
      last = now;
      if (now === "gone") return;
      if (failed || !f) return setTick((t) => t + 1);
      setGone(null);
      if (!diskMoved(f.head, now, before, isText(f.kind))) return;
      const next = await openFile(client, path, ac.signal, { all: f.complete });
      // (Saved from here meanwhile: that is the newer one.)
      if (!ac.signal.aborted && fileRef.current === f) setFile(next);
      else if (next.url) URL.revokeObjectURL(next.url);
    };
    const round = (): void =>
      void look()
        .catch(() => {})
        .finally(() => {
          if (!ac.signal.aborted) timer = setTimeout(round, (fileRef.current?.head.size ?? 0) > PREVIEW_BYTES ? 5 * every : every);
        });
    round();
    return () => {
      ac.abort();
      clearTimeout(timer);
    };
  }, [client, path, every, failed]);

  // Object URLs are let go when the file changes or the viewer closes.
  useEffect(() => {
    const url = file?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [file?.url]);

  const loadAll = useCallback(() => {
    const f = fileRef.current;
    if (!f || !path || f.complete || f.head.size > MAX_TEXT) return;
    const ac = ctl.current ?? new AbortController();
    whole(client, path, undefined, setProgress, ac.signal).then(
      async ({ blob, head }) => {
        if (ac.signal.aborted) return;
        const { text, lossy, encoding } = decodeChecked(new Uint8Array(await blob.arrayBuffer()), true);
        setFile({ ...f, head: { ...head, data: "" }, text, lossy, encoding, complete: true });
      },
      (e: Error) => !(e instanceof Aborted) && setError(e.message),
    );
  }, [client, path]);

  const fetchBlob = useCallback(
    async (onProgress?: (done: number, total: number) => void, signal?: AbortSignal) => {
      const f = fileRef.current;
      if (f?.blob) return f.blob;
      const at = f?.src ?? path;
      if (!at) throw new Error("No file");
      // Stops when the viewer closes or the caller cancels.
      const { blob } = await readWhole(client, at, { onProgress, signal: eitherSignal(ctl.current?.signal, signal) });
      return blob;
    },
    [client, path],
  );

  const replace = useCallback((src: string, text: string, entry: FileEntry) => {
    setFile((f) => (f?.src === src ? { ...f, text, complete: true, head: { ...f.head, size: entry.size, mtime: entry.mtime } } : f));
  }, []);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { file, gone: gone !== null && gone === path, shown: file?.src ?? (late && late === path ? late : null), error, progress, loadAll, fetchBlob, reload, replace };
}
