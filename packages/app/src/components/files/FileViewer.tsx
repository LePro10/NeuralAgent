// Files explorer (D68): one open file. Code and text with line numbers (CodeView, which stays smooth
// for a 4 MB log), Markdown rendered (with its source a tap away), pictures, PDFs (inline where the
// browser shows them), audio and video; anything else as a card to open, show, download or share.
// Big text opens with its first part. Text is edited in Fluid Goo's CodeEditor and saved; a file
// changed on the computer meanwhile is never overwritten without asking, and what was typed and not
// saved is never lost by leaving (drafts.ts).
//
// Files come from projects and are not trusted: they are shown as text, as `<img>` (no script in an SVG
// runs there), as audio or video, and a PDF in WebKit's own viewer, always as `application/pdf`. An HTML
// file is only ever text here.
import type { DaemonClient, FileEntry } from "@neuralagent/protocol";
import { RequestError } from "@neuralagent/protocol";
import { Answers, inOrder, toast } from "@neuralagent/ui";
import {
  ArrowTriangleBranchIcon,
  Banner,
  Button,
  CheckmarkIcon,
  CodeEditor,
  EllipsisIcon,
  EmptyState,
  Menu,
  NavigationBarButton,
  NavigationBarGroup,
  PencilIcon,
  Skeleton,
  Spinner,
  XmarkIcon,
  cx,
  fileSymbolFor,
  type CodeEditorHandle,
  type MenuEntry,
} from "fluid-goo";
import { Dialog } from "../Dialog";
import { ArrowClockwiseIcon, ChevronLeftForwardslashChevronRightIcon, DocTextIcon, Line3HorizontalIcon } from "fluid-goo";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { writeClipboard } from "../../lib/clipboard";
import { hostOf, pageSays } from "../../lib/previewBridge";
import { useClient, usePlatform } from "../../lib/store";
import { Markdown } from "../claude/Markdown";
import { useBackCloses } from "../phone/overlay";
import { useOnScreen } from "../workspace/onScreen";
import type { FileActions, Fetch } from "./actions";
import { readPiece, readWhole, saveText } from "./api";
import { CodeView } from "./CodeView";
import { draftKey, outText, useDrafts } from "./drafts";
import { useFile, useFolder, useFilesStamp } from "./hooks";
import { showFileChange } from "../ChangesSheet";
import { MAX_MEDIA, MAX_TEXT, dirOf, formatDate, formatSize, kindOf, langOf, lineCount, linesText, linkedPath, relativeLinks } from "./model";
import { useFilePrefs } from "./prefs";

/** How the viewer is framed: a phone page or the desktop pane's right side. */
export type ViewerChrome = (p: { title: string; eyebrow: string; /** Why it cannot be edited: always said. */ note?: string; tools: ReactNode; body: ReactNode; editing: boolean }) => ReactNode;

