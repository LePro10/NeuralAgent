// Files explorer (D67), desktop: a pane next to the agents. One row of controls (back, the path down
// to the open file, search and view options, the file's own actions, the pane's), then the content to
// the edges: the folder on the leading side, the open file beside it; a narrow pane shows one at a
// time. Where it is (folder and file) lives in the layout (`PaneContent::Files`), so it comes back
// after a restart. Styles: files.css.
import type { FileListing } from "@neuralagent/protocol";
import { Button, ChevronLeftIcon, SidebarLeftIcon } from "fluid-goo";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useDaemon } from "../../lib/store";
import type { PaneChrome } from "../workspace/paneChrome";
import { useFileActions } from "./actions";
import { FileViewer } from "./FileViewer";
import { Crumbs, FolderView, crumbsFor } from "./FolderView";
import { baseName, dirOf } from "./model";

const TWO_COLUMNS = 620;

export function FilesPane({
  workspaceId,
  path,
  file,
  onNavigate,
  onFocus,
  chrome,
}: {
  workspaceId: string;
  path: string;
  file?: string;
  onNavigate: (to: { path: string; file?: string }) => void;
  onFocus?: () => void;
  /** In a pane, the control row is the pane's header: its controls at the end, its gestures on the row (workspace/paneChrome.ts). */
  chrome?: PaneChrome;
}) {
  const ws = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId));
  const actions = useFileActions({ workspaceId, phone: false });
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  const [folded, setFolded] = useState(false);
  const [listing, setListing] = useState<FileListing | null>(null);
  // Where the folder's and the file's controls go in the one row (they live with their own state).
  const [folderSlot, setFolderSlot] = useState<HTMLElement | null>(null);
  const [fileSlot, setFileSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWide((e?.contentRect.width ?? 0) >= TWO_COLUMNS));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const root = listing?.root ?? ws?.path ?? path;
  // Paths from the daemon are resolved (`/tmp` → `/private/tmp`); compare those.
  const here = listing?.path ?? path;
  const showFolder = wide ? !(folded && file) : !file;
  const showFile = !!file && (wide || !showFolder);
  const up = here !== root ? () => onNavigate({ path: dirOf(here), file: wide ? file : undefined }) : undefined;
  const onListing = useCallback((l: FileListing | null) => setListing(l), []);
  // The path ends in the open file; its folder parts lead back to their folder.
  const folders = crumbsFor(listing, path, root, ws?.name ?? "Files");
  const crumbs = file ? [...folders, { name: baseName(file), path: file }] : folders;
  // Back: a narrow pane leaves the file, else one folder up.
  const back = !wide && file ? () => onNavigate({ path }) : up;

  return (
    <div ref={box} className="na-files" onPointerDown={onFocus}>
      <div className="na-files__head" data-in-pane={chrome ? "" : undefined} onPointerDown={chrome?.onPointerDown} onMouseDown={chrome?.onMouseDown} onDoubleClick={chrome?.onDoubleClick}>
        {wide && file && (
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
          aria-label={!wide && file ? "Back to the folder" : "Up one folder"}
          title={!wide && file ? "Back to the folder" : "Up one folder"}
          onClick={back}
        />
        <Crumbs crumbs={crumbs} onGo={(p) => onNavigate({ path: p, file: wide ? file : undefined })} />
        <div ref={setFolderSlot} className="na-files__slot na-files__slot--folder" />
        <div ref={setFileSlot} className="na-files__slot" />
        {chrome?.tools}
      </div>
      <div className="na-files__split">
        {showFolder && (
          <div className={showFile ? "na-files__side na-files__side--narrow" : "na-files__side"}>
            <FolderView
              path={path}
              phone={false}
              slot={folderSlot}
              actions={actions}
              selected={file}
              onListing={onListing}
              onOpenFolder={(p) => onNavigate({ path: p, file: wide ? file : undefined })}
              onOpenFile={(e) => onNavigate({ path, file: e.path })}
              onUp={up}
            />
          </div>
        )}
        {showFile && (
          <div className="na-files__viewer">
            <FileViewer
              key={file}
              path={file!}
              workspaceId={workspaceId}
              phone={false}
              actions={actions}
              chrome={({ eyebrow, tools, body }) => (
                <>
                  {fileSlot &&
                    createPortal(
                      <>
                        <span className="na-file__facts" title={eyebrow}>
                          {eyebrow}
                        </span>
                        {tools}
                      </>,
                      fileSlot,
                    )}
                  <div className="na-file__body">{body}</div>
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
