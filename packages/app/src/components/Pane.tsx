// One pane of the workspace wall: an agent's chat or terminal, a preview, the files, or the
// launcher. A sheet of paper like the sidebar (paper.css: opaque, one line around it). The header
// is one compact row: the agent's mark, its title (double-click renames it in place), its one
// status, and on the trailing side, while the pane is focused or hovered, its controls. The header drags the pane onto another one.
//
// A chat runs on under its header and fades out there (workspace.css); a terminal
// starts below it, because every row of its grid counts. A pane that has the workspace to itself
// has no header row at all: the window's toolbar is its header (`alone`, HeadSlot).
//
// One head for every size and every kind of pane: a bare title, one group of bare symbols (D113).
//
// Calm until it is about you: the focused pane only has the stronger line and the darker title; a
// pane whose agent needs you wears the orange edge light, a failed one a red pulse and a red
// hairline. A working one wears the run light (the user's "AI light" choice).
import type { PaneContent, Session } from "@neuralagent/protocol";
import { toast, useAiLight } from "@neuralagent/ui";
import { useCrowdedLights } from "./claude/lightBudget";
import {
  ArrowClockwiseIcon,
  ArrowsCompressIcon,
  ArrowsExpandIcon,
  Banner,
  Button,
  EllipsisIcon,
  FolderIcon,
  GlassGroup,
  GlassGroupButton,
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
  useContextMenu,
} from "fluid-goo";
import { memo, useContext, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { focusField, keysStay, onlyRead, wentTo } from "../lib/keyboard";
import { HeadSlot } from "../lib/shellSlots";
import { STATUS, sessionStateOf } from "../lib/status";
import { useChanges, useClient, useDaemon } from "../lib/store";
import { AgentLogo } from "./AgentLogo";
import { BrowserPane } from "./BrowserPane";
import { EmptyPane } from "./EmptyPane";
import { FilesPane } from "./files/FilesPane";
import { ClaudeView } from "./claude/ClaudeView";
import { AgentStatus } from "./status/AgentStatus";
import { TerminalView } from "./TerminalView";
import { useTreeRow } from "./trees/TreeRow";
import { ClaudeViewSwitch } from "./workspace/ClaudeViewSwitch";
import { crashReason } from "./workspace/crashReason";
import { combo, KEYS } from "./workspace/keys";
import { HEAD_CONTROLS, type PaneChrome } from "./workspace/paneChrome";
import { startPaneDrag } from "./workspace/PaneDrag";
import { paneMenu, paneTitle, usePaneSession } from "./workspace/paneMenu";
import type { PaneActions } from "./workspace/useWorkspace";
import { useFace, type Face } from "./workspace/face";
import { useWallShown, WallShownContext } from "./workspace/wallShown";
import { useWindowState } from "./workspace/windowState";
import { useWsUi } from "./workspace/wsUi";

/** Header room, from the pane's own width: `l` with words, `m` symbols only, `s` the menu carries the rest. */
type Size = "l" | "m" | "s";
/** `m` has room for the status word beside the title only from here on: under it the word left half a letter of the name. */
type Step = Size | "mw";
const stepOf = (w: number): Step => (w >= 720 ? "l" : w >= 520 ? "mw" : w >= 340 ? "m" : "s");

/** The size each pane had when it was last on screen: a pane mounted again (its tab switched back to) starts there. */
const lastSize = new Map<string, Step>();

/**
 * The header's size, measured before the first paint (a layout effect); `null` until then, and
 * the capsule waits for it: built with the wide set of controls first, its glass group poured the
 * extra buttons out with motion on every tab switch (R3, the wobble). It is the body's width: while
 * the wall moves (wallMotion.ts) that is already the one the pane will have.
 */
function usePaneSize(ref: { current: HTMLElement | null }, paneId: string): Step | null {
  const [size, setSize] = useState<Step | null>(() => lastSize.get(paneId) ?? null);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(".na-pane__body");
    if (!el) return;
    const set = (w: number) => {
      if (w <= 0) return;
      const s = stepOf(w);
      if (lastSize.size > 500) lastSize.clear();
      lastSize.set(paneId, s);
      setSize(s);
    };
    set(el.offsetWidth);
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => set(el.offsetWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, paneId]);
  return size;
}

