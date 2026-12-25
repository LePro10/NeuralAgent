/**
 * What a chat keeps while its composer comes and goes (a tab switched, the terminal shown):
 * the draft, the attachments and their uploads, the messages queued while Claude works, the
 * permission modes the session has shown, and the listeners that feed the draft from elsewhere
 * (a pasted image from the app shell, "Send to agent" from Files, an OS file drop, "Rewind to
 * here" from a message). `ClaudeView` always runs this hook; the composer only draws it.
 */
import type { CvMeta } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useClient, usePlatform } from "../../lib/store";
import { takeInsert } from "../files/send";
import { typedMode, type RewindRequest } from "./actions";
import { recentPrompts } from "./composerData";
import type { Entry } from "./entries";
import { isImage, pathToken, uploadFile } from "./files";
import { queuedOf } from "./metaInfo";
import { addQueued, bare, expire, type Queued, reconcile, shownQueue } from "./queue";

export interface Chip {
  id: string;
  name: string;
  size: number;
  /** An image preview. */
  url: string;
  /** Kept for a retry. */
  file: File;
  /** A long paste: these words go under the message; nothing is uploaded. */
  text?: string;
  state: "queued" | "uploading" | "done" | "error";
  /** 0–1 while it uploads (a big file goes in pieces). */
  progress?: number;
  path?: string;
  error?: string;
}

const drafts = new Map<string, string>();
/** The draft's attachments, per session: a chat drawn again (another tab, the terminal and back) still has them. */
const attached = new Map<string, Chip[]>();
/** The draft is a memory note (`# ` was typed, not pasted). */
const notes = new Map<string, boolean>();
/** Messages sent while Claude worked, per session (the client's guess until the daemon reports the queue). */
const queues = new Map<string, Queued[]>();
/** Modes this session has shown (bypass / don't ask only exist when Claude was started with them). */
const seenModes = new Map<string, Set<string>>();
let chipId = 1;

export const flash = (m: string) => void toast(m, { tone: "danger" });

const joined = (t: string, more: string) => `${t}${t && !/\s$/.test(t) ? " " : ""}${more} `;

export interface ChatSession {
  text: string;
  /** The field changed (typing, a completion, the composer clearing it after a send). */
  setText: (next: string) => void;
  /** Adds words at the end of the draft (a path, dictated text). */
  insert: (more: string) => void;
  /** The draft goes to the project memory (`# ` typed at the start). */
  note: boolean;
  chips: Chip[];
  uploading: boolean;
  addFiles: (files: File[]) => void;
  /** A long paste becomes a chip: the field stays readable (and quick). */
  addPaste: (text: string) => void;
  /** A pasted text goes back into the field, to be edited. */
  unfold: (id: string) => void;
  /**
   * The message as Claude gets it: the files' paths on a line of their own (only there the CLI
   * makes pictures of them), the words, then what was pasted.
   */
  outgoing: (words: string, wordsFirst?: boolean) => string;
  retryChip: (id: string) => void;
  removeChip: (id: string) => void;
  /** After a send: the draft's attachments are gone with it. */
  sent: () => void;
  queued: Queued[];
  /** A memory note went out: the field is a message again, its files stay. */
  noteDone: () => void;
  noteQueued: (text: string, words: string) => void;
  /** The queued messages go back into the draft. */
  takeBack: () => void;
  modes: ReadonlySet<string>;
  /** "Rewind to here" was asked for on a message. */
  rewindOpen: boolean;
  setRewindOpen: (open: boolean) => void;
}

