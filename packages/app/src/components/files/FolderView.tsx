// Files explorer: one folder. A filter field (and a name search through everything below) and the view
// options (sort, hidden files, add files, refresh; in the desktop pane both sit in its one control
// row), then the entries as Fluid Goo's Files-app list: folders first, git marks, date and size; on the
// desktop one line each, as in Finder. Right-click (desktop) or touch-and-hold (phone) opens the entry's
// actions; on the desktop the arrow keys and a name's first letters move between rows, and the list keeps
// the keyboard from folder to folder. Styles: files.css.
import type { FileEntry, FileListing } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import {
  Button,
  EllipsisIcon,
  EmptyState,
  FileList,
  FileListItem,
  LinkIcon,
  LockFillIcon,
  MagnifyingglassIcon,
  ArrowUpArrowDownIcon,
  Menu,
  SearchField,
  Skeleton,
  Spinner,
  cx,
  useContextMenu,
  type MenuEntry,
} from "fluid-goo";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useClient } from "../../lib/store";
import type { FileActions } from "./actions";
import { uploadInto } from "./api";
import { UploadStopped, uploadWords } from "./upload";
import { GitMark } from "./FileIcon";
import { useDrafts, pathOfDraft } from "./drafts";
import { useFileSearch, useFolder } from "./hooks";
import { dirOf, filterEntries, formatDate, formatSize, moveBetween, relPath, type SortKey, sortEntries } from "./model";
import { useFilePrefs } from "./prefs";

const ROWS = 400;

/** Where each folder was scrolled to, so going back lands where you left it. */
const scrolls = new Map<string, number>();

const SORTS: { key: SortKey; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "date", label: "Date modified" },
  { key: "size", label: "Size" },
  { key: "kind", label: "Kind" },
];

export interface FolderViewProps {
  path: string;
  phone: boolean;
  actions: FileActions;
  /** The row that is lit (desktop): the open file, the one just left, the folder just come out of. */
  selected?: string;
  /** Changes when files may have changed: the folder is read again, quietly. */
  stamp?: string;
  onOpenFolder: (path: string) => void;
  onOpenFile: (entry: FileEntry) => void;
  /** Desktop: Backspace / ⌘↑ goes to the folder above. */
  onUp?: () => void;
  /** Desktop: the pane's control row takes search and view options here instead of a row of their own. */
  slot?: HTMLElement | null;
  /** Told what the folder is (crumbs above the list). */
  onListing?: (l: FileListing | null) => void;
}

