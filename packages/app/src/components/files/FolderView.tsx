// Files explorer: one folder. A filter field (and a name search through everything below), the view
// options (sort, hidden files, add files, refresh), then the entries as Fluid Goo's Files-app list:
// folders first, git marks, size and date. Right-click (desktop) or touch-and-hold (phone) opens
// the entry's actions; on the desktop the arrow keys move between rows. Styles: files.css.
import type { FileEntry, FileListing } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import {
  ArrowClockwiseIcon,
  Breadcrumbs,
  Button,
  CheckmarkIcon,
  CloudArrowUpIcon,
  EllipsisIcon,
  EmptyState,
  EyeIcon,
  EyeSlashIcon,
  FileList,
  FileListItem,
  GlassGroup,
  GlassGroupButton,
  LinkIcon,
  LockFillIcon,
  Menu,
  SearchField,
  Skeleton,
  Spinner,
  cx,
  useContextMenu,
  type MenuEntry,
} from "fluid-goo";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useClient } from "../../lib/store";
import type { FileActions } from "./actions";
import { uploadInto } from "./api";
import { UploadStopped, uploadWords } from "./upload";
import { GitMark } from "./FileIcon";
import { useFileSearch, useFolder } from "./hooks";
import { type Crumb, crumbsOf, dirOf, filterEntries, formatDate, relPath, type SortKey, sortEntries } from "./model";
import { useFilePrefs } from "./prefs";

const ROWS = 400;

const SORTS: { key: SortKey; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "date", label: "Date modified" },
  { key: "size", label: "Size" },
  { key: "kind", label: "Kind" },
];

/** "project › src › components": each part goes back up to that folder; the middle folds on deep paths. */
export function Crumbs({ crumbs, onGo, className }: { crumbs: Crumb[]; onGo: (path: string) => void; className?: string }) {
  const items = crumbs.map((c, i) => ({ label: c.name, onClick: i === crumbs.length - 1 ? undefined : () => onGo(c.path) }));
  return <Breadcrumbs aria-label="Folder path" items={items} maxItems={4} className={cx("na-files__crumbs", className)} />;
}

export function crumbsFor(listing: FileListing | null, path: string, fallbackRoot: string, fallbackName: string): Crumb[] {
  return crumbsOf(listing?.path ?? path, listing?.root ?? fallbackRoot, listing?.root_name ?? fallbackName);
}

export interface FolderViewProps {
  path: string;
  phone: boolean;
  actions: FileActions;
  /** The open file (desktop: highlighted). */
  selected?: string;
  onOpenFolder: (path: string) => void;
  onOpenFile: (entry: FileEntry) => void;
  /** Desktop: Backspace / ⌘↑ goes to the folder above. */
  onUp?: () => void;
  /** Told what the folder is (crumbs above the list). */
  onListing?: (l: FileListing | null) => void;
}

export function FolderView({ path, phone, actions, selected, onOpenFolder, onOpenFile, onUp, onListing }: FolderViewProps) {
  const client = useClient();
  const { sort, hidden, setSort, setHidden } = useFilePrefs();
  const { listing, error, reload } = useFolder(path, hidden);
  const [query, setQuery] = useState("");
  const search = useFileSearch(path, query, hidden);
  const upload = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  useEffect(() => onListing?.(listing), [listing, onListing]);
  // Big folders draw their first rows at once and the rest on request (5000 rows is slow on phones).
  const [limit, setLimit] = useState(ROWS);
  useEffect(() => (setQuery(""), setLimit(ROWS)), [path]);

  const entries = useMemo(() => filterEntries(sortEntries(listing?.entries ?? [], sort), query), [listing, sort, query]);
  // Search hits that are not already shown (they live deeper).
  const deeper = useMemo(() => (search.results ?? []).filter((e) => dirOf(e.path) !== (listing?.path ?? path)), [search.results, listing, path]);

  const open = (e: FileEntry) => (e.dir ? onOpenFolder(e.path) : onOpenFile(e));
  // One context menu for every row: right-click, touch-and-hold, Shift+F10.
  const ctx = useContextMenu<FileEntry>({ items: (e) => actions.menu(e), "aria-label": "File actions" });

  const addFiles = async (files: FileList | null) => {
    if (!files?.length || !listing) return;
    setUploading(true);
    // A big file takes minutes over a phone's link: the toast says how far it is and can stop it.
    const stop = new AbortController();
    const going = { tone: "loading" as const, undo: () => stop.abort(), actionLabel: "Stop" };
    const t = toast(`Uploading ${files.length === 1 ? files[0]!.name : `${files.length} files`}…`, going);
    let added = 0;
    try {
      let last: FileEntry | null = null;
      for (const f of Array.from(files)) {
        last = await uploadInto(client, listing.path, f, (done, total) => t.update(`Uploading ${f.name}… ${uploadWords(done, total)}`, going), stop.signal);
        added++;
      }
      t.update(files.length === 1 && last ? `Added ${last.name}` : `Added ${files.length} files`, { tone: "success" });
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
        icon: on ? <CheckmarkIcon /> : <span />,
        shortcut: on ? (sort.desc ? "↓" : "↑") : undefined,
        onSelect: () => setSort({ key: s.key, desc: on ? !sort.desc : false }),
      };
    }),
    { separator: true },
    { label: hidden ? "Hide hidden files" : "Show hidden files", icon: hidden ? <EyeSlashIcon /> : <EyeIcon />, onSelect: () => setHidden(!hidden) },
    ...(listing?.writable ? [{ label: "Add files from this device…", icon: <CloudArrowUpIcon />, onSelect: () => upload.current?.click() }] : []),
    { label: "Refresh", icon: <ArrowClockwiseIcon />, onSelect: reload },
  ];

  const bar = (
    <div className="na-files__bar">
      <SearchField
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
        onClear={() => setQuery("")}
        placeholder={phone ? "Search files" : "Filter or search"}
        aria-label={phone ? "Search files" : "Filter or search"}
        size={phone ? "md" : "sm"}
        shape="capsule"
        wrapperClassName="na-files__search"
      />
      {uploading && <Spinner size="sm" aria-label="Uploading" />}
      {phone ? (
        <Menu
          aria-label="View options"
          items={options}
          // Three dots on the round glass, as the desktop's capsule: a circled "…" read as "⊖" here.
          trigger={<Button variant="glass" size="md" leadingIcon={<EllipsisIcon />} aria-label="View options" title="View options" />}
        />
      ) : (
        // The pane headers' capsule family: one glass group, the field's height.
        <GlassGroup size="sm" className="na-files__tool">
          <Menu aria-label="View options" placement="bottom-end" items={options} trigger={<GlassGroupButton icon={<EllipsisIcon />} aria-label="View options" title="View options" />} />
        </GlassGroup>
      )}
      <input ref={upload} type="file" multiple hidden onChange={(e) => void addFiles(e.target.files)} />
    </div>
  );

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
    body = <RowsSkeleton />;
  } else if (entries.length === 0 && !query) {
    body = <EmptyState illustration="files" size={phone ? "md" : "sm"} title="Empty folder" description={hidden ? undefined : "Hidden files are not shown."} />;
  } else {
    const rows = entries.length > limit ? entries.slice(0, limit) : entries;
    body = (
      <>
        {(entries.length > 0 || !query) && (
          <Rows key={listing.path} entries={rows} root={listing.root} ctx={ctx.getTriggerProps} selected={selected} onOpen={open} onUp={phone ? undefined : onUp} />
        )}
        {rows.length < entries.length && (
          <Button variant="plain" size="sm" className="na-files__more" onClick={() => setLimit(Infinity)}>
            Show all {entries.length.toLocaleString()}
          </Button>
        )}
        {listing.truncated && <p className="na-files__note">Only the first {listing.entries.length} entries are shown. Use search to find the rest.</p>}
        {query.trim().length >= 2 && (
          <SearchResults phone={phone} busy={search.busy} results={deeper} root={listing.root} ctx={ctx.getTriggerProps} onOpen={open} selected={selected} none={entries.length === 0} />
        )}
      </>
    );
  }

  return (
    <div className={cx("na-files__folder", phone && "na-files__folder--phone")}>
      {bar}
      <div className="na-files__scroll">{body}</div>
      {ctx.menu}
    </div>
  );
}