/** The statuses a header says (D96): needs you, failed, working, done and not looked at yet. Starting, ready and ended say nothing. */
const SAYS = new Set(["waiting", "error", "working", "done"]);

/**
 * Failures whose one red pulse a pane has shown (session id + when it failed). The light's error
 * tone pulses whenever it turns on, so a pane mounted again for the same failure (its tab switched
 * back to) would pulse again: it stays dark instead (the red hairline still says it).
 */
const pulsed = new Set<string>();

export interface PaneProps {
  workspaceId: string;
  paneId: string;
  content: PaneContent;
  focused: boolean;
  zoomed: boolean;
  /** It has the workspace to itself: the window's toolbar is its header. */
  alone: boolean;
  /** It is the only one of its tab: there is nothing to zoom over. */
  single: boolean;
  /** It is closed: only its frame still goes. It says and shows what it did before. */
  leaving: boolean;
  webgl: boolean;
  /** Place in reading order (⌘1 … ⌘9), -1 when unknown. */
  index: number;
  /** Another pane's agent has the same name: this one's number (2, 3…), said after the title. */
  twin?: number;
  actions: PaneActions;
}

function sameContent(a: PaneContent, b: PaneContent) {
  if (a.kind !== b.kind) return false;
  if (a.kind === "terminal") return a.session === (b as typeof a).session;
  if (a.kind === "browser") return a.url === (b as typeof a).url;
  if (a.kind === "files") return a.path === (b as typeof a).path && a.file === (b as typeof a).file;
  return true;
}