export function FolderView({ path, phone, actions, selected, stamp, onOpenFolder, onOpenFile, onUp, onListing, slot }: FolderViewProps) {
  const client = useClient();
  const { sort, hidden, setSort, setHidden } = useFilePrefs();
  const { listing, error, late, reload } = useFolder(path, hidden);
  const stamped = useRef(stamp);
  useEffect(() => {
    if (stamped.current === stamp) return;
    stamped.current = stamp;
    reload();
  }, [stamp, reload]);
  const [query, setQuery] = useState("");
  const search = useFileSearch(path, query, hidden);
  const upload = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  useEffect(() => onListing?.(listing), [listing, onListing]);
  // Big folders draw their first rows at once and the rest on request (5000 rows is slow on phones).
  const [limit, setLimit] = useState(ROWS);
  const [finding, setFinding] = useState(false);
  useEffect(() => (setQuery(""), setLimit(ROWS), setFinding(false)), [path]);
  const scroller = useRef<HTMLDivElement>(null);
  const findButton = useRef<HTMLButtonElement>(null);
  const shownPath = listing?.path;
  // The way the list moves: decided when the folder's listing arrives, kept while it stays.
  const way = useRef<{ path?: string; move?: "in" | "out" }>({});
  if (shownPath && way.current.path !== shownPath) way.current = { path: shownPath, move: moveBetween(way.current.path, shownPath) };
  // Keyboard: the focused row leaves with its folder; the list keeps it. Going in by key lands on the first
  // row, coming out on the folder that was left; after a click only the list itself has it.
  const moving = useRef<"keys" | "pointer" | null>(null);
  const byKey = useRef(false);
  const keepFocus = () => {
    const at = document.activeElement;
    if (!phone && (at === document.body || scroller.current?.contains(at))) moving.current = byKey.current ? "keys" : "pointer";
  };
  const rowsOf = () => Array.from(scroller.current?.querySelectorAll<HTMLElement>("[data-row] button.fg-filelist__hit") ?? []);
  const left = useRef(path);
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!shownPath || !box) return; // still reading: wait for the rows
    if (way.current.move === "in") box.scrollTop = 0;
    else box.scrollTop = scrolls.get(shownPath) ?? 0;
    const how = moving.current;
    moving.current = null;
    if (how) {
      const from = way.current.move === "out" ? rowsOf().find((b) => left.current.startsWith(`${shownPath}/${b.closest<HTMLElement>("[data-row]")!.dataset.row}`)) : undefined;
      (from ?? (how === "keys" ? rowsOf()[0] : undefined) ?? box).focus({ preventScroll: true });
      from?.scrollIntoView({ block: "nearest" });
    }
    left.current = shownPath;
  }, [shownPath]);
  const endFinding = (refocus: boolean) => {
    setQuery("");
    setFinding(false);
    if (refocus) requestAnimationFrame(() => findButton.current?.focus({ preventScroll: true }));
  };

  const entries = useMemo(() => filterEntries(sortEntries(listing?.entries ?? [], sort), query), [listing, sort, query]);
  // Search hits that are not already shown (they live deeper).
  const deeper = useMemo(() => (search.results ?? []).filter((e) => dirOf(e.path) !== (listing?.path ?? path)), [search.results, listing, path]);

  const open = (e: FileEntry) => {
    if (e.dir) return keepFocus(), onOpenFolder(e.path);
    // (WebKit gives a clicked button no focus: the arrow keys go on from the row that was opened.)
    if (!phone && !byKey.current) scroller.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(e.name)}"] button`)?.focus({ preventScroll: true });
    onOpenFile(e);
  };
  const up = phone || !onUp ? undefined : () => (keepFocus(), onUp());
  const typed = useRef({ text: "", at: 0 });
  const walk = (ev: KeyboardEvent) => {
    if (phone || ev.target instanceof HTMLInputElement) return;
    const rows = rowsOf();
    const i = rows.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => (ev.preventDefault(), rows[Math.max(0, Math.min(rows.length - 1, n))]?.focus());
    const lit = () => rows.findIndex((b) => b.getAttribute("aria-current") === "true");
    const plain = !ev.metaKey && !ev.ctrlKey && !ev.altKey;
    if (ev.key === "ArrowDown" && plain) go(i < 0 ? Math.max(0, lit()) : i + 1);
    else if (ev.key === "ArrowUp" && plain) go(i < 0 ? Math.max(0, lit()) : i - 1);
    else if (ev.key === "Home") go(0);
    else if (ev.key === "End") go(rows.length - 1);
    else if ((ev.key === "Backspace" || (ev.key === "ArrowUp" && ev.metaKey)) && up) (ev.preventDefault(), ev.stopPropagation(), up());
    else if (ev.key === "/" || (ev.key === "f" && (ev.metaKey || ev.ctrlKey))) (ev.preventDefault(), ev.stopPropagation(), setFinding(true));
    else if (plain && ev.key.length === 1 && ev.key !== " ") {
      // The first letters of a name, as in Finder.
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 800 ? typed.current.text : "") + ev.key.toLowerCase(), at: now };
      const hit = rows.findIndex((b) => b.closest<HTMLElement>("[data-row]")!.dataset.row!.toLowerCase().startsWith(typed.current.text));
      if (hit >= 0) go(hit);
    }
  };
  // Files with words in them that are not saved, and the folders they are in.
  const drafts = useDrafts((d) => d.all);
  const unsaved = useMemo(() => Object.entries(drafts).flatMap(([k, d]) => (d.dirty ? [pathOfDraft(k)] : [])), [drafts]);
  // One context menu for every row: right-click, touch-and-hold, Shift+F10.
  const ctx = useContextMenu<FileEntry>({ items: (e) => actions.menu(e), "aria-label": "File actions" });

  const addFiles = async (files: FileList | null) => {
    if (!files?.length || !listing) return;
    setUploading(true);
    // A big file takes minutes over a phone's link: the toast says how far it is and can stop it.
    const stop = new AbortController();
    const going = { tone: "loading" as const, glyph: "upload" as const, undo: () => stop.abort(), actionLabel: "Stop" };
    const t = toast(`Uploading ${files.length === 1 ? files[0]!.name : `${files.length} files`}…`, going);
    let added = 0;
    try {
      let last: FileEntry | null = null;
      for (const f of Array.from(files)) {
        last = await uploadInto(client, listing.path, f, (done, total) => t.update(`Uploading ${f.name}… ${uploadWords(done, total)}`, going), stop.signal);
        added++;
      }
      t.update(files.length === 1 && last ? `Added ${last.name}` : `Added ${files.length} files`, { tone: "success", glyph: "upload" });
      reload();
    } catch (e) {
      if (e instanceof UploadStopped) {
        t.update(added ? `Stopped. Added ${added} of ${files.length} files.` : "Upload stopped", { tone: "neutral" });
        if (added) reload();
      } else t.update((e as Error).message, { tone: "danger" });
    } finally {
      setUploading(false);
      if (upload.current) upload.current.value = "";
    }
  };

  const options: MenuEntry[] = [
    { heading: "Sort by" },
    ...SORTS.map((s): MenuEntry => {
      const on = sort.key === s.key;
      return {
        label: s.label,
        checked: on,
        radio: true,
        shortcut: on ? (sort.desc ? "↓" : "↑") : undefined,
        onSelect: () => setSort({ key: s.key, desc: on ? !sort.desc : false }),
      };
    }),
    { separator: true },
    { label: "Show hidden files", checked: hidden, onSelect: () => setHidden(!hidden) },
    { separator: true },
    ...(listing?.writable ? [{ label: "Add files from this device…", onSelect: () => upload.current?.click() }] : []),
    { label: "Refresh", onSelect: reload },
  ];

  const files = <input ref={upload} type="file" multiple hidden onChange={(e) => void addFiles(e.target.files)} />;
  const search_ = (
    <SearchField
      value={query}
      onChange={(e) => setQuery(e.currentTarget.value)}
      onClear={() => setQuery("")}
      placeholder={phone ? "Search files" : "Filter or search"}
      aria-label={phone ? "Search files" : "Filter or search"}
      size={phone ? "md" : "sm"}
      shape="capsule"
      wrapperClassName="na-files__search"
      autoFocus={!phone}
      onKeyDown={(e) => {
        if (phone || e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        endFinding(true);
      }}
      onBlur={() => !phone && !query && endFinding(false)}
    />
  );
  // The desktop pane: two quiet buttons in its one row, the field in their place while you search.
  const tools = slot
    ? createPortal(
        <>
          {uploading && <Spinner size="sm" aria-label="Uploading" />}
          {finding || query ? (
            search_
          ) : (
            <Button ref={findButton} size="sm" variant="ghost" leadingIcon={<MagnifyingglassIcon />} aria-label="Search files" title="Search files" onClick={() => setFinding(true)} />
          )}
          <Menu aria-label="View options" placement="bottom-end" items={options} trigger={<Button size="sm" variant="ghost" leadingIcon={<ArrowUpArrowDownIcon />} aria-label="View options" title="View options" />} />
          {files}
        </>,
        slot,
      )
    : null;
  const bar = phone ? (
    <div className="na-files__bar">
      {search_}
      {uploading && <Spinner size="sm" aria-label="Uploading" />}
      <Menu
        aria-label="View options"
        items={options}
        // Three dots on round glass: a circled "…" read as "⊖" here.
        trigger={<Button variant="glass" size="md" leadingIcon={<EllipsisIcon />} aria-label="View options" title="View options" />}
      />
      {files}
    </div>
  ) : null;

  let body: ReactNode;
  if (error && !listing) {
    body = (
      <EmptyState
        tone="error"
        size={phone ? "md" : "sm"}
        title="This folder cannot be opened"
        description={error}
        actions={
          <Button variant="soft" size="sm" onClick={reload}>
            Try again
          </Button>
        }
      />
    );
  } else if (!listing) {
    body = late ? <RowsSkeleton phone={phone} /> : null;
  } else if (entries.length === 0 && !query) {
    body = <EmptyState illustration="files" size={phone ? "md" : "sm"} title="Empty folder" description={hidden ? undefined : "Hidden files are not shown."} />;
  } else {
    const rows = entries.length > limit ? entries.slice(0, limit) : entries;
    body = (
      <>
        {(entries.length > 0 || !query) && (
          <div key={listing.path} className="na-files__level" data-move={phone ? undefined : way.current.move}>
            <Rows entries={rows} root={listing.root} ctx={ctx.getTriggerProps} selected={selected} onOpen={open} unsaved={unsaved} />
          </div>
        )}
        {rows.length < entries.length && (
          <Button variant="plain" size="sm" className="na-files__more" onClick={() => setLimit(Infinity)}>
            Show all {entries.length.toLocaleString()}
          </Button>
        )}
        {listing.truncated && <p className="na-files__note">Only the first {listing.entries.length} entries are shown. Use search to find the rest.</p>}
        {query.trim().length >= 2 && (
          <SearchResults phone={phone} busy={search.busy} results={deeper} root={listing.root} ctx={ctx.getTriggerProps} onOpen={open} selected={selected} unsaved={unsaved} none={entries.length === 0} />
        )}
      </>
    );
  }

  return (
    <div className={cx("na-files__folder", phone && "na-files__folder--phone")}>
      {bar}
      {tools}
      <div
        ref={scroller}
        className="na-files__scroll"
        tabIndex={phone ? undefined : -1}
        aria-label={phone ? undefined : "Folder"}
        role={phone ? undefined : "group"}
        onPointerDownCapture={() => void (byKey.current = false)}
        onKeyDownCapture={() => void (byKey.current = true)}
        onKeyDown={walk}
        onScroll={(e) => shownPath && !query && scrolls.set(shownPath, e.currentTarget.scrollTop)}
      >
        {body}
      </div>
      {ctx.menu}
    </div>
  );
}