function RowsSkeleton() {
  return (
    <div className="na-files__skeleton" aria-busy>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="na-files__skeleton-row">
          <Skeleton shape="block" width={32} height={32} />
          <Skeleton lines={2} />
        </div>
      ))}
    </div>
  );
}

function factsOf(e: FileEntry): ReactNode | undefined {
  if (e.protected) return "Opens only on the computer";
  return undefined;
}

type Trigger = ReturnType<ReturnType<typeof useContextMenu<FileEntry>>["getTriggerProps"]>;

function Rows({
  entries,
  root,
  ctx,
  selected,
  onOpen,
  onUp,
  showDir,
  label,
}: {
  entries: FileEntry[];
  root: string;
  ctx: (e: FileEntry) => Trigger;
  selected?: string;
  onOpen: (e: FileEntry) => void;
  /** Desktop: arrow keys move between rows, Backspace / ⌘↑ goes up. */
  onUp?: () => void;
  showDir?: boolean;
  label?: string;
}) {
  const box = useRef<HTMLUListElement>(null);
  const move = (by: number) => {
    const rows = Array.from(box.current?.querySelectorAll<HTMLElement>("[data-row] button") ?? []);
    const i = rows.indexOf(document.activeElement as HTMLElement);
    rows[Math.max(0, Math.min(rows.length - 1, i < 0 ? 0 : i + by))]?.focus();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.key === "ArrowDown") (ev.preventDefault(), move(1));
    else if (ev.key === "ArrowUp" && !ev.metaKey) (ev.preventDefault(), move(-1));
    else if ((ev.key === "Backspace" || (ev.key === "ArrowUp" && ev.metaKey)) && onUp) (ev.preventDefault(), onUp());
  };
  return (
    <FileList ref={box} aria-label={label ?? "Files"} onKeyDown={onKey} className="na-files__list">
      {entries.map((e) => (
        <FileListItem
          key={e.path}
          data-row={e.name}
          name={e.name}
          kind={e.dir ? "folder" : "file"}
          bytes={e.dir || e.protected ? undefined : e.size}
          detail={showDir ? relPath(dirOf(e.path), root) : factsOf(e)}
          secondary={showDir || e.protected ? undefined : formatDate(e.mtime) || undefined}
          icon={e.protected ? <LockFillIcon /> : undefined}
          selected={selected === e.path}
          onOpen={e.protected ? undefined : () => onOpen(e)}
          linkProps={e.protected ? undefined : { title: e.name }}
          className={cx(e.protected && "na-files__row--shut")}
          actions={
            e.git || e.link ? (
              <span className="na-files__marks">
                {e.link && <LinkIcon size={13} aria-label="Link" />}
                {e.git && <GitMark status={e.git} dir={e.dir} />}
              </span>
            ) : undefined
          }
          {...ctx(e)}
        />
      ))}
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
  none,
}: {
  phone: boolean;
  busy: boolean;
  results: FileEntry[];
  root: string;
  ctx: (e: FileEntry) => Trigger;
  onOpen: (e: FileEntry) => void;
  selected?: string;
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
      <Rows entries={results} root={root} ctx={ctx} onOpen={onOpen} selected={selected} showDir label="In folders below" />
    </section>
  );
}
