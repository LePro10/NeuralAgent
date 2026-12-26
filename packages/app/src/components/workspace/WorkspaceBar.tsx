// The workspace's part of the window toolbar (DesktopApp's slot, via <InToolbar>):
//
//   [name | tabs + | the lone pane's header]  · · · drag space · · ·  [⎇ changes | files | layout ▾]  [+ New agent ▾]
//
// One tab needs no tab strip: the workspace's name stands there. A pane that has the workspace to
// itself (one pane in one tab) has no header row of its own: its title and its
// controls stand here (`HeadSlot`), and its chat fades out under them. The symbols are bare: no
// capsules, no glass (D113). "New agent" is a word among them; blue is for what the agents at work
// ask of you (Allow, Send), and for an empty workspace, where starting one is all there is to do.
//
// A tab says at most one thing about its agents: a mark when one of them needs you (orange) or
// failed (red), and only while the tab is not in front (in front, the pane itself says it).
// Right-click or double-click a tab to rename or close it; the layout menu has the same.
// The bar gives way in a fixed order as the window narrows: the tabs scroll first (they keep at
// least ~2 tabs' room), then the labels fold into their symbols.
import type { Tab } from "@neuralagent/protocol";
import {
  AgentStatusSymbol,
  ArrowTriangleBranchIcon,
  Button,
  CheckmarkIcon,
  ColumnsIcon,
  DownloadIcon,
  FolderIcon,
  GlassGroup,
  GlassGroupButton,
  Kbd,
  Menu,
  PencilIcon,
  PlusIcon,
  SquareGrid2x2Icon,
  Tabs,
  Tooltip,
  XmarkIcon,
  useContextMenu,
  useElementWidth,
  type MenuEntry,
} from "fluid-goo";
import { useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { focusField, keysStay } from "../../lib/keyboard";
import { panes } from "../../lib/layout";
import { TitleText } from "../desktop/PageFrame";
import { useCatalogSheet, useChanges, useDaemon, useUi } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { useAgentChoices, useNoAgent } from "../EmptyPane";
import { choiceDetails } from "./agents";
import { useFilesSupported } from "../files/support";
import { useOffline } from "../phone/ConnectionBanner";
import { combo, KEYS, shortcut } from "./keys";
import { RowsIcon } from "./paneMenu";
import { twinNumbers } from "./twins";
import { sessionsOf, useWorkspaceSessions, type WorkspaceApi } from "./useWorkspace";

/** Grid presets of the layout menu (one pane needs none: closing panes gets there). */
const PRESETS = [2, 4, 6, 9, 16];
/** The id prefix of the tabs (`<prefix>-tab-<id>`), so a right-click finds its tab. */
export const TAB_PREFIX = "na-wstab";
const tabIdOf = (el: Element | null) => el?.closest("[role=tab]")?.id.slice(`${TAB_PREFIX}-tab-`.length) ?? null;


export function WorkspaceBar({ workspaceId, api, lone, setTitle, setTools }: {
  workspaceId: string;
  api: WorkspaceApi;
  /** A pane has the workspace to itself: it fills the two places below with its header. */
  lone: boolean;
  setTitle: (el: HTMLElement | null) => void;
  setTools: (el: HTMLElement | null) => void;
}) {
  const { layout, tab, ops } = api;
  const bar = useRef<HTMLDivElement>(null);
  const width = useElementWidth(bar);
  const name = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId)?.name) ?? "";
  const git = useDaemon((c) => c.state?.workspaces.find((w) => w.id === workspaceId)?.git);
  const sessions = useWorkspaceSessions(workspaceId);
  const showChanges = useChanges((c) => c.show);
  const offline = useOffline();
  const openCatalog = useCatalogSheet((c) => c.setOpen);
  const { worktrees, setWorktrees } = useUi();
  const filesOk = useFilesSupported();
  const agents = useAgentChoices();
  const lastClicked = useRef<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  // When the bar runs out of room the tabs give way first (they shrink to their minimum and
  // scroll); only a bar that still overflows then folds its labels: 1 = the branch shows just its
  // count, 2 = "New agent" shows just its symbol. A label comes back once the bar is wider than
  // where it folded (no flicker at the edge); new tabs or a new branch start over.
  const [fold, setFold] = useState(0);
  const foldedAt = useRef<number[]>([]);
  const tabCount = layout?.tabs.length ?? 0;
  const branchKey = git ? `${git.branch}:${git.changed}` : "";
  useLayoutEffect(() => {
    foldedAt.current = [];
    setFold(0);
  }, [tabCount, branchKey, lone]);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || width === 0) return;
    if (el.scrollWidth > el.clientWidth + 1 && fold < 2) {
      foldedAt.current[fold] = width;
      setFold(fold + 1);
    } else if (fold > 0 && width > (foldedAt.current[fold - 1] ?? Infinity) + 8) setFold(fold - 1);
  });

  // The tab in front is in sight, however narrow the strip gets.
  useLayoutEffect(() => strip.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ inline: "nearest", block: "nearest" }), [width, fold, tab?.id, tabCount]);

  const tabMenu = (t: Tab | undefined): MenuEntry[] =>
    t
      ? [
          { label: "Rename tab…", icon: <PencilIcon />, onSelect: () => ops.renameTab(t) },
          { label: "New tab…", icon: <PlusIcon />, shortcut: shortcut("newTab"), onSelect: ops.addTab },
          { separator: true },
          { label: "Close tab", icon: <XmarkIcon />, danger: true, onSelect: () => ops.closeTab(t) },
        ]
      : [];
  // The menu opens on the whole strip; the tab it is about wears the ring (rounded, like the tab)
  // while it is open, not the strip (workspace.css).
  const marked = useRef<Element | null>(null);
  const context = useContextMenu<null>({
    items: () => tabMenu(layout?.tabs.find((t) => t.id === lastClicked.current)),
    "aria-label": "Tab",
    onOpenChange: (open) => {
      if (open) return;
      marked.current?.removeAttribute("data-na-context");
      marked.current = null;
    },
  });
  if (!layout || !tab) return null;

  const urgent = (t: Tab): "needs" | "failed" | null => {
    const list = sessionsOf(t).flatMap((s) => (sessions?.[s] ? [sessions[s]] : []));
    if (list.some((s) => s.status === "waiting" && s.alive)) return "needs";
    if (list.some((s) => s.status === "error")) return "failed";
    return null;
  };
  // A long name is cut with an ellipsis (the whole name in its tooltip). With more than one tab, the
  // tab in front and the one under the pointer show a close button (Chrome's and Safari's way);
  // keyboard and screen readers close a tab from its menu (Shift+F10) or the Layout menu.
  const closable = layout.tabs.length > 1;
  // Two tabs of one name are numbered, as their panes and rows are.
  const twins = twinNumbers(layout.tabs.map((t) => t.id), (id) => layout.tabs.find((t) => t.id === id)?.title);
  const items = layout.tabs.map((t) => {
    const mark = t.id === tab.id ? null : urgent(t);
    return {
      value: t.id,
      label: (
        <span className="na-wsbar__label" title={t.title}>
          {t.title}
          {twins.has(t.id) && <span className="na-wsbar__twin"> {twins.get(t.id)}</span>}
        </span>
      ),
      icon: mark ? <AgentStatusSymbol status={mark} size="small" label={mark === "needs" ? "An agent here needs you" : "An agent here failed"} /> : undefined,
      badge: closable ? (
        <span className="na-wsbar__close" data-close={t.id} aria-hidden title={`Close ${t.title}`}>
          <XmarkIcon size={11} />
        </span>
      ) : undefined,
    };
  });

  const inFront = () => document.querySelector(`[data-wall="${CSS.escape(tab.id)}"] [data-focused]`);
  const count = panes(tab.root).length;
  // Nothing runs here yet: the pane itself is the choice of agent, so the bar only names the place.
  const start = lone && panes(tab.root).every((p) => p.content.kind === "empty");
  const changed = git?.changed ?? 0;
  const branchLabel = git ? `${git.branch}${changed ? ` · ${changed}` : ""}` : "";
  const gitTitle = git && `${git.branch}: ${changed === 1 ? "1 changed file" : `${changed || "no"} changed files`}. Show changes`;
  const wide = fold < 1;
  const newLabel = fold < 2;

  // Short enough never to scroll (a desktop menu stops at 360 px, and a menu that scrolls flashes
  // its scrollbar under the pointer): no headings, and the tab's other actions live on the tab
  // (right-click; double-click renames, "+" adds one).
  const tabbed = layout.tabs.length > 1;
  const layoutItems: MenuEntry[] = [
    { label: "Split right", icon: <ColumnsIcon />, shortcut: shortcut("splitRight"), onSelect: () => ops.split("row") },
    { label: "Split down", icon: <RowsIcon />, shortcut: shortcut("splitDown"), onSelect: () => ops.split("column") },
    { label: "Even out", icon: <SquareGrid2x2Icon />, disabled: count < 2, onSelect: ops.evenOut },
    { separator: true },
    ...PRESETS.map((n) => ({
      label: `${n} panes`,
      icon: <CheckmarkIcon style={n === count ? undefined : { visibility: "hidden" }} />,
      disabled: n < count,
      onSelect: () => ops.arrange(n),
    })),
    { separator: true },
    { label: "New tab…", icon: <PlusIcon />, shortcut: shortcut("newTab"), onSelect: ops.addTab },
  ];
  const details = choiceDetails(agents);
  const { none } = useNoAgent();
  const agentItems: MenuEntry[] = [
    ...agents.map((p) => ({
      label: details[p.id] ? (
        <span className="na-agent-item">
          {p.name}
          <span className="na-agent-item__detail">{details[p.id]}</span>
        </span>
      ) : (
        p.name
      ),
      icon: <AgentLogo profile={p} size={17} />,
      onSelect: () => void ops.startAgent(p),
    })),
    { separator: true },
    ...(git && !none ? [{ label: "Own worktree per agent", icon: worktrees ? <CheckmarkIcon /> : <ArrowTriangleBranchIcon />, onSelect: () => setWorktrees(!worktrees) }] : []),
    { label: "Install agents…", icon: <DownloadIcon />, onSelect: () => openCatalog(true) },
  ];

  return (
    <div ref={bar} className="na-wsbar" {...keysStay}>
      {!tabbed && (!lone || start) && (
        <div className="na-wsbar__name">
          <TitleText title={name} />
        </div>
      )}
      {lone && <div ref={setTitle} className="na-wsbar__pane" />}
      {tabbed && (
      <div
        ref={strip}
        className="na-wsbar__tabs"
        // The arrow keys walk the strip, and the panes behind it leave the keyboard there; Enter goes in.
        onKeyDownCapture={(e) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) e.currentTarget.dataset.walking = "";
          else if (e.key === "Enter") {
            e.preventDefault();
            delete e.currentTarget.dataset.walking;
            focusField(inFront());
          }
        }}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && document.hasFocus() && delete e.currentTarget.dataset.walking}
        onContextMenuCapture={(e) => {
          lastClicked.current = tabIdOf(e.target as Element);
          marked.current?.removeAttribute("data-na-context");
          marked.current = (e.target as Element).closest("[role=tab]");
          marked.current?.setAttribute("data-na-context", "");
        }}
        onDoubleClick={(e) => {
          if ((e.target as Element).closest("[data-close]")) return;
          const t = layout.tabs.find((x) => x.id === tabIdOf(e.target as Element));
          if (t) ops.renameTab(t);
        }}
        // A tab's close button lives inside the tab: its press must not pick the tab.
        onPointerDownCapture={(e) => (e.target as Element).closest("[data-close]") && e.stopPropagation()}
        onClickCapture={(e) => {
          const id = (e.target as Element).closest<HTMLElement>("[data-close]")?.dataset.close;
          const t = id ? layout.tabs.find((x) => x.id === id) : undefined;
          if (!t) return;
          e.preventDefault();
          e.stopPropagation();
          ops.closeTab(t);
        }}
      >
        <Tabs
          size="sm"
          idPrefix={TAB_PREFIX}
          aria-label="Tabs"
          data-tour="tabs"
          items={items}
          value={tab.id}
          onValueChange={ops.selectTab}
          onContextMenu={(e) => {
            // The menu hangs under the tab it is about (like a pop-up button's), not at the
            // pointer over the tab's own name (R5); Shift+F10 keeps the library's place.
            const tabEl = (e.target as Element).closest("[role=tab]");
            const r = tabEl?.getBoundingClientRect();
            const open = context.getTriggerProps(null).onContextMenu;
            if (!r || (e.clientX === 0 && e.clientY === 0)) return open(e);
            open(Object.assign(Object.create(e), { clientX: r.left + 6, clientY: r.bottom + 4, currentTarget: e.currentTarget, preventDefault: () => e.preventDefault() }));
          }}
        />
      </div>
      )}
      {context.menu}
      {tabbed && (
        <GlassGroup bare size="sm" className="na-wsbar__group">
          <Hint label="New tab" keys={combo(KEYS.newTab)}>
            <GlassGroupButton icon={<PlusIcon />} aria-label="New tab" data-new-tab onClick={ops.addTab} />
          </Hint>
        </GlassGroup>
      )}
      <span className="na-wsbar__space" data-tauri-drag-region />
      {lone && <div ref={setTools} className="na-wsbar__tools" />}
      <GlassGroup bare role="group" aria-label="Workspace" size="sm" className="na-wsbar__group">
        {git && (
          <Hint label={gitTitle ?? ""}>
            <GlassGroupButton
              icon={<ArrowTriangleBranchIcon />}
              label={wide ? <span className="na-wsbar__branch">{branchLabel}</span> : changed ? <span className="na-wsbar__count">{changed}</span> : undefined}
              aria-label={gitTitle ?? undefined}
              onClick={() => showChanges(workspaceId)}
            />
          </Hint>
        )}
        {filesOk && (
          <Hint label="Files of this project">
            <GlassGroupButton icon={<FolderIcon />} aria-label="Files" onClick={ops.openFiles} />
          </Hint>
        )}
        <Menu
          aria-label="Layout"
          placement="bottom-end"
          items={layoutItems}
          trigger={<GlassGroupButton icon={<SquareGrid2x2Icon />} aria-label="Layout" title="Layout" data-new-tab={tabbed ? undefined : true} />}
        />
      </GlassGroup>
      {/* Out of reach, an agent cannot start (the window's banner says why). */}
      {!offline && (
        <Menu
          aria-label="New agent"
          placement="bottom-end"
          items={agentItems}
          trigger={
            <Button variant="ghost" size="sm" className="na-wsbar__new" leadingIcon={<PlusIcon />} aria-label={newLabel ? undefined : "New agent"} title={`New agent (${shortcut("newAgent")} opens a new pane with the choice)`} data-tour="new-agent">
              {newLabel ? "New agent" : undefined}
            </Button>
          }
        />
      )}
    </div>
  );
}

/** A tooltip with the control's name and, when it has one, its shortcut. */
function Hint({ label, keys, children }: { label: string; keys?: string; children: ReactElement }) {
  return <Tooltip content={<TipText label={label} keys={keys} />} side="bottom">{children}</Tooltip>;
}

export function TipText({ label, keys }: { label: ReactNode; keys?: string }) {
  return (
    <span className="na-tip">
      {label}
      {keys && <Kbd keys={keys} size="sm" variant="plain" />}
    </span>
  );
}