export function useChatSession({ sid, meta, busy, phone, entries, area }: {
  sid: string;
  meta: CvMeta;
  busy: boolean;
  phone: boolean;
  entries: Entry[];
  /** The view: an OS file drop inside it lands in this chat's draft. */
  area: RefObject<HTMLElement | null>;
}): ChatSession {
  const client = useClient();
  const platform = usePlatform();
  const [text, setTextState] = useState(() => drafts.get(sid) ?? "");
  const [note, setNote] = useState(() => notes.get(sid) ?? false);
  const [chips, setChips] = useState<Chip[]>(() => attached.get(sid) ?? []);
  const [queue, setQueue] = useState<Queued[]>(() => queues.get(sid) ?? []);
  const [rewindOpen, setRewindOpen] = useState(false);
  const [, bump] = useState(0);
  const shown = useRef(chips);
  shown.current = chips;
  const last = useRef(text);
  last.current = text;
  /** Uploads go one after another: seven photos at once only made all seven slow (and time out together). */
  const uploads = useRef<Promise<void>>(Promise.resolve());
  /** The running uploads' Stop: removing a chip stops its upload (and the computer drops the part). */
  const stops = useRef(new Map<string, AbortController>());

  const setText = useCallback(
    (next: string) => {
      const prev = last.current;
      last.current = next;
      // `# ` typed letter by letter arms a memory note; pasted or dictated text never does.
      const grew = next.length === prev.length + 1 && next.startsWith(prev);
      const armed = grew ? typedMode(prev, next, "insertText") : null;
      setNote((n) => (armed === "memory" ? true : n && next.startsWith("# ")));
      setTextState(next);
    },
    [],
  );
  const insert = useCallback((more: string) => setText(joined(last.current, more)), [setText]);

  useEffect(() => {
    if (text) drafts.set(sid, text);
    else drafts.delete(sid);
    notes.set(sid, note);
  }, [sid, text, note]);
  useEffect(() => void queues.set(sid, queue), [sid, queue]);
  useEffect(() => void (chips.length ? attached.set(sid, chips) : attached.delete(sid)), [sid, chips]);
  useEffect(() => {
    if (!meta.mode) return;
    const s = seenModes.get(sid) ?? new Set<string>();
    if (s.has(meta.mode)) return;
    s.add(meta.mode);
    seenModes.set(sid, s);
    bump((n) => n + 1);
  }, [sid, meta.mode]);

  // ── queue: drop chips that arrived in the transcript, or once the turn has been over a while ──
  const sentPrompts = useMemo(() => recentPrompts(entries), [entries]);
  useEffect(() => {
    if (sentPrompts.length) setQueue((q) => reconcile(q, sentPrompts));
  }, [sentPrompts]);
  useEffect(() => {
    if (busy) return;
    const idleSince = Date.now();
    const t = setTimeout(() => setQueue((q) => expire(q, false, idleSince, Date.now())), 6500);
    return () => clearTimeout(t);
  }, [busy]);
  const queued = useMemo(() => shownQueue(queue, queuedOf(meta)), [queue, meta]);
  const queuedNow = useRef(queued);
  queuedNow.current = queued;

  // ── attachments ──
  const upload = useCallback(
    (chip: Chip) => {
      const run = async () => {
        if (!shown.current.some((x) => x.id === chip.id)) return;
        setChips((c) => c.map((x) => (x.id === chip.id ? { ...x, state: "uploading", progress: 0, error: undefined } : x)));
        const stop = new AbortController();
        stops.current.set(chip.id, stop);
        let shownAt = 0;
        const onProgress = (done: number, total: number) => {
          // A few updates a second are enough for the chip's fill.
          const t = Date.now();
          if (done < total && t - shownAt < 150) return;
          shownAt = t;
          setChips((c) => c.map((x) => (x.id === chip.id ? { ...x, progress: total ? done / total : 1 } : x)));
        };
        try {
          const path = await uploadFile(client, sid, chip.file, phone, onProgress, stop.signal);
          setChips((c) => c.map((x) => (x.id === chip.id ? { ...x, path, state: "done", error: undefined } : x)));
        } catch (e) {
          // Removed while uploading: stopped on purpose, nothing to say.
          if (stop.signal.aborted || !shown.current.some((x) => x.id === chip.id)) return;
          const msg = (e as Error).message || "Upload failed";
          setChips((c) => c.map((x) => (x.id === chip.id ? { ...x, state: "error", error: msg } : x)));
          flash(`${chip.name}: ${msg}`);
        } finally {
          stops.current.delete(chip.id);
        }
      };
      const next = uploads.current.then(run);
      uploads.current = next;
      return next;
    },
    [client, sid, phone],
  );
  const addFiles = useCallback(
    (list: File[]) => {
      if (!list.length) return;
      const added: Chip[] = list.map((f) => ({ id: `a${chipId++}`, name: f.name || "image", size: f.size, file: f, state: "queued", url: isImage(f) ? URL.createObjectURL(f) : "" }));
      setChips((c) => [...c, ...added]);
      shown.current = [...shown.current, ...added];
      for (const c of added) void upload(c);
    },
    [upload],
  );
  // An upload the last view of this chat had not finished starts over.
  useEffect(() => {
    for (const c of shown.current) if (c.state === "queued" || c.state === "uploading") void upload(c);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const addPaste = useCallback((t: string) => {
    const lines = t.replace(/\n$/, "").split("\n").length;
    const name = lines > 1 ? `Pasted text, ${lines} lines` : "Pasted text";
    const file = new File([t], name, { type: "text/plain" });
    setChips((c) => [...c, { id: `a${chipId++}`, name, size: file.size, file, text: t, state: "done", url: "" }]);
  }, []);
  const unfold = useCallback(
    (id: string) => {
      const t = shown.current.find((x) => x.id === id)?.text;
      if (t === undefined) return;
      setChips((all) => all.filter((x) => x.id !== id));
      setText([last.current.trimEnd(), t].filter(Boolean).join("\n\n"));
    },
    [setText],
  );
  const outgoing = useCallback((words: string, wordsFirst = false) => {
    const paths = shown.current.flatMap((c) => (c.path ? pathToken(c.path) : [])).join(" ");
    const pasted = shown.current.flatMap((c) => c.text ?? []);
    return [(wordsFirst ? [words, paths] : [paths, words]).filter(Boolean).join(wordsFirst ? " " : "\n"), ...pasted].filter(Boolean).join("\n\n");
  }, []);
  const retryChip = useCallback(
    (id: string) => {
      const c = shown.current.find((x) => x.id === id);
      if (!c) return;
      setChips((all) => all.map((x) => (x.id === id ? { ...x, state: "queued", error: undefined } : x)));
      void upload(c);
    },
    [upload],
  );
  const removeChip = useCallback(
    (id: string) => {
      const c = shown.current.find((x) => x.id === id);
      if (!c) return;
      stops.current.get(id)?.abort();
      setChips((all) => all.filter((x) => x.id !== id));
      shown.current = shown.current.filter((x) => x.id !== id);
      if (c.url) URL.revokeObjectURL(c.url);
    },
    [],
  );
  const noteDone = useCallback(() => setNote(false), []);
  const sent = useCallback(() => {
    for (const c of shown.current) if (c.url) URL.revokeObjectURL(c.url);
    setChips([]);
    setNote(false);
  }, []);

  // ── what reaches the draft from elsewhere ──
  // Desktop shell: OS file drops arrive as local paths (this machine is the host), typed in directly.
  useEffect(
    () =>
      platform.onFileDrop?.((d) => {
        const r = area.current?.getBoundingClientRect();
        if (!r || d.x < r.left || d.x > r.right || d.y < r.top || d.y > r.bottom) return;
        insert(d.paths.map(pathToken).join(" "));
      }),
    [platform, area, insert],
  );
  useEffect(() => {
    const on = (e: Event) => addFiles([(e as CustomEvent<File>).detail]);
    window.addEventListener("na-paste-image", on);
    return () => window.removeEventListener("na-paste-image", on);
  }, [addFiles]);
  // Files' "Send to agent" (files/send.ts): paths queued for this agent's next message.
  useEffect(() => {
    const take = () => {
      const t = takeInsert(sid);
      if (t) insert(t);
    };
    take();
    window.addEventListener("na-insert-text", take);
    return () => window.removeEventListener("na-insert-text", take);
  }, [sid, insert]);
  useEffect(() => {
    const on = (e: Event) => (e as CustomEvent<RewindRequest>).detail?.sid === sid && setRewindOpen(true);
    window.addEventListener("na-cv-rewind", on);
    return () => window.removeEventListener("na-cv-rewind", on);
  }, [sid]);

  const noteQueued = useCallback((t: string, words: string) => {
    const files = shown.current;
    setQueue((q) => addQueued(q, t, Date.now(), files.length ? { words, files } : {}));
  }, []);
  const takeBack = useCallback(() => {
    setText([last.current.trim(), ...queuedNow.current.map((x) => x.words ?? bare(x.text))].filter(Boolean).join("\n"));
    const back = queuedNow.current.flatMap((x) => (x.files ?? []) as Chip[]);
    if (back.length) setChips((c) => [...c, ...back.map((b) => ({ ...b, url: b.url ? URL.createObjectURL(b.file) : "" }))]);
    setQueue([]);
  }, [setText]);
  const modes = seenModes.get(sid) ?? NO_MODES;
  const shownModes = modes.size;
  // One object per change, so the composer can be memoised on it.
  return useMemo(
    () => ({
      text,
      setText,
      insert,
      note,
      chips,
      uploading: chips.some((c) => c.state === "queued" || c.state === "uploading"),
      addFiles,
      addPaste,
      unfold,
      outgoing,
      retryChip,
      removeChip,
      sent,
      noteDone,
      queued,
      noteQueued,
      takeBack,
      modes: shownModes ? new Set(modes) : NO_MODES,
      rewindOpen,
      setRewindOpen,
    }),
    [text, setText, insert, note, chips, addFiles, addPaste, unfold, outgoing, retryChip, removeChip, sent, noteDone, queued, noteQueued, takeBack, modes, shownModes, rewindOpen],
  );
}

const NO_MODES: ReadonlySet<string> = new Set();