export function FileViewer({
  path,
  workspaceId,
  phone,
  actions,
  chrome,
  onShown,
  onOpenFile,
}: {
  path: string;
  workspaceId: string;
  phone: boolean;
  actions: FileActions;
  chrome: ViewerChrome;
  /** Told which file stands here: while the next one is read (a moment) it is still the one before. */
  onShown?: (path: string | null) => void;
  /** A link in a Markdown file to another file. */
  onOpenFile?: (path: string) => void;
}) {
  const client = useClient();
  const platform = usePlatform();
  const seen = useOnScreen();
  const { file, shown, error, gone, progress, loadAll, fetchBlob, reload, replace } = useFile(path, seen ? (platform.kind === "desktop" ? 2000 : 6000) : 0);
  useLayoutEffect(() => onShown?.(shown), [shown, onShown]);
  const changed = useChangedState(workspaceId, shown ?? path, file?.head);
  const prefs = useFilePrefs();
  const wrap = prefs.wrap ?? phone;
  const [source, setSource] = useState(false);
  const at = shown ?? path;
  const key = draftKey(workspaceId, at);
  const draft = useDrafts((d) => d.all[key]);
  const setDraft = useDrafts((d) => d.set);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [discard, setDiscard] = useState(false);
  const editor = useRef<CodeEditorHandle>(null);
  const reading = useRef<HTMLDivElement>(null);
  /** How far down it was scrolled when reading became writing, or the other way round. */
  const place = useRef(0);
  useBackCloses(conflict, () => setConflict(false));
  useBackCloses(discard, () => setDiscard(false));
  useEffect(() => setSource(false), [at]);

  const name = file?.head.name ?? at.split("/").pop() ?? at;
  const editing = !!draft && !!file;
  const dirty = !!draft?.dirty;
  const entry: Pick<FileEntry, "path" | "name" | "dir" | "size"> = { path: file?.head.path ?? at, name, dir: false, size: file?.head.size ?? 0 };
  const canEdit = !!file && file.head.writable && file.text !== null && file.head.size <= MAX_TEXT && file.kind !== "binary" && !file.lossy;
  const plain = file?.text?.replace(/\r\n/g, "\n") ?? "";
  const type = (text: string) => draft && setDraft(key, { ...draft, text, dirty: text !== plain });

  // An agent changed the file under the editor. Nothing typed yet: the editor shows the new one. With words typed
  // `file` is their version (what Discard leads to), and the row says that there is one.
  const theirs = !!file && !!draft && !saving && file.src === at && file.head.mtime !== draft.mtime;
  useEffect(() => {
    if (!theirs || !file.complete || (draft.dirty && draft.text !== plain)) return;
    const el = editor.current?.textarea;
    stand.current = { caret: el?.selectionStart ?? 0, top: scrollerOf(el)?.scrollTop ?? 0 };
    setDraft(key, { text: plain, mtime: file.head.mtime, crlf: file.text?.includes("\r\n"), dirty: false });
  });
  // (Another text in the field sends the caret to its end.)
  const stand = useRef<{ caret: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const was = stand.current;
    const el = editor.current?.textarea;
    if (!was || !el) return;
    stand.current = null;
    el.setSelectionRange(was.caret, was.caret);
    const box = scrollerOf(el);
    if (box) box.scrollTop = was.top;
  }, [draft?.text]);

  const save = async (force = false) => {
    if (!file || !draft) return;
    setSaving(true);
    try {
      const out = outText(draft);
      const saved = await saveText(client, file.head.path, out, force ? undefined : draft.mtime);
      replace(file.src, out, saved);
      place.current = scrollerOf(editor.current?.textarea)?.scrollTop ?? 0;
      // (What was typed while it was on its way is not saved yet.)
      const now = useDrafts.getState().all[key];
      setDraft(key, now && now.text !== draft.text ? { ...now, mtime: saved.mtime, dirty: true } : undefined);
      toast("Saved", { tone: "success" });
    } catch (e) {
      if (e instanceof RequestError && e.code === "conflict") ask(setConflict);
      else toast((e as Error).message, { tone: "danger" });
    } finally {
      setSaving(false);
    }
  };
  const startEdit = () => {
    if (!file) return;
    if (!file.complete) {
      loadAll();
      toast("Loading the whole file first…", { tone: "neutral" });
      return;
    }
    // Writing goes on where reading was: the same lines in view, the caret in the first of them.
    const from = scrollerOf(reading.current);
    place.current = from?.scrollTop ?? 0;
    const box = from?.getBoundingClientRect();
    const line = box && place.current ? document.elementFromPoint(box.left + box.width / 2, box.top + 24)?.closest<HTMLElement>(".fv-line")?.dataset.n : undefined;
    const n = Number(line ?? 1) - 1;
    const caret = n > 0 ? plain.split("\n", n).join("\n").length + 1 : 0;
    setDraft(key, { text: plain, mtime: file.head.mtime, crlf: file.text?.includes("\r\n"), dirty: false });
    setTimeout(() => {
      editor.current?.textarea?.setSelectionRange(caret, caret);
      editor.current?.focus();
    }, 0);
  };
  const leaveEdit = () => {
    place.current = scrollerOf(editor.current?.textarea)?.scrollTop ?? 0;
    setDraft(key, undefined);
  };
  /** A question about the text: the keyboard goes back into it after "Cancel", "Keep editing" and Escape. */
  const ask = (open: (o: boolean) => void) => {
    editor.current?.focus();
    open(true);
  };
  // Saved or discarded, the editor is gone: the keyboard stays with the file.
  const home = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (editing) home.current = editor.current?.textarea?.closest<HTMLElement>("[tabindex='-1']") ?? null;
    else if (home.current) {
      const to = home.current;
      home.current = null;
      // (Or still with the question that was answered.)
      requestAnimationFrame(() => (document.activeElement === document.body || document.activeElement?.closest("[role=dialog], [role=alertdialog]")) && to.focus({ preventScroll: true }));
    }
  }, [editing]);
  const wasEditing = useRef(editing);
  useLayoutEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    const box = scrollerOf(editing ? editor.current?.textarea : reading.current);
    if (box) box.scrollTop = place.current;
  }, [editing]);
  useLeaving(key, name, !phone, () => void saveKept(client, key, at, name));
  // Once a "load all" for editing lands, editing can start.
  const wantEdit = useRef<string | null>(null);
  useEffect(() => {
    if (wantEdit.current !== entry.path) wantEdit.current = null; // (another file was chosen before it was here)
    if (wantEdit.current && file?.complete) {
      wantEdit.current = null;
      if (canEdit) startEdit();
      else toast("This file is not plain UTF-8 text, so it is not edited here", { tone: "neutral" });
    }
  });

  const eyebrow = !file
    ? ""
    : [formatSize(file.head.size), file.text !== null && file.complete ? linesText(lineCount(file.text)) : null, formatDate(file.head.mtime)]
        .filter(Boolean)
        .join(" · ");
  const note = !file || file.text === null ? undefined : editing ? (dirty ? (gone ? "Not saved, deleted on disk" : theirs ? "Not saved, changed on disk" : "Not saved") : undefined) : file.lossy ? `${file.encoding ?? "Not UTF-8"}, read-only` : file.head.writable ? undefined : "Read-only";

  const more: MenuEntry[] = [
    ...(file?.text !== null && file?.kind !== "markdown" && !editing ? [{ label: wrap ? "Don't wrap lines" : "Wrap lines", icon: <Line3HorizontalIcon />, onSelect: () => prefs.setWrap(!wrap) }] : []),
    ...(file?.kind === "markdown" && !editing
      ? [{ label: source ? "Show formatted" : "Show source", icon: source ? <DocTextIcon /> : <ChevronLeftForwardslashChevronRightIcon />, onSelect: () => setSource(!source) }]
      : []),
    { label: "Reload", icon: <ArrowClockwiseIcon />, disabled: editing, onSelect: reload },
    { separator: true },
    ...actions.menu(entry, file?.blob ? async () => file.blob! : fetchBlob),
  ];
  const edit = () => ((wantEdit.current = file!.complete ? null : entry.path), startEdit());
  const cancel = () => (dirty ? ask(setDiscard) : leaveEdit());

  /** WebKit gives a pressed button no keyboard: it has it before the sheet opens, and gets it back. */
  const changes = (from: HTMLElement) => (from.focus(), showFileChange(workspaceId, entry.path));

  const tools = phone ? (
    editing ? (
      <NavigationBarGroup>
        <Answers
          yes={<NavigationBarButton icon={saving ? <Spinner size="sm" /> : <CheckmarkIcon />} aria-label="Save" prominent={dirty} disabled={!dirty || saving} onClick={() => void save()} />}
          out={<NavigationBarButton icon={<XmarkIcon />} aria-label="Cancel" onClick={cancel} />}
        />
      </NavigationBarGroup>
    ) : (
      <NavigationBarGroup>
        {changed && <NavigationBarButton icon={<ArrowTriangleBranchIcon />} aria-label="Show changes" onClick={(e) => changes(e.currentTarget)} />}
        {canEdit && <NavigationBarButton icon={<PencilIcon />} aria-label="Edit" onClick={edit} />}
        <Menu aria-label={`More for ${name}`} items={more} trigger={<NavigationBarButton icon={<EllipsisIcon />} aria-label={`More for ${name}`} />} />
      </NavigationBarGroup>
    )
  ) : editing ? (
    <Answers
      yes={
        <Button size="sm" variant="primary" loading={saving} disabled={!dirty} onClick={() => void save()}>
          Save
        </Button>
      }
      out={
        <Button size="sm" variant="ghost" onClick={cancel}>
          Cancel
        </Button>
      }
    />
  ) : (
    <>
      {changed && (
        <Button size="sm" variant="ghost" className="na-file__changes" leadingIcon={<ArrowTriangleBranchIcon />} aria-label="Show changes" title="Show changes" onClick={(e) => changes(e.currentTarget)}>
          Changes
        </Button>
      )}
      {canEdit && <Button size="sm" variant="ghost" leadingIcon={<PencilIcon />} aria-label="Edit" title="Edit" onClick={edit} />}
      <Menu aria-label={`More for ${name}`} items={more} trigger={<Button size="sm" variant="ghost" leadingIcon={<EllipsisIcon />} aria-label={`More for ${name}`} title="More" />} />
    </>
  );

  /** Sound or film this browser cannot play: it gets the card. */
  const [dead, setDead] = useState<string | null>(null);
  const picture = useCallback(({ src, alt }: { src: string; alt?: string }) => <FilePicture from={at} src={src} alt={alt ?? ""} />, [at]);
  const followLink = (e: MouseEvent) => {
    const to = linkedPath(at, (e.target as Element).closest("a[href]")?.getAttribute("href") ?? "");
    if (!to || !onOpenFile) return;
    e.preventDefault();
    e.stopPropagation();
    onOpenFile(to);
  };

  let body: ReactNode;
  if (!shown) body = null;
  else if ((error && !file) || (gone && !dirty)) {
    body = (
      <EmptyState
        tone="error"
        size={phone ? "md" : "sm"}
        title={gone ? "This file is gone" : "This file cannot be opened"}
        description={gone ? "It was deleted or moved on the computer." : error}
        actions={
          <>
            <Button size="sm" variant="soft" onClick={reload}>
              Try again
            </Button>
            {/* The file is gone, the words typed into it are not. */}
            {draft?.dirty && (
              <Button size="sm" variant="soft" onClick={() => void writeClipboard(draft.text, platform).then((ok) => ok && toast("Copied"))}>
                Copy what you typed
              </Button>
            )}
          </>
        }
      />
    );
  } else if (!file) {
    body = (
      <div className="na-file__loading">
        <Skeleton lines={10} label="Loading the file" />
      </div>
    );
  } else if (editing) {
    body = (
      <CodeEditor
        ref={editor}
        className="na-file__editor"
        value={draft.text}
        onValueChange={type}
        onSave={() => dirty && void save()}
        language={langOf(name) || "text"}
        wrap={wrap}
        height="100%"
        aria-label={`Edit ${name}`}
      />
    );
  } else if (file.text !== null) {
    const partial = !file.complete;
    body = (
      <>
        {partial && (
          <Banner
            tone="info"
            size="sm"
            className="na-file__partial"
            actions={
              progress ? undefined : file.head.size <= MAX_TEXT ? (
                <Button size="sm" variant="soft" onClick={loadAll}>
                  Load all
                </Button>
              ) : (
                <Button size="sm" variant="soft" onClick={() => actions.give(entry, fetchBlob)}>
                  {platform.kind === "desktop" ? "Save a copy" : "Download"}
                </Button>
              )
            }
          >
            {progress
              ? `Loading… ${formatSize(progress.done)} of ${formatSize(progress.total)}`
              : `Showing the first ${formatSize(file.head.data.length ? Math.floor((file.head.data.length * 3) / 4) : 0)} of ${formatSize(file.head.size)}.`}
          </Banner>
        )}
        {file.kind === "markdown" && !source ? (
          <div className="na-file__md" onClickCapture={followLink}>
            <Markdown text={relativeLinks(file.text)} renderImage={picture} />
          </div>
        ) : (
          <div ref={reading} className={cx("na-file__code", !wrap && "na-file__code--scroll")}>
            <CodeView text={file.text} lang={file.kind === "markdown" ? "" : langOf(name)} wrap={wrap} />
          </div>
        )}
      </>
    );
  } else if (file.url && file.kind === "image") {
    body = <Picture key={at} src={file.url} name={name} />;
  } else if (file.url && file.kind === "pdf" && !phone && platform.kind !== "android") {
    body = <Pdf key={file.url} src={file.url} name={name} />;
  } else if (file.url && file.url !== dead && file.kind === "audio") {
    body = (
      <div className="na-file__media">
        <audio key={file.url} src={file.url} controls className="na-file__audio" onError={() => setDead(file.url)} />
      </div>
    );
  } else if (file.url && file.url !== dead && file.kind === "video") {
    body = (
      <div className="na-file__media">
        {/* (`#t`: WebKit draws the first picture only when it is asked for a time.) */}
        <video key={file.url} src={`${file.url}#t=0.001`} controls playsInline preload="auto" className="na-file__image" onError={() => setDead(file.url)} />
      </div>
    );
  } else if (progress || (file.kind !== "binary" && file.head.size <= MAX_MEDIA && !file.url)) {
    body = (
      <div className="na-file__media na-file__media--wait">
        <Spinner />
        {progress && `${formatSize(progress.done)} of ${formatSize(progress.total)}`}
      </div>
    );
  } else {
    body = <FileCard name={name} size={file.head.size} entry={entry} phone={phone} actions={actions} fetch={file.blob ? async () => file.blob! : fetchBlob} />;
  }

  return (
    <>
      {chrome({ title: name, eyebrow, note, tools, body, editing })}
      {actions.sheet}
      <Dialog
        open={conflict}
        onOpenChange={setConflict}
        size="sm"
        title="The file changed on the computer"
        description="Someone (maybe an agent) changed it since you opened it. Saving replaces their version with yours."
        actions={inOrder({ label: "Replace", variant: "destructive", onClick: () => save(true) }, { label: "Cancel" })}
      />
      <Dialog
        open={discard}
        onOpenChange={setDiscard}
        size="sm"
        title="Discard your changes?"
        actions={inOrder({ label: "Discard", variant: "destructive", onClick: leaveEdit }, { label: "Keep editing" })}
      />
    </>
  );
}

