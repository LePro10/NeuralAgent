/**
 * What a chat keeps while its composer comes and goes (a tab switched, the terminal shown):
 * the draft, the attachments and their uploads, the messages queued while Claude works, the
 * permission modes the session has shown, and the listeners that feed the draft from elsewhere
 * (a pasted image from the app shell, "Send to agent" from Files, an OS file drop, "Rewind to
 * here" from a message). `ClaudeView` always runs this hook; the composer only draws it.
 */
import { RequestError, type CvMeta } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useClient, usePlatform } from "../../lib/store";
import { takeInsert } from "../files/send";
import { forgetOld, type Held, joinDraft, readDraft, settleHeld, writeDraft } from "./draftStore";
import { useWallShown } from "../workspace/wallShown";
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
/** Messages on their way to Claude, per session: back in the field unless he gets them. */
const outbox = new Map<string, Held[]>();
forgetOld();
/** The first look at a session after a reload: its draft and what was on its way. */
function restore(sid: string): void {
  if (drafts.has(sid) || outbox.has(sid)) return;
  const d = readDraft(sid);
  drafts.set(sid, d?.text ?? "");
  outbox.set(sid, (d?.held ?? []).map((h) => ({ ...h, unsure: Date.now() })));
  if (d?.note) notes.set(sid, true);
  const chips = (d?.chips ?? []).map((c): Chip => ({ id: `a${chipId++}`, name: c.name, size: c.size, url: "", file: new File([], c.name), state: "done", ...(c.path ? { path: c.path } : {}), ...(c.text ? { text: c.text } : {}) }));
  if (chips.length && !attached.has(sid)) attached.set(sid, chips);
}
/** The draft's attachments, per session: a chat drawn again (another tab, the terminal and back) still has them. */
const attached = new Map<string, Chip[]>();
/** The draft is a memory note (`# ` was typed, not pasted). */
const notes = new Map<string, boolean>();
/** Messages sent while Claude worked, per session (the client's guess until the daemon reports the queue). */
const queues = new Map<string, Queued[]>();
/** Modes this session has shown (bypass / don't ask only exist when Claude was started with them). */
const seenModes = new Map<string, Set<string>>();
let chipId = 1;
let heldId = 1;
const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

export const flash = (m: string) => void toast(m, { tone: "danger" });
/** Why something did not go out: that Claude asks something first is news, not an error. */
export const refused = (e: unknown): void => {
  const code = (e as { code?: string } | null)?.code;
  void toast(e instanceof Error && e.message ? e.message : "That did not work. Try again.", { tone: code === "conflict" || code === "bad_request" ? "neutral" : "danger" });
};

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
  /** Returns how to take it back (it was refused). */
  noteQueued: (text: string, words: string) => () => void;
  /**
   * Before a message goes out (`text`, typed as `words`): it is kept, over a reload too, until
   * Claude has it. `back`: it was refused; the words and files return to the field. `taken`: the
   * CLI has it. `done`: it was an answer and landed.
   */
  hold: (text: string, words: string) => { taken: () => void; done: () => void; back: (why: unknown) => void };
  /** These queued messages left the CLI: they go back into the draft. */
  takeBack: (list: Queued[]) => void;
  modes: ReadonlySet<string>;
  /** "Rewind to here" was asked for on a message. */
  rewindOpen: boolean;
  setRewindOpen: (open: boolean) => void;
}

