// One pane of the workspace wall: an agent's chat or terminal, a preview, the files, or the
// launcher. A tile on a plain surface with a hairline (never glass: the focused pane's composer is
// the glass, redesign.md "pane wall"). The header is one compact row: the agent's symbol, its title
// (double-click renames it in place), its one status, and on the trailing side, while the pane is
// focused or hovered, its controls. The header drags the pane onto another one.
//
// Calm until it is about you: the focused pane wears a 1 px accent ring; a pane whose agent needs
// you wears the orange edge light, a failed one a red pulse and a red hairline. Nothing else lights
// a pane (the user's "AI light" choice can add the run light, or switch it off).
import type { PaneContent, Session } from "@neuralagent/protocol";
import { useAiLight } from "@neuralagent/ui";
import {
  ArrowClockwiseIcon,
  ArrowsCompressIcon,
  ArrowsExpandIcon,
  Banner,
  Button,
  ColumnsIcon,
  EllipsisIcon,
  FolderIcon,
  GlobeIcon,
  InlineEdit,
  IntelligenceLight,
  Kbd,
  Menu,
  PlusIcon,
  Spinner,
  Tooltip,
  XmarkIcon,
  planLight,
  useLightPhase,
} from "fluid-goo";
import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { sessionStateOf } from "../lib/status";
import { useChanges, useClient } from "../lib/store";
import { AgentGlyph } from "./AgentGlyph";
import { BrowserPane } from "./BrowserPane";
import { EmptyPane } from "./EmptyPane";
import { FilesPane } from "./files/FilesPane";
import { ClaudeView } from "./claude/ClaudeView";
import { AgentStatus } from "./status/AgentStatus";
import { TerminalView } from "./TerminalView";
import { ClaudeViewSwitch } from "./workspace/ClaudeViewSwitch";
import { combo, KEYS } from "./workspace/keys";
import { startPaneDrag } from "./workspace/PaneDrag";
import { RowsIcon, paneMenu, paneTitle, usePaneSession } from "./workspace/paneMenu";
import type { PaneActions } from "./workspace/useWorkspace";
import { useWindowState } from "./workspace/windowState";
import { useWsUi } from "./workspace/wsUi";

/** Header room, from the pane's own width: `l` everything, `m` symbols only, `s` the menu carries the rest. */
type Size = "l" | "m" | "s";
const sizeOf = (w: number): Size => (w >= 720 ? "l" : w >= 340 ? "m" : "s");