/** What scrolls the text of the open file up and down in the desktop's pane: the pane's body, or the editor's own box. */
const scrollerOf = (el: Element | null | undefined) => el?.closest<HTMLElement>(".fg-code-editor__vscroll, .na-files .na-file__body");

/** True when git says the file differs from the last commit (its folder's listing, read again when the file or git moved). */
function useChangedState(workspaceId: string, path: string, head: { path: string; mtime: number } | undefined): boolean {
  const { listing, reload } = useFolder(dirOf(path), true);
  const git = useFilesStamp(workspaceId);
  const stamp = `${path} ${head?.mtime ?? ""} ${git}`;
  const was = useRef(stamp);
  useEffect(() => {
    if (was.current === stamp) return;
    // (Another file, not another version of this one: its folder is read as it opens.)
    const same = was.current.startsWith(`${path} `) && !was.current.startsWith(`${path}  `);
    was.current = stamp;
    if (same) reload();
  }, [stamp, path, reload]);
  return !!listing?.entries.find((e) => e.path === path || e.path === head?.path)?.git;
}

/** Leaving a file with words in it that are not saved: they stay, and that is said (once per draft). */
function useLeaving(key: string, name: string, on: boolean, save: () => void) {
  // Each file's own name and way to save: the viewer stays while another file comes into it.
  const latest = useRef({ key, name, save });
  if (latest.current.key !== key) latest.current = { key, name, save };
  else Object.assign(latest.current, { name, save });
  const seen = useOnScreen();
  const there = useRef(seen);
  there.current = seen;
  useEffect(() => {
    if (!on) return;
    const now = latest.current;
    return () => {
      const d = useDrafts.getState().all[key];
      if (!d) return void told.delete(key);
      if (!d.dirty) return useDrafts.getState().set(key, undefined); // opened to edit, nothing typed
      if (there.current && !told.has(key)) toast(`${now.name} is not saved. Your changes are kept.`, { undo: now.save, actionLabel: "Save", tone: "neutral" });
      told.add(key);
    };
  }, [key, on]);
}
const told = new Set<string>();