export function useChatSession({ sid, meta, busy, alive, ready, phone, entries, area, covered }: {
  sid: string;
  /** The session runs. */
  alive: boolean;
  /** The conversation is loaded. */
  ready: boolean;
  meta: CvMeta;
  busy: boolean;
  phone: boolean;
  entries: Entry[];
  /** The view: an OS file drop inside it lands in this chat's draft. */
  area: RefObject<HTMLElement | null>;
  /** Its terminal lies over it: what is dropped or pasted there is the terminal's. */
  covered: boolean;
}): ChatSession {
  const client = useClient();
  const platform = usePlatform();
  const [text, setTextState] = useState(() => (restore(sid), drafts.get(sid) ?? ""));
  const [note, setNote] = useState(() => notes.get(sid) ?? false);
  const [chips, setChips] = useState<Chip[]>(() => attached.get(sid) ?? []);
  const [queue, setQueue] = useState<Queued[]>(() => queues.get(sid) ?? []);
  const [held, setHeld] = useState<Held[]>(() => outbox.get(sid) ?? []);
  const [rewindOpen, setRewindOpen] = useState(false);
  const [, bump] = useState(0);
  const shown = useRef(chips);
  shown.current = chips;
  const last = useRef(text);
  last.current = text;
  const noted = useRef(note);
  noted.current = note;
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
    drafts.set(sid, text);
    notes.set(sid, note);
  }, [sid, text, note]);
  useEffect(() => void outbox.set(sid, held), [sid, held]);
  // On this device's disk: a moment after the last letter, and at once when the page goes away.
  useEffect(() => {
    const save = () =>
      writeDraft(sid, {
        text,
        ...(note ? { note } : {}),
        chips: chips.filter((c) => c.path || c.text).map(({ name, size, path, text }) => ({ name, size, path, text })),
        held: held.map(({ id, text, words, at, accepted, note }) => ({ id, text, words, at, accepted, note })),
      });
    const t = setTimeout(save, 250);
    window.addEventListener("pagehide", save);
    return () => (clearTimeout(t), save(), window.removeEventListener("pagehide", save));
  }, [sid, text, note, chips, held]);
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
    if (sentPrompts.length) (setQueue((q) => reconcile(q, sentPrompts)), setHeld((h) => reconcile(h, sentPrompts)));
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
  // Chats of other tabs and the one behind its own terminal lie at the same place: only the one that is seen takes it.
  const seen = useRef(false);
  seen.current = useWallShown() && !covered;
  useEffect(
    () =>
      platform.onFileDrop?.((d) => {
        const r = area.current?.getBoundingClientRect();
        if (!seen.current || !r || d.x < r.left || d.x > r.right || d.y < r.top || d.y > r.bottom) return;
        insert(d.paths.map(pathToken).join(" "));
      }),
    [platform, area, insert],
  );
  useEffect(() => {
    // (It names no receiver: the field with the keyboard is meant.)
    const on = (e: Event) => seen.current && area.current?.contains(document.activeElement) && addFiles([(e as CustomEvent<File>).detail]);
    window.addEventListener("na-paste-image", on);
    return () => window.removeEventListener("na-paste-image", on);
  }, [addFiles, area]);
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
    const id = `h${heldId++}`;
    setQueue((q) => addQueued(q, t, Date.now(), { id, ...(files.length ? { words, files } : {}) }));
    return () => setQueue((q) => q.filter((x) => x.id !== id));
  }, []);
  /** Messages that did not reach Claude, back in the field with their files. */
  const giveBack = useCallback(
    (list: readonly Queued[], first = false) => {
      if (!list.length) return;
      const words = list.map((x) => x.words ?? bare(x.text));
      setText(first ? joinDraft(words, last.current) : [last.current.trim(), ...words].filter(Boolean).join("\n"));
      const files = list.flatMap((x) => (x.files ?? []) as Chip[]);
      if (files.length) setChips((c) => [...c, ...files.map((b) => ({ ...b, url: b.url ? URL.createObjectURL(b.file) : "" }))]);
    },
    [setText],
  );
  const hold = useCallback(
    (text: string, words: string) => {
      const item: Held = { id: `h${heldId++}`, text: text.trim(), words, at: Date.now(), accepted: false, files: shown.current, ...(noted.current ? { note: true } : {}) };
      const drop = () => setHeld((h) => h.filter((x) => x.id !== item.id));
      setHeld((h) => [...h, item]);
      return {
        taken: () => setHeld((h) => h.map((x) => (x.id === item.id ? { ...x, accepted: true } : x))),
        done: drop,
        back: (e: unknown) => {
          // A lost connection says nothing about the message: it may be with Claude.
          if (!(e instanceof RequestError) && /lost/.test(String((e as Error)?.message))) return setHeld((h) => h.map((x) => (x.id === item.id ? { ...x, unsure: Date.now() } : x)));
          drop();
          giveBack([item], true);
          if (item.note) setNote(true);
        },
      };
    },
    [giveBack],
  );
  const takeBack = useCallback(
    (list: Queued[]) => {
      giveBack(list);
      const ids = new Set(list.map((x) => norm(x.text)));
      setHeld((h) => h.filter((x) => !ids.has(norm(x.text))));
      setQueue((q) => q.filter((x) => !list.includes(x)));
    },
    [giveBack],
  );
  // What was sent and never seen: it goes back when the session ends, or when a reload or a lost
  // connection cut it off. (After the end the transcript may still bring the last one.)
  useEffect(() => {
    if (!ready || !held.length) return;
    const look = () => {
      const { back, keep } = settleHeld(held, { alive, queued: queuedNow.current.map((x) => x.text), now: Date.now() });
      if (keep.length === held.length) return;
      setHeld((h) => h.filter((x) => keep.includes(x) || !held.includes(x)));
      giveBack(back, true);
    };
    if (alive) {
      const t = setInterval(look, 1000);
      return () => clearInterval(t);
    }
    const t = setTimeout(look, 1200);
    return () => clearTimeout(t);
  }, [alive, ready, held, giveBack]);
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
      hold,
      takeBack,
      modes: shownModes ? new Set(modes) : NO_MODES,
      rewindOpen,
      setRewindOpen,
    }),
    [text, setText, insert, note, chips, addFiles, addPaste, unfold, outgoing, retryChip, removeChip, sent, noteDone, queued, noteQueued, hold, takeBack, modes, shownModes, rewindOpen],
  );
}

const NO_MODES: ReadonlySet<string> = new Set();