export const Pane = memo(function Pane({ workspaceId, paneId, content, focused, zoomed, alone, single, leaving, webgl, index, twin, actions }: PaneProps) {
  const client = useClient();
  const showChanges = useChanges((c) => c.show);
  const live = usePaneSession(content);
  const before = useRef(live);
  if (!leaving) before.current = live;
  const { sid, session, profile, isClaude, claudeView } = before.current;
  const wrap = useRef<HTMLDivElement>(null);
  const measured = usePaneSize(wrap, paneId);
  const size = measured ?? "l";
  const renaming = useWsUi((s) => s.renaming === paneId);
  const setRenaming = useWsUi((s) => s.setRenaming);
  const pending = useWsUi((s) => s.pending[paneId]);
  const setPending = useWsUi((s) => s.setPending);
  // Here it is: only now nothing is starting any more (a moment without either showed the launcher again).
  useEffect(() => {
    if (pending && session) setPending(paneId, null);
  }, [pending, session, paneId, setPending]);
  const dragging = useWsUi((s) => s.drag?.from === paneId);
  const dropEdge = useWsUi((s) => (s.drag?.over?.pane === paneId ? s.drag.over.edge : null));
  // A kept wall behind the one in front keeps its focused pane (it looks the same when it comes
  // back); only the keyboard goes with the wall on screen (R19).
  const shown = useWallShown();
  const keys = focused && shown && !leaving;

  // Its chat, or its terminal (workspace/face.ts).
  const face = useFace(sid, claudeView && !!session, shown);
  const slot = useContext(HeadSlot);
  const inToolbar = alone && shown && !!slot;
  // A chat runs on under the header; what has rows of its own to lose does not.
  const chat = !!sid && !!session && face.chat;

  // The one loud thing: the edge light for an agent that needs you (orange) or failed (red pulse).
  // What only starts up does not work yet: no light for its first seconds.
  const state = session && session.status !== "starting" ? sessionStateOf(session.status, session.alive) : undefined;
  const plan = planLight(useAiLight(), useLightPhase(state));
  const win = useWindowState();
  const failure = session?.status === "error" ? `${session.id}:${session.status_since}` : null;
  const [shownBefore] = useState(() => (failure && pulsed.has(failure) ? failure : null));
  // (A window that is put away keeps its light and only holds it still: it comes back as it was left.)
  const lit = plan.window && !(failure && failure === shownBefore);
  // A big wall: working panes hold their lights still, lit (claude/lightBudget.ts).
  // Only panes on screen count (a kept wall behind holds its drift anyway: it is not drawn).
  const still = useCrowdedLights(plan.phase.on && plan.phase.tone === "run" && shown);
  // A light already on when the pane mounts (a tab or workspace built again, a split) glows up in
  // place; only a light that comes on later (work starts) pours in (R19).
  const litAtMount = useRef(lit);
  if (!lit) litAtMount.current = false;
  useEffect(() => {
    if (!failure || !lit || !win.visible) return;
    if (pulsed.size > 500) pulsed.clear();
    pulsed.add(failure);
  }, [failure, lit, win.visible]);
  const attention = session && (session.status === "error" ? "failed" : session.status === "waiting" && session.alive ? "needs" : undefined);

  const where = useDaemon((c) => (alone ? c.state?.workspaces.find((w) => w.id === workspaceId)?.name : undefined));
  const title = paneTitle(content, session);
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
      shown: { split: false, zoom: single || size !== "s" },
      onRename: () => setRenaming(paneId),
      onChanges: () => session && showChanges(workspaceId, session.id),
    });

  const symbol = profile ? (
    <AgentLogo profile={profile} size={15} tone="mono" />
  ) : content.kind === "browser" ? (
    <GlobeIcon />
  ) : content.kind === "files" ? (
    <FolderIcon />
  ) : (
    <PlusIcon />
  );

  // A right-click on the header is the "…" menu, as on tabs and sidebar rows.
  const context = useContextMenu<null>({ items: menu, longPress: false, disabled: !sid, "aria-label": `More for ${title}` });

  // The keyboard is in the pane that was clicked: its field takes it, unless something in the pane has it.
  const takeKeys = () => {
    const at = document.activeElement;
    if (!wrap.current || (at && at !== document.body && !at.contains(wrap.current) && !(wrap.current.contains(at) && onlyRead(at)))) return;
    focusField(wrap.current);
  };
  // The header's gestures: drag the pane by it; a double-click zooms. A press on it selects no words
  // and takes the keyboard from nothing in the pane.
  const gestures = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => startPaneDrag(e, paneId, <PaneLabel symbol={symbol} title={title} />, actions.moveTo),
    onMouseDown: (e: MouseEvent<HTMLElement>) => {
      if ((e.target as Element).closest("input, textarea")) return;
      e.preventDefault();
      if (!wrap.current?.contains(document.activeElement)) {
        (document.activeElement as HTMLElement | null)?.blur();
        takeKeys();
      }
    },
    onDoubleClick: (e: MouseEvent<HTMLElement>) => !(e.target as Element).closest(HEAD_CONTROLS) && actions.zoom(),
  };
  // A preview or the files have a toolbar of their own: it is the header (paneChrome.ts).
  const hosted = !sid && (content.kind === "browser" || content.kind === "files");
  // The pane's controls: bare symbols, the toolbar's kind. "More" only when it holds something they do not
  // (a hosted toolbar has a "…" of its own; splitting stays in the window's Layout menu and keys).
  const controls = measured && (
    <div className="na-pane__actions" role="toolbar" aria-label={`${title}: pane`} {...keysStay}>
      {isClaude && sid && size !== "s" && <ClaudeViewSwitch sid={sid} />}
      {/* The same size in every header (a preview's address row sizes its own buttons to it). */}
      <GlassGroup bare size="sm" className="na-pane__group">
        {size !== "s" && !single && (
          <HeadButton label={zoomed ? "Restore size" : "Zoom"} keys={combo(KEYS.zoom)} icon={zoomed ? <ArrowsCompressIcon /> : <ArrowsExpandIcon />} onClick={actions.zoom} />
        )}
        {(session || !hosted) && (
          <Menu aria-label={`More for ${title}`} placement="bottom-end" items={menu()} trigger={<GlassGroupButton icon={<EllipsisIcon />} aria-label="More" title="More" />} />
        )}
        {!alone && <HeadButton label={session?.alive ? "Stop and close" : "Close"} keys={combo(KEYS.close)} icon={<XmarkIcon />} onClick={actions.close} />}
      </GlassGroup>
    </div>
  );

  const isLauncher = !sid && content.kind === "empty";
  const name = (
    <span className="na-pane__name">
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
            onValueChange={(next) => void client.req({ m: "session_rename", p: { id: session.id, title: next } }).catch((e) => toast((e as Error).message, { tone: "danger" }))}
            required
            maxLength={120}
            editLabel={() => "Rename the agent"}
          />
        ) : (
          <span className="na-pane__title-text">{title}</span>
        )}
      </span>
      {twin && (
        <span className="na-pane__twin" aria-label={`number ${twin}`}>
          {twin}
        </span>
      )}
      {alone && where && <span className="na-pane__where">{where}</span>}
      {/* Said once: the light at the pane's edge says it, or a chat that has the room in its prompt bar and its cards. */}
      {session && SAYS.has(session.status) && (session.alive || session.status === "error") && !(lit && session.status !== "error") && !(chat && (alone || size === "l")) && (
        <AgentStatus className="na-pane__status" status={session.status} alive={session.alive} since={session.status_since} variant={size === "l" || (measured === "mw" && !!attention) ? "pill" : "dot"} />
      )}
    </span>
  );

  return (
    <div
      ref={wrap}
      className="na-pane"
      data-alone={alone || undefined}
      data-chat={chat || undefined}
      data-launcher={isLauncher || undefined}
      data-pane-id={paneId}
      data-tour={index === 0 ? "pane" : undefined}
      data-focused={focused || undefined}
      data-attention={attention}
      data-light-still={!win.visible ? "all" : still ? "run" : undefined}
      data-lit={lit || undefined}
      data-size={size}
      data-hosted={hosted || undefined}
      onPointerDownCapture={actions.focus}
      onFocusCapture={(e) => !focused && wrap.current!.contains(e.target) && wentTo(e) && actions.focus()}
      onClick={() => document.getSelection()?.isCollapsed !== false && takeKeys()}
    >
      {/* (What the light says to the eye.) */}
      <section className="na-pane__surface" aria-label={lit && session ? `${title}, ${STATUS[session.status].label}` : title}>
        {!hosted && !alone && (
          <header className="na-pane__head" {...gestures} onContextMenu={context.getTriggerProps(null).onContextMenu}>
            {name}
            <span className="na-pane__fill" />
            {controls}
          </header>
        )}
        {context.menu}
        {inToolbar && slot.title && !isLauncher && createPortal(name, slot.title)}
        {inToolbar && slot.tools && !isLauncher && createPortal(controls, slot.tools)}
        <div className="na-pane__body">
          <Body
            workspaceId={workspaceId}
            paneId={paneId}
            content={content}
            session={session}
            sid={sid}
            claudeView={claudeView}
            face={face}
            // While the title is edited the keyboard is the title's: the terminal or the composer
            // takes it back when the name is saved.
            focused={focused}
            keys={keys && !renaming}
            webgl={webgl}
            pending={pending}
            actions={actions}
            chrome={hosted ? { tools: controls, ...gestures } : undefined}
          />
        </div>
      </section>
      <IntelligenceLight active={lit} variant="edge" tone={plan.phase.tone} palette={plan.settings.palette} entrance={litAtMount.current ? "glow" : "pour"} />
      {dragging && <div className="na-pane__lifted" aria-hidden />}
      {dropEdge && <div className="na-pane__drop" data-edge={dropEdge} aria-hidden />}
    </div>
  );
}, (a, b) => a.paneId === b.paneId && a.focused === b.focused && a.zoomed === b.zoomed && a.alone === b.alone && a.single === b.single && a.leaving === b.leaving && a.webgl === b.webgl && a.index === b.index && a.twin === b.twin && a.actions === b.actions && a.workspaceId === b.workspaceId && sameContent(a.content, b.content));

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

