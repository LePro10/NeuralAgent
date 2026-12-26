// Files explorer (D68): one open file. Code and text with line numbers (CodeView, which stays smooth
// for a 4 MB log), Markdown rendered (with its source a tap away), pictures, PDFs (inline where the
// browser shows them), audio and video; anything else as a card to open, show, download or share.
// Big text opens with its first part. Text is edited in Fluid Goo's CodeEditor and saved; a file
// changed on the computer meanwhile is never overwritten without asking.
import type { FileEntry } from "@neuralagent/protocol";
import { RequestError } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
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
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useClient, usePlatform } from "../../lib/store";
import { Markdown } from "../claude/Markdown";
import { useBackCloses } from "../phone/overlay";
import type { FileActions, Fetch } from "./actions";
import { saveText } from "./api";
import { CodeView } from "./CodeView";
import { useFile, useFolder } from "./hooks";
import { showFileChange } from "../ChangesSheet";
import { MAX_MEDIA, MAX_TEXT, dirOf, formatDate, formatSize, langOf, lineCount } from "./model";
import { useFilePrefs } from "./prefs";

/** How the viewer is framed: a phone page or the desktop pane's right side. */
export type ViewerChrome = (p: { title: string; eyebrow: string; tools: ReactNode; body: ReactNode; editing: boolean }) => ReactNode;