function usePaneSize(ref: { current: HTMLElement | null }): Size {
  const [size, setSize] = useState<Size>("l");
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => e && setSize(sizeOf(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** The statuses a header says (D96): needs you, failed, working, done and not looked at yet. Ready and ended say nothing. */
const SAYS = new Set(["waiting", "error", "working", "starting", "done"]);

export interface PaneProps {
  workspaceId: string;
  paneId: string;
  content: PaneContent;
  focused: boolean;
  zoomed: boolean;
  webgl: boolean;
  /** Place in reading order (⌘1 … ⌘9), -1 when unknown. */
  index: number;
  actions: PaneActions;
}

function sameContent(a: PaneContent, b: PaneContent) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "terminal") return a.session === (b as typeof a).session;
  if (a.kind === "browser") return a.url === (b as typeof a).url;
  if (a.kind === "files") return a.path === (b as typeof a).path && a.file === (b as typeof a).file;
  return true;
}

export const Pane = memo(function Pane({ workspaceId, paneId, content, focused, zoomed, webgl, index, actions }: PaneProps) {
  const client = useClient();
  const showChanges = useChanges((c) => c.show);
  const { sid, session, profile, isClaude, claudeView } = usePaneSession(content);
  const wrap = useRef<HTMLDivElement>(null);
  const size = usePaneSize(wrap);
  const renaming = useWsUi((s) => s.renaming === paneId);
  const setRenaming = useWsUi((s) => s.setRenaming);
  const pending = useWsUi((s) => s.pending[paneId]);
  const dragging = useWsUi((s) => s.drag?.from === paneId);
  const dropEdge = useWsUi((s) => (s.drag?.over?.pane === paneId ? s.drag.over.edge : null));

  // The one loud thing: the edge light for an agent that needs you (orange) or failed (red pulse).
  const shown = session ? sessionStateOf(session.status, session.alive) : undefined;
  const plan = planLight(useAiLight(), useLightPhase(shown));
  const win = useWindowState();
  const attention = session && (session.status === "error" ? "failed" : session.status === "waiting" && session.alive ? "needs" : undefined);

  const title = paneTitle(content, session);
  const restart = () => session && client.req({ m: "session_restart", p: { id: session.id } }).catch(() => {});
  const menu = () =>
    paneMenu({
      client,
      session,
      sid,
      isClaude,
      claudeView,
      zoomed,
      actions,
      compact: size === "s",
      onRename: () => setRenaming(paneId),
      onChanges: () => session && showChanges(workspaceId, session.id),
    });

  const symbol = profile ? (
    <AgentGlyph engine={profile.engine} size={14} />
  ) : content.kind === "browser" ? (
    <GlobeIcon />
  ) : content.kind === "files" ? (
    <FolderIcon />
  ) : (
    <PlusIcon />
  );

  return (
    <div
      ref={wrap}
      className="na-pane"
      data-pane-id={paneId}
      data-tour={index === 0 ? "pane" : undefined}
      data-focused={focused || undefined}
      data-attention={attention}
      data-size={size}
      onPointerDownCapture={actions.focus}
    >
      <section className="na-pane__surface" aria-label={title}>
        <header
          className="na-pane__head"
          onPointerDown={(e) => startPaneDrag(e, paneId, <PaneLabel symbol={symbol} title={title} />, actions.moveTo)}
          // A double-click zooms; it must not select the words around the header either.
          onMouseDown={(e) => e.detail > 1 && !(e.target as Element).closest(".fg-inline-edit") && e.preventDefault()}
          onDoubleClick={(e) => !(e.target as Element).closest("button, [role=radiogroup], .fg-inline-edit") && actions.zoom()}
        >
          <span className="na-pane__symbol" aria-hidden>
            {symbol}
          </span>
          <span className="na-pane__title" onDoubleClick={(e) => session && e.stopPropagation()}>
            {session ? (
              <InlineEdit
                aria-label="Agent name"
                activation="doubleClick"
                value={session.title}
                editing={renaming}
                onEditingChange={(on) => setRenaming(on ? paneId : null)}
                onValueChange={(name) => void client.req({ m: "session_rename", p: { id: session.id, title: name } }).catch(() => {})}
                required
                maxLength={120}
                editLabel={() => "Rename the agent"}
              />
            ) : (
              <span className="na-pane__title-text">{title}</span>
            )}
          </span>
          {session && SAYS.has(session.status) && (session.alive || session.status === "error") && (
            <AgentStatus className="na-pane__status" status={session.status} alive={session.alive} since={session.status_since} variant={size === "s" ? "dot" : "pill"} />
          )}
          <span className="na-pane__fill" />
          <div className="na-pane__actions" role="toolbar" aria-label={`${title}: pane`}>
            {isClaude && sid && size !== "s" && <ClaudeViewSwitch sid={sid} labels={size === "l"} />}
            {size === "l" && (
              <>
                <HeadButton label="Split right" keys={combo(KEYS.splitRight)} icon={<ColumnsIcon />} onClick={() => actions.split("row")} />
                <HeadButton label="Split down" keys={combo(KEYS.splitDown)} icon={<RowsIcon />} onClick={() => actions.split("column")} />
              </>
            )}
            {size !== "s" && (
              <HeadButton label={zoomed ? "Restore size" : "Zoom"} keys={combo(KEYS.zoom)} icon={zoomed ? <ArrowsCompressIcon /> : <ArrowsExpandIcon />} onClick={actions.zoom} />
            )}
            <Menu
              aria-label={`More for ${title}`}
              placement="bottom-end"
              items={menu()}
              trigger={<Button variant="ghost" size="sm" leadingIcon={<EllipsisIcon />} aria-label="More" title="More" />}
            />
            <HeadButton label={session?.alive ? "Stop and close" : "Close"} keys={combo(KEYS.close)} icon={<XmarkIcon />} onClick={actions.close} />
          </div>
        </header>
        <div className="na-pane__body">
          <Body
            workspaceId={workspaceId}
            paneId={paneId}
            content={content}
            session={session}
            sid={sid}
            claudeView={claudeView}
            // While the title is edited the keyboard is the title's: the terminal or the composer
            // takes it back when the name is saved.
            focused={focused && !renaming}
            webgl={webgl}
            pending={pending}
            actions={actions}
          />
          {session && !session.alive && <Ended session={session} onRestart={() => void restart()} />}
        </div>
      </section>
      <IntelligenceLight active={plan.window && win.visible} variant="edge" tone={plan.phase.tone} palette={plan.settings.palette} />
      {dragging && <div className="na-pane__lifted" aria-hidden />}
      {dropEdge && <div className="na-pane__drop" data-edge={dropEdge} aria-hidden />}
    </div>
  );
}, (a, b) => a.paneId === b.paneId && a.focused === b.focused && a.zoomed === b.zoomed && a.webgl === b.webgl && a.index === b.index && a.actions === b.actions && a.workspaceId === b.workspaceId && sameContent(a.content, b.content));

function PaneLabel({ symbol, title }: { symbol: ReactNode; title: string }) {
  return (
    <>
      <span className="na-pane__symbol" aria-hidden>
        {symbol}
      </span>
      <span className="na-drag-ghost__title">{title}</span>
    </>
  );
}

/** A quiet header button with its name and shortcut in the tooltip. */
function HeadButton({ label, keys, icon, onClick }: { label: string; keys?: string; icon: ReactNode; onClick: () => void }) {
  return (
    <Tooltip
      content={
        <span className="na-tip">
          {label}
          {keys && <Kbd keys={keys} size="sm" variant="plain" />}
        </span>
      }
    >
      <Button variant="ghost" size="sm" leadingIcon={icon} aria-label={label} onClick={onClick} />
    </Tooltip>
  );
}

function Body({ workspaceId, paneId, content, session, sid, claudeView, focused, webgl, pending, actions }: {
  workspaceId: string;
  paneId: string;
  content: PaneContent;
  session: Session | undefined;
  sid: string | null;
  claudeView: boolean;
  focused: boolean;
  webgl: boolean;
  pending: string | undefined;
  actions: PaneActions;
}) {
  if (sid && session && claudeView) return <ClaudeView key={session.id} session={session} webgl={webgl} focused={focused} onFocus={actions.focus} />;
  if (sid && session) return <TerminalView key={session.id} sid={sid} focused={focused} startedAt={session.started_at} webgl={webgl} onFocus={actions.focus} />;
  if (content.kind === "browser") return <BrowserPane url={content.url} onFocus={actions.focus} onNavigate={(url) => actions.setContent({ kind: "browser", url })} />;
  if (content.kind === "files")
    return (
      <FilesPane
        workspaceId={workspaceId}
        path={content.path}
        file={content.file}
        onFocus={actions.focus}
        onNavigate={(to) => actions.setContent({ kind: "files", path: to.path, ...(to.file ? { file: to.file } : {}) })}
      />
    );
  // Starting: the launcher's choice is on its way, or the layout knows the agent before the state does.
  if (pending || sid) return <Waiting>{pending ? `Starting ${pending}` : "Connecting"}</Waiting>;
  return <EmptyPane workspaceId={workspaceId} paneId={paneId} focused={focused} actions={actions} />;
}

function Waiting({ children }: { children: ReactNode }) {
  return (
    <div className="na-pane__state" role="status">
      <Spinner size="sm" />
      <span>{children}…</span>
    </div>
  );
}

/** The process is gone: stopped (asked for, or it ended by itself) or crashed. Said once, with Restart. */
function Ended({ session, onRestart }: { session: Session; onRestart: () => void }) {
  const crashed = session.status === "error";
  return (
    <div className="na-pane__ended">
      <Banner
        size="sm"
        variant="material"
        tone={crashed ? "danger" : "neutral"}
        layout="inline"
        icon={crashed ? undefined : false}
        title={crashed ? "The agent crashed" : "The agent has stopped"}
        actions={
          <Button size="sm" variant="soft" leadingIcon={<ArrowClockwiseIcon />} onClick={onRestart}>
            Restart
          </Button>
        }
      />
    </div>
  );
}