/** A button of the header's capsule, with its name and shortcut in the tooltip. */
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
      <GlassGroupButton icon={icon} aria-label={label} onClick={onClick} />
    </Tooltip>
  );
}

/** Memoised: a pane that re-renders for its header or its wall (R19) does not rebuild its chat. */
const Body = memo(function Body({ workspaceId, paneId, content, session, sid, claudeView, face, focused, keys, webgl, pending, actions, chrome }: {
  workspaceId: string;
  paneId: string;
  content: PaneContent;
  session: Session | undefined;
  sid: string | null;
  claudeView: boolean;
  face: Face;
  /** The pane is the focused one of its wall (how it looks). */
  focused: boolean;
  /** …and has the keyboard (its wall is on screen, its title is not being edited). */
  keys: boolean;
  webgl: boolean;
  pending: string | undefined;
  actions: PaneActions;
  /** The pane's controls and header gestures, for content whose own toolbar is the header. */
  chrome?: PaneChrome;
}) {
  const ended = session && !session.alive ? <Ended session={session} /> : undefined;
  const tree = useTreeRow(session);
  if (sid && session)
    return (
      <>
        {face.kept && (
          <WallShownContext.Provider key={`chat ${session.id}`} value={face.flag}>
            <div className="na-pane__chat" data-behind={face.chat ? undefined : ""} inert={!claudeView}>
              <ClaudeView session={session} webgl={webgl} focused={focused} keys={keys && claudeView} shown={claudeView} onFocus={actions.focus} ended={ended} above={claudeView ? tree : null} />
            </div>
          </WallShownContext.Provider>
        )}
        {!claudeView && (
          <div key={`terminal ${session.id}`} className="na-pane__term" data-coming={face.chat ? "" : undefined} data-foot={tree && session.alive ? "" : undefined}>
            <TerminalView sid={sid} focused={keys} startedAt={session.started_at} webgl={webgl} glass onFocus={actions.focus} onReady={face.drawn} />
          </div>
        )}
        {!claudeView && (tree || ended) && (
          <Foot>
            {tree}
            {ended}
          </Foot>
        )}
      </>
    );
  if (content.kind === "browser") return <BrowserPane url={content.url} keys={keys} chrome={chrome} onFocus={actions.focus} onNavigate={(url) => actions.setContent({ kind: "browser", url })} />;
  if (content.kind === "files")
    return (
      <FilesPane
        workspaceId={workspaceId}
        path={content.path}
        file={content.file}
        chrome={chrome}
        keys={keys}
        onFocus={actions.focus}
        onNavigate={(to) => actions.setContent({ kind: "files", path: to.path, ...(to.file ? { file: to.file } : {}) })}
      />
    );
  // Starting: the launcher's choice is on its way, or the layout knows the agent before the state does.
  if (pending || sid) return <Waiting>{pending ? `Starting ${pending}` : "Connecting"}</Waiting>;
  return <EmptyPane workspaceId={workspaceId} paneId={paneId} focused={keys} actions={actions} />;
});