export function FileViewer({ path, workspaceId, phone, actions, chrome }: { path: string; workspaceId: string; phone: boolean; actions: FileActions; chrome: ViewerChrome }) {
  const changed = useChangedState(path);
  const client = useClient();
  const platform = usePlatform();
  const { file, error, progress, loadAll, fetchBlob, reload, replace } = useFile(path);
  const prefs = useFilePrefs();
  const wrap = prefs.wrap ?? phone;
  const [source, setSource] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [discard, setDiscard] = useState(false);
  const editor = useRef<CodeEditorHandle>(null);
  useBackCloses(conflict, () => setConflict(false));
  useBackCloses(discard, () => setDiscard(false));
  useEffect(() => {
    setDraft(null);
    setSource(false);
  }, [path]);

  const name = file?.head.name ?? path.split("/").pop() ?? path;
  const editing = draft !== null;
  const dirty = editing && draft !== file?.text?.replace(/\r\n/g, "\n");
  const entry: Pick<FileEntry, "path" | "name" | "dir" | "size"> = { path: file?.head.path ?? path, name, dir: false, size: file?.head.size ?? 0 };
  const canEdit = !!file && file.head.writable && file.text !== null && file.head.size <= MAX_TEXT && file.kind !== "binary" && !file.lossy;

  const save = async (force = false) => {
    if (!file || draft === null) return;
    setSaving(true);
    try {
      // The editor's line ends are "\n": a file with Windows line ends keeps them.
      const out = file.text?.includes("\r\n") ? draft.replace(/\r?\n/g, "\r\n") : draft;
      const saved = await saveText(client, file.head.path, out, force ? undefined : file.head.mtime);
      replace(out, saved);
      setDraft(null);
      toast("Saved", { tone: "success" });
    } catch (e) {
      if (e instanceof RequestError && e.code === "conflict") setConflict(true);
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
    setDraft((file.text ?? "").replace(/\r\n/g, "\n"));
    setTimeout(() => editor.current?.focus(), 0);
  };
  // Once a "load all" for editing lands, editing can start.
  const wantEdit = useRef(false);
  useEffect(() => {
    if (wantEdit.current && file?.complete) {
      wantEdit.current = false;
      if (canEdit) startEdit();
      else toast("This file is not plain UTF-8 text, so it is not edited here", { tone: "neutral" });
    }
  });

  const eyebrow = !file
    ? ""
    : [formatSize(file.head.size), file.text !== null && file.complete ? `${lineCount(file.text).toLocaleString()} lines` : null, formatDate(file.head.mtime), file.lossy ? `${file.encoding ?? "not UTF-8"}, read-only` : file.head.writable ? null : "read-only"]
        .filter(Boolean)
        .join(" · ");

  const more: MenuEntry[] = [
    ...(file?.text !== null && file?.kind !== "markdown" && !editing ? [{ label: wrap ? "Don't wrap lines" : "Wrap lines", icon: <Line3HorizontalIcon />, onSelect: () => prefs.setWrap(!wrap) }] : []),
    ...(file?.kind === "markdown" && !editing
      ? [{ label: source ? "Show formatted" : "Show source", icon: source ? <DocTextIcon /> : <ChevronLeftForwardslashChevronRightIcon />, onSelect: () => setSource(!source) }]
      : []),
    { label: "Reload", icon: <ArrowClockwiseIcon />, disabled: editing, onSelect: reload },
    { separator: true },
    ...actions.menu(entry, file?.blob ? async () => file.blob! : fetchBlob),
  ];
  const edit = () => ((wantEdit.current = !file!.complete), startEdit());
  const cancel = () => (dirty ? setDiscard(true) : setDraft(null));

  const tools = phone ? (
    editing ? (
      <NavigationBarGroup>
        <NavigationBarButton icon={<XmarkIcon />} aria-label="Cancel" onClick={cancel} />
        <NavigationBarButton icon={saving ? <Spinner size="sm" /> : <CheckmarkIcon />} aria-label="Save" prominent={dirty} disabled={!dirty || saving} onClick={() => void save()} />
      </NavigationBarGroup>
    ) : (
      <NavigationBarGroup>
        {changed && <NavigationBarButton icon={<ArrowTriangleBranchIcon />} aria-label="Show changes" onClick={() => showFileChange(workspaceId, entry.path)} />}
        {canEdit && <NavigationBarButton icon={<PencilIcon />} aria-label="Edit" onClick={edit} />}
        <Menu aria-label={`More for ${name}`} items={more} trigger={<NavigationBarButton icon={<EllipsisIcon />} aria-label={`More for ${name}`} />} />
      </NavigationBarGroup>
    )
  ) : editing ? (
    <>
      <Button size="sm" variant="ghost" onClick={cancel}>
        Cancel
      </Button>
      <Button size="sm" variant="primary" loading={saving} disabled={!dirty} onClick={() => void save()}>
        Save
      </Button>
    </>
  ) : (
    <>
      {changed && (
        <Button size="sm" variant="ghost" leadingIcon={<ArrowTriangleBranchIcon />} aria-label="Show changes" title="Show changes" onClick={() => showFileChange(workspaceId, entry.path)}>
          Changes
        </Button>
      )}
      {canEdit && <Button size="sm" variant="ghost" leadingIcon={<PencilIcon />} aria-label="Edit" title="Edit" onClick={edit} />}
      <Menu aria-label={`More for ${name}`} items={more} trigger={<Button size="sm" variant="ghost" leadingIcon={<EllipsisIcon />} aria-label={`More for ${name}`} title="More" />} />
    </>
  );

  let body: ReactNode;
  if (error && !file) {
    body = (
      <EmptyState
        tone="error"
        size={phone ? "md" : "sm"}
        title="This file cannot be opened"
        description={error}
        actions={
          <Button size="sm" variant="soft" onClick={reload}>
            Try again
          </Button>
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
        value={draft}
        onValueChange={setDraft}
        onSave={() => dirty && void save()}
        language={langOf(name) || "text"}
        wrap={wrap}
        dirty={dirty}
        minHeight={320}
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
          <div className="na-file__md">
            <Markdown text={file.text} />
          </div>
        ) : (
          <div className={cx("na-file__code", !wrap && "na-file__code--scroll")}>
            <CodeView text={file.text} lang={file.kind === "markdown" ? "" : langOf(name)} wrap={wrap} />
          </div>
        )}
      </>
    );
  } else if (file.url && file.kind === "image") {
    body = (
      <div className="na-file__media">
        <img src={file.url} alt={name} className="na-file__image" />
      </div>
    );
  } else if (file.url && file.kind === "pdf" && !phone && platform.kind !== "android") {
    body = <iframe src={file.url} title={name} className="na-file__pdf" />;
  } else if (file.url && file.kind === "audio") {
    body = (
      <div className="na-file__media">
        <audio src={file.url} controls className="na-file__audio" />
      </div>
    );
  } else if (file.url && file.kind === "video") {
    body = (
      <div className="na-file__media">
        <video src={file.url} controls playsInline className="na-file__image" />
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
      {chrome({ title: name, eyebrow, tools, body, editing })}
      {actions.sheet}
      <Dialog
        open={conflict}
        onOpenChange={setConflict}
        size="sm"
        title="The file changed on the computer"
        description="Someone (maybe an agent) changed it since you opened it. Saving replaces their version with yours."
        actions={[{ label: "Cancel" }, { label: "Replace with mine", variant: "destructive", onClick: () => save(true) }]}
      />
      <Dialog
        open={discard}
        onOpenChange={setDiscard}
        size="sm"
        title="Discard your changes?"
        actions={[{ label: "Keep editing" }, { label: "Discard", variant: "destructive", onClick: () => setDraft(null) }]}
      />
    </>
  );
}

/** True when git says the file differs from the last commit (its folder's listing, kept from the list). */
function useChangedState(path: string): boolean {
  const { listing } = useFolder(dirOf(path), true);
  return !!listing?.entries.find((e) => e.path === path || e.name === path.slice(path.lastIndexOf("/") + 1))?.git;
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