/** Rows as they will stand: a symbol and a name, at the list's own height. */
function RowsSkeleton({ phone }: { phone: boolean }) {
  return (
    <div className="na-files__skeleton" data-phone={phone || undefined} aria-busy>
      {[34, 48, 28, 56, 40, 32].map((w, i) => (
        <div key={i} className="na-files__skeleton-row">
          <Skeleton shape="block" width={16} height={16} />
          <Skeleton shape="block" width={`${w}%`} height={10} />
        </div>
      ))}
    </div>
  );
}

function factsOf(e: FileEntry, dir?: string): ReactNode | undefined {
  if (e.protected) return "Opens only on the computer";
  if (dir !== undefined) return dir;
  return (
    <>
      <span className="na-files__date">{formatDate(e.mtime)}</span>
      <span className="na-files__size">{e.dir ? "" : formatSize(e.size)}</span>
    </>
  );
}

type Trigger = ReturnType<ReturnType<typeof useContextMenu<FileEntry>>["getTriggerProps"]>;

function Rows({
  entries,
  root,
  ctx,
  selected,
  onOpen,
  unsaved,
  showDir,
  label,
}: {
  entries: FileEntry[];
  root: string;
  ctx: (e: FileEntry) => Trigger;
  selected?: string;
  onOpen: (e: FileEntry) => void;
  /** Paths with words typed into them that are not saved. */
  unsaved: string[];
  showDir?: boolean;
  label?: string;
}) {
  return (
    <FileList aria-label={label ?? "Files"} className="na-files__list">
      {entries.map((e) => {
        const typed = unsaved.some((p) => p === e.path || (e.dir && p.startsWith(`${e.path}/`)));
        return (
        <FileListItem
          key={e.path}
          data-row={e.name}
          name={e.name}
          kind={e.dir ? "folder" : "file"}
          detail={factsOf(e, showDir ? relPath(dirOf(e.path), root) : undefined)}
          icon={e.protected ? <LockFillIcon /> : undefined}
          selected={selected === e.path}
          onOpen={e.protected ? undefined : () => onOpen(e)}
          linkProps={e.protected ? undefined : { title: e.name }}
          className={cx(e.protected && "na-files__row--shut")}
          actions={
            e.git || e.link || typed ? (
              <span className="na-files__marks">
                {e.link && <LinkIcon size={13} aria-label="Link" />}
                {typed && <span className="na-files__unsaved">Not saved</span>}
                {e.git && <GitMark status={e.git} dir={e.dir} />}
              </span>
            ) : undefined
          }
          {...ctx(e)}
        />
        );
      })}
    </FileList>
  );
}

function SearchResults({
  phone,
  busy,
  results,
  root,
  ctx,
  onOpen,
  selected,
  unsaved,
  none,
}: {
  phone: boolean;
  busy: boolean;
  results: FileEntry[];
  root: string;
  ctx: (e: FileEntry) => Trigger;
  onOpen: (e: FileEntry) => void;
  selected?: string;
  unsaved: string[];
  none: boolean;
}) {
  if (busy && results.length === 0) {
    return (
      <p className="na-files__note na-files__searching">
        <Spinner size="sm" /> Searching the folders below…
      </p>
    );
  }
  if (results.length === 0)
    return none ? <EmptyState illustration="search" size={phone ? "md" : "sm"} title="Nothing found" description="No file or folder below this one has that name." /> : null;
  return (
    <section className="na-files__deeper">
      <h3 className="na-files__heading">In folders below</h3>
      <Rows entries={results} root={root} ctx={ctx} onOpen={onOpen} selected={selected} unsaved={unsaved} showDir label="In folders below" />
    </section>
  );
}