function Waiting({ children }: { children: ReactNode }) {
  return (
    <div className="na-pane__state" role="status">
      <Spinner size="sm" />
      <span>{children}…</span>
    </div>
  );
}

/**
 * The process is gone: stopped (asked for, or it ended by itself) or crashed, with Restart. A crash
 * is already said by the header's "Failed" and the red rim: the banner adds only why, or how on.
 * `said`: the pane tells the whole story already (it ended before a word was said), so there is only the way on.
 */
/** What stands under a terminal, which ends above it (trees.css `--na-foot`): in a narrow pane it has two lines. */
function Foot({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const body = el?.parentElement;
    if (!el || !body) return;
    const measure = () => body.style.setProperty("--na-foot", `${el.offsetHeight + 14}px`);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => {
      seen.disconnect();
      body.style.removeProperty("--na-foot");
    };
  }, []);
  return (
    <div ref={box} className="na-pane__foot">
      {children}
    </div>
  );
}

function Ended({ session, said }: { session: Session; said?: boolean }) {
  const client = useClient();
  const crashed = session.status === "error";
  const notices = useDaemon((c) => c.state?.orchestrator?.messages);
  return (
    <div className="na-pane__ended">
      <Banner
        size="sm"
        variant="plain"
        tone="neutral"
        icon={false}
        title={said ? undefined : crashed ? (crashReason(session, notices) ?? "It ended by itself") : "The agent has stopped"}
        actions={
          <Button size="sm" variant="soft" leadingIcon={<ArrowClockwiseIcon />} onClick={() => void client.req({ m: "session_restart", p: { id: session.id } }).catch((e: Error) => toast.error(e.message))}>
            Restart
          </Button>
        }
      />
    </div>
  );
}
