// Files explorer (D67), desktop: a pane next to the agents. One row of controls (back, the path down
// to the open file, search and view options, the file's own actions, the pane's), then the content to
// the edges: the folder on the leading side, the open file beside it; a narrow pane shows one at a
// time. The row's leading end stands over the folder and has the folder's controls, the rest is the
// file's. Where it is (folder and file) lives in the layout (`PaneContent::Files`), so it comes back
// after a restart. Styles: files.css.
//
// The folder is never taken away while a file is open, only put aside: it keeps its place, its row and its
// search. A file comes on screen whole: until it is read (a moment) the folder or the file before stays.
import type { FileListing } from "@neuralagent/protocol";
import { Button, ChevronLeftIcon, SidebarLeftIcon } from "fluid-goo";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { useDaemon } from "../../lib/store";
import type { PaneChrome } from "../workspace/paneChrome";
import { useFileActions } from "./actions";
import { Crumbs, crumbsFor } from "./Crumbs";
import { FileViewer } from "./FileViewer";
import { FolderView } from "./FolderView";
import { focusField, whenKeysFree } from "../../lib/keyboard";
import { baseName, crumbsOf, dirOf } from "./model";

const TWO_COLUMNS = 620;

export function FilesPane({
  workspaceId,
  path,
  file,
  onNavigate,
  keys = false,
  onFocus,
  chrome,
}: {
  workspaceId: string;
  path: string;
  file?: string;
  onNavigate: (to: { path: string; file?: string }) => void;
  /** This pane has the keyboard. */
  keys?: boolean;
  onFocus?: () => void;
  /** In a pane, the control row is the pane's header: its controls at the end, its gestures on the row (workspace/paneChrome.ts). */
  chrome?: PaneChrome;
}) {
  const ws = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId));
  // What git says changes with the files: then the folder is read again.
  const git = ws?.git ? `${ws.git.branch} ${ws.git.changed}` : undefined;
  const actions = useFileActions({ workspaceId, phone: false });
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  const [folded, setFolded] = useState(false);
  const [listing, setListing] = useState<FileListing | null>(null);
  /** The file that stands there (the asked one, once it is read). */
  const [shown, setShown] = useState<string | null>(file ?? null);
  const open = file ? shown : null;
  /** The row that is lit: the open file, else the one just left. */
  const [lit, setLit] = useState<string | undefined>(file);
  // Where the folder's and the file's controls go in the one row (they live with their own state).
  const [folderSlot, setFolderSlot] = useState<HTMLElement | null>(null);
  const [fileSlot, setFileSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWide(el.clientWidth >= TWO_COLUMNS);
    const ro = new ResizeObserver(([e]) => setWide((e?.contentRect.width ?? 0) >= TWO_COLUMNS));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The pane was chosen: the keyboard comes along, to the text, the folder or the file.
  useEffect(() => {
    if (keys) return whenKeysFree(() => !box.current?.contains(document.activeElement) && focusField(box.current?.parentElement));
  }, [keys]);

  const root = listing?.root ?? ws?.path ?? path;
  // Paths from the daemon are resolved (`/tmp` → `/private/tmp`); compare those.
  const here = listing?.path ?? path;
  /** The folder: alone, beside the file, or put aside. */
  const folder = !open ? "alone" : wide && !folded ? "beside" : "aside";
  const up = here !== root ? () => (setLit(here), onNavigate({ path: dirOf(here), file: wide ? file : undefined })) : undefined;
  const onListing = useCallback((l: FileListing | null) => setListing(l), []);
  const onShown = useCallback((path: string | null) => {
    if (!path) return;
    setShown(path);
    setLit(path);
  }, []);
  useEffect(() => {
    if (!file) setShown(null);
  }, [file]);
  // The path is the open file's own, wherever the folder beside it has gone; its parts lead to their folder.
  const base = open && [root, ws?.path].find((r) => r && open.startsWith(`${r}/`));
  const crumbs = open ? [...crumbsOf(dirOf(open), base || dirOf(open), base ? (listing?.root_name ?? ws?.name ?? "Files") : baseName(dirOf(open))), { name: baseName(open), path: open }] : crumbsFor(listing, path, root, ws?.name ?? "Files");
  const goTo = (p: string) => {
    const from = open ?? here;
    setLit(from.startsWith(`${p}/`) ? `${p}/${from.slice(p.length + 1).split("/")[0]}` : undefined);
    onNavigate({ path: p });
  };
  // Back, as on a stack: first out of the open file, then one folder up.
  const back = open ? () => onNavigate({ path }) : up;

  // The keyboard goes along: into the file that takes the folder's place, and back to its row.
  const before = useRef(folder);
  useLayoutEffect(() => {
    const was = before.current;
    before.current = folder;
    const at = document.activeElement;
    if (was === folder || !box.current || (at !== document.body && !box.current.contains(at))) return;
    if (folder === "aside" && !box.current.querySelector(".na-files__viewer")?.contains(at)) box.current.querySelector<HTMLElement>(".na-file__body")?.focus({ preventScroll: true });
    else if (folder === "alone") focusRow(box.current, lit);
  });
  const onKeyDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.defaultPrevented || !open || t.closest("input, textarea, [contenteditable], [role=menu], [role=dialog], audio, video")) return;
    if (e.key !== "Escape" && e.key !== "Backspace" && !(e.key === "ArrowUp" && e.metaKey)) return;
    e.preventDefault();
    e.stopPropagation();
    // Beside the folder the way back is over to it; the file stays.
    if (folder === "beside" && t.closest(".na-files__viewer")) focusRow(box.current!, open);
    else back?.();
  };

  return (
    <div ref={box} className="na-files" onPointerDown={onFocus} onKeyDown={onKeyDown}>
      <div className="na-files__head" data-folder={folder} data-wide={wide || undefined} data-in-pane={chrome ? "" : undefined} onPointerDown={chrome?.onPointerDown} onMouseDown={chrome?.onMouseDown} onDoubleClick={chrome?.onDoubleClick}>
        <div className="na-files__lead">
          {wide && open && (
            <Button
              size="sm"
              variant="ghost"
              leadingIcon={<SidebarLeftIcon />}
              aria-pressed={!folded}
              aria-label={folded ? "Show the folder" : "Hide the folder"}
              title={folded ? "Show the folder" : "Hide the folder"}
              onClick={() => setFolded(!folded)}
            />
          )}
          <Button
            size="sm"
            variant="ghost"
            className="na-files__back"
            leadingIcon={<ChevronLeftIcon />}
            disabled={!back}
            aria-label={open ? "Back to the folder" : "Up one folder"}
            title={open ? "Back to the folder" : "Up one folder"}
            onClick={back}
          />
          <div ref={setFolderSlot} className="na-files__slot na-files__slot--folder" hidden={folder === "aside"} />
        </div>
        <Crumbs crumbs={crumbs} onGo={goTo} />
        <div ref={setFileSlot} className="na-files__slot na-files__slot--file" />
        {chrome?.tools}
      </div>
      <div className="na-files__split" data-wide={wide || undefined}>
        <div className="na-files__side" data-folder={folder} inert={folder === "aside"}>
          <FolderView
            path={path}
            phone={false}
            slot={folderSlot}
            actions={actions}
            selected={lit}
            stamp={git}
            onListing={onListing}
            onOpenFolder={(p) => (setLit(open ?? undefined), onNavigate({ path: p, file: wide ? file : undefined }))}
            onOpenFile={(e) => onNavigate({ path, file: e.path })}
            onUp={up}
          />
        </div>
        {file && (
          <div className="na-files__viewer" hidden={!open}>
            <FileViewer
              path={file}
              onShown={onShown}
              onOpenFile={(p) => onNavigate({ path: dirOf(p), file: p })}
              workspaceId={workspaceId}
              phone={false}
              actions={actions}
              chrome={({ eyebrow, note, tools, body }) => (
                <>
                  {fileSlot &&
                    open &&
                    createPortal(
                      <>
                        <span className="na-file__facts" title={eyebrow}>
                          {eyebrow}
                        </span>
                        {note && <span className="na-file__note">{note}</span>}
                        {tools}
                      </>,
                      fileSlot,
                    )}
                  <div className="na-file__body" tabIndex={-1} role="group" aria-label={shown ? baseName(shown) : undefined}>
                    {body}
                  </div>
                </>
              )}
            />
          </div>
        )}
      </div>
      {!file && actions.sheet}
    </div>
  );
}

/** The keyboard on this row of the folder, or on the folder when it is not in it. */
function focusRow(pane: HTMLElement, path: string | undefined) {
  const row = path && pane.querySelector<HTMLElement>(`[data-row="${CSS.escape(baseName(path))}"] button`);
  if (row) row.scrollIntoView({ block: "nearest" });
  (row || pane.querySelector<HTMLElement>(".na-files__scroll"))?.focus({ preventScroll: true });
}