/** Saves a draft whose file is no longer open. */
async function saveKept(client: DaemonClient, key: string, path: string, name: string) {
  const d = useDrafts.getState().all[key];
  if (!d) return;
  try {
    await saveText(client, path, outText(d), d.mtime);
    if (useDrafts.getState().all[key]?.text === d.text) useDrafts.getState().set(key, undefined);
    toast("Saved", { tone: "success" });
  } catch (e) {
    toast(e instanceof RequestError && e.code === "conflict" ? `${name} changed on the computer. Open it to decide.` : (e as Error).message, { tone: "danger" });
  }
}

/**
 * WebKit's own viewer in a frame. (A frame with `sandbox` shows no PDF.) A link in the file would load a page of the
 * web in its place, and that page could lead this whole window away: as soon as the frame shows anything else, the
 * file is back, and the page is offered to the browser.
 */
function Pdf({ src, name }: { src: string; name: string }) {
  const platform = usePlatform();
  const frame = useRef<HTMLIFrameElement>(null);
  const [n, setN] = useState(0);
  const loads = useRef(0);
  useEffect(() => {
    loads.current = 0;
    // The desktop app hears of a page before anything in it runs (src-tauri/src/preview.js).
    const on = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const says = pageSays(e.data);
      if (!says || !("url" in says)) return;
      setN(n + 1);
      toast(`This file leads to ${hostOf(says.url)}`, { tone: "neutral", actionLabel: "Open in browser", undo: () => platform.openExternal(says.url) });
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [n, platform]);
  return <iframe key={n} ref={frame} src={src} title={name} className="na-file__pdf" onLoad={() => ++loads.current > 1 && setN(n + 1)} />;
}

/** A picture, fitted into the pane; one that is larger opens in its own size with a click. */
function Picture({ src, name }: { src: string; name: string }) {
  const img = useRef<HTMLImageElement>(null);
  const [larger, setLarger] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const el = img.current;
    if (!el || full) return;
    const ro = new ResizeObserver(() => setLarger(el.naturalWidth > el.clientWidth + 1 || el.naturalHeight > el.clientHeight + 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [full]);
  return (
    <div className="na-file__media" data-full={full || undefined}>
      <button type="button" className="na-file__zoom" data-larger={larger || undefined} disabled={!larger && !full} aria-label={full ? "Fit into the pane" : `${name}, show in full size`} onClick={() => setFull(!full)}>
        <img ref={img} src={src} alt={name} className="na-file__image" />
      </button>
    </div>
  );
}

/** A picture a Markdown file shows from beside it. Ones on the web are not fetched: opening a file tells nobody. */
function FilePicture({ from, src, alt }: { from: string; src: string; alt: string }) {
  const client = useClient();
  const path = linkedPath(from, src);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    const ac = new AbortController();
    let made: string | null = null;
    readPiece(client, path, 0)
      .then(async (first) => {
        if (kindOf(first.name, first.mime, first.text) !== "image" || first.size > MAX_MEDIA) return;
        const { blob } = await readWhole(client, path, { first, signal: ac.signal });
        if (!ac.signal.aborted) setUrl((made = URL.createObjectURL(blob)));
      })
      .catch(() => {});
    return () => {
      ac.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [client, path]);
  if (url) return <img src={url} alt={alt} />;
  if (!path && /^https?:/i.test(src)) return <a href={src}>{alt || src}</a>;
  return <span className="na-file__noimage">{alt || src}</span>;
}

/** Files the viewer cannot show (or too big to fetch): what you can do with them instead. */
function FileCard({ name, size, entry, phone, actions, fetch }: { name: string; size: number; entry: Pick<FileEntry, "path" | "name" | "dir" | "size">; phone: boolean; actions: FileActions; fetch: Fetch }) {
  const platform = usePlatform();
  const Glyph = fileSymbolFor(name);
  const local = platform.kind === "desktop" && !!platform.openPath;
  const share = !!platform.shareFile || (phone && typeof navigator !== "undefined" && "share" in navigator);
  const fail = (e: Error) => void toast(e.message, { tone: "danger" });
  return (
    <EmptyState
      icon={<Glyph />}
      size={phone ? "md" : "sm"}
      title={name}
      description={`${formatSize(size)} · ${local ? "Opens in its own app." : "This device can open it in another app."}`}
      actions={
        local ? (
          <>
            <Button size="sm" onClick={() => void platform.openPath!(entry.path).catch(fail)}>
              Open
            </Button>
            {platform.revealPath && (
              <Button size="sm" variant="soft" onClick={() => void platform.revealPath!(entry.path).catch(fail)}>
                Show in Finder
              </Button>
            )}
          </>
        ) : (
          <Button size="sm" onClick={() => actions.give(entry, fetch)}>
            {share ? "Open or share" : "Download"}
          </Button>
        )
      }
    />
  );
}
