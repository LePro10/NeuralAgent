/**
 * What a chat keeps while its composer comes and goes (an unfocused desktop pane has none):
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
import { addQueued, expire, type Queued, reconcile, shownQueue } from "./queue";

export interface Chip {
  id: string;
  name: string;
  size: number;
  /** An image preview. */
  url: string;
  /** Kept for a retry. */
  file: File;
  state: "queued" | "uploading" | "done" | "error";
  /** 0–1 while it uploads (a big file goes in pieces). */
  progress?: number;
  path?: string;
  error?: string;
}

const drafts = new Map<string, string>();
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
  retryChip: (id: string) => void;
  removeChip: (id: string) => void;
  /** After a send: the draft's attachments are gone with it. */
  sent: () => void;
  queued: Queued[];
  noteQueued: (text: string) => void;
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
  const [chips, setChips] = useState<Chip[]>([]);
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
          // Removed (or sent) while uploading: no stray path in the text.
          if (!shown.current.some((x) => x.id === chip.id)) return;
          setChips((c) => c.map((x) => (x.id === chip.id ? { ...x, path, state: "done", error: undefined } : x)));
          setText(joined(last.current, pathToken(path)));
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
    [client, sid, phone, setText],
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
      if (c.path) setText(last.current.replace(pathToken(c.path), "").replace(/ {2,}/g, " "));
    },
    [setText],
  );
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

  const noteQueued = useCallback((t: string) => setQueue((q) => addQueued(q, t, Date.now())), []);
  const takeBack = useCallback(() => {
    setText([last.current.trim(), ...queuedNow.current.map((x) => x.text)].filter(Boolean).join("\n"));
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
      retryChip,
      removeChip,
      sent,
      queued,
      noteQueued,
      takeBack,
      modes: shownModes ? new Set(modes) : NO_MODES,
      rewindOpen,
      setRewindOpen,
    }),
    [text, setText, insert, note, chips, addFiles, retryChip, removeChip, sent, queued, noteQueued, takeBack, modes, shownModes, rewindOpen],
  );
}

const NO_MODES: ReadonlySet<string> = new Set();
