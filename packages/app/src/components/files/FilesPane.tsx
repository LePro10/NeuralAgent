// Files explorer (D67), desktop: a pane next to the agents. The folder on the leading side, the
// open file beside it; a narrow pane shows one at a time. Where it is (folder and file) lives in the
// layout (`PaneContent::Files`), so it comes back after a restart. Styles: files.css.
import type { FileListing } from "@neuralagent/protocol";
import { ChevronLeftIcon, GlassGroup, GlassGroupButton, SidebarLeftIcon, cx } from "fluid-goo";
import { useCallback, useEffect, useRef, useState } from "react";
import { useDaemon } from "../../lib/store";
import type { PaneChrome } from "../workspace/paneChrome";
import { useFileActions } from "./actions";
import { FileViewer } from "./FileViewer";
import { Crumbs, FolderView, crumbsFor } from "./FolderView";
import { dirOf } from "./model";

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
  /** In a pane, the path row is the pane's header: its controls at the end, its gestures on the row (workspace/paneChrome.ts). */
  chrome?: PaneChrome;
}) {
  const ws = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId));
  const actions = useFileActions({ workspaceId, phone: false });
  const box = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  const [folded, setFolded] = useState(false);
  const [listing, setListing] = useState<FileListing | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWide((e?.contentRect.width ?? 0) >= TWO_COLUMNS));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const root = listing?.root ?? ws?.path ?? path;
  const crumbs = crumbsFor(listing, path, root, ws?.name ?? "Files");
  // Paths from the daemon are resolved (`/tmp` → `/private/tmp`); compare those.
  const here = listing?.path ?? path;
  const up = here !== root ? () => onNavigate({ path: dirOf(here) }) : undefined;
  const onListing = useCallback((l: FileListing | null) => setListing(l), []);
  const showFolder = wide ? !(folded && file) : !file;
  const showFile = !!file && (wide || !showFolder);

  return (
    <div ref={box} className="na-files" onPointerDown={onFocus}>
      <div className="na-files__head" data-in-pane={chrome ? "" : undefined} onPointerDown={chrome?.onPointerDown} onMouseDown={chrome?.onMouseDown} onDoubleClick={chrome?.onDoubleClick}>
        {/* The pane header's kind of button: a small glass drop (like the pane's capsule). */}
        {!wide && file ? (
          <GlassGroup size="sm" className="na-files__tool">
            <GlassGroupButton icon={<ChevronLeftIcon />} aria-label="Back to the folder" title="Back to the folder" onClick={() => onNavigate({ path })} />
          </GlassGroup>
        ) : (
          wide &&
          file && (
            <GlassGroup size="sm" className="na-files__tool">
              <GlassGroupButton
                icon={<SidebarLeftIcon />}
                active={!folded}
                aria-pressed={!folded}
                aria-label={folded ? "Show the folder" : "Hide the folder"}
                title={folded ? "Show the folder" : "Hide the folder"}
                onClick={() => setFolded(!folded)}
              />
            </GlassGroup>
          )
        )}
        <Crumbs crumbs={crumbs} onGo={(p) => onNavigate({ path: p })} />
        {chrome?.tools}
      </div>
      <div className="na-files__split">
        {showFolder && (
          <div className={cx("na-files__side", showFile && "na-files__side--narrow")}>
            <FolderView
              path={path}
              phone={false}
              actions={actions}
              selected={file}
              onListing={onListing}
              onOpenFolder={(p) => onNavigate({ path: p })}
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
              phone={false}
              actions={actions}
              chrome={({ title, eyebrow, tools, body }) => (
                <>
                  <div className="na-file__head">
                    <div className="na-file__title">
                      <p className="na-file__name">{title}</p>
                      {eyebrow && <p className="na-file__facts">{eyebrow}</p>}
                    </div>
                    <div className="na-file__tools">{tools}</div>
                  </div>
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
