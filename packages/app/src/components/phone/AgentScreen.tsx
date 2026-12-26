// Phones: one agent, full screen (D96). Written as "a bar, then content" inside the shell:
//
//  - Fluid Goo's NavigationBar, inline: the agent's name, Back (with a mark when another agent
//    needs you) and one button for everything else about the agent.
//  - Its run status as an island under the bar while it works, waits for you or has failed.
//  - The body: the Claude chat, or the terminal with its keys.
//  - The shell's dock (PhoneApp provides it as the shell slot): the chat puts its composer there,
//    the terminal its keys; a notice (stopped, no connection) stands on top of them.
//
// The chat decides how it scrolls: once it docks its composer, the shell's scroller is the
// conversation ("flow"); until then, and for the terminal, the body fills the room between bar
// and dock and scrolls for itself ("fill").
import { RequestError, type Session } from "@neuralagent/protocol";
import { inOrder, PromptDialog, toast } from "@neuralagent/ui";
import {
  ActionSheet,
  ArrowClockwiseIcon,
  ArrowTriangleBranchIcon,
  Banner,
  BubbleLeftIcon,
  Button,
  CopyIcon,
  Dialog,
  EllipsisIcon,
  EmptyState,
  GlobeIcon,
  NavigationBar,
  NavigationBarButton,
  PencilIcon,
  PlusIcon,
  RunStatusBar,
  StopFillIcon,
  TerminalIcon,
  XmarkIcon,
  type ActionSheetAction,
  type RunState,
} from "fluid-goo";
import { Component, useEffect, useLayoutEffect, useRef, useState, type ReactNode, useMemo } from "react";
import { humanError } from "../../lib/agentReason";
import { agentSays } from "../../lib/agentui";
import { phoneRouter } from "../../lib/phoneRoute";
import { islandShown, runOf } from "../../lib/runIsland";
import { Docked, useShellSlots } from "../../lib/shellSlots";
import { isLocal } from "../../lib/previewBridge";
import { useChanges, useClient, useDaemon, usePlatform } from "../../lib/store";
import { useSeen } from "../workspace/useSeen";
import { ClaudeView } from "../claude/ClaudeView";
import { useRunStep } from "../claude/useRunStep";
import { KeyBar } from "../KeyBar";
import { showTerminalText } from "../TerminalText";
import { TerminalView } from "../TerminalView";
import { useCloseAsk } from "../trees/tree";
import { useTreeRow } from "../trees/TreeRow";
import { setAgentChat, useAgentChat } from "../workspace/ClaudeViewSwitch";
import { IslandOverrideContext, type IslandOverride } from "../workspace/islandOverride";
import { launchable } from "../../lib/profiles";
import { agentFor, readLast } from "../agents/start";
import { saidLine } from "../agents/said";
import { useStartAgent } from "../agents/useStartAgent";
import { cachedAgent, useOpenAgent } from "../../lib/openAgent";
import { ConnectionNotice } from "./ConnectionBanner";
import { useBackCloses } from "./overlay";
import { Waiting } from "./Waiting";

/** How the body sits in the shell (see the top of the file). */
export type AgentBody = "flow" | "fill" | "terminal";

/** Whether the chat docked its composer the last time: the next agent opens in that layout at once. */
let chatDocks = false;

const noop = () => {};
/** Back without words (one element, so the bar sees no change between renders). */
const NO_WORDS = <></>;

/** `value`, kept for `ms` after it turned false (an exit that needs the element a moment longer). */
function useKept(value: boolean, ms: number): boolean {
  const [kept, setKept] = useState(value);
  useEffect(() => {
    if (value) return setKept(true);
    const t = setTimeout(() => setKept(false), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return value || kept;
}

export function AgentScreen({ sid, backLabel, backMark, disconnected, onBody }: {
  sid: string;
  /** The page Back leads to ("Agents", a project's name). */
  backLabel: string;
  /** Another agent needs you: Back shows it. */
  backMark: boolean;
  disconnected: boolean;
  onBody: (body: AgentBody) => void;
}) {
  const client = useClient();
  const platform = usePlatform();
  const session = useDaemon((c) => c.state?.sessions[sid]);
  // What the chat is doing now ("Running npm test"), for the run capsule (useRunStep.ts).
  const step = useRunStep(sid);
  // "Done" means not looked at yet (D97): this screen showing a finished agent tells the computer so.
  const shownSessions = useMemo(() => (session ? { [sid]: session } : undefined), [sid, session]);
  const shownIds = useMemo(() => new Set([sid]), [sid]);
  useSeen(client, shownSessions, shownIds);
  const ready = useDaemon((c) => !!c.state && c.status === "open");
  const engine = useDaemon((c) => c.state?.profiles.find((p) => p.id === session?.profile_id)?.engine ?? "shell");
  const ws = useDaemon((c) => c.state?.workspaces.find((w) => w.id === session?.workspace_id));
  const notices = useDaemon((c) => c.state?.orchestrator?.messages);
  const showChanges = useChanges((c) => c.show);
  const { dock } = useShellSlots();

  // A just-started agent can be a moment ahead of the state: wait briefly before "gone". Opened
  // from a notification, the screen shows the name this device remembers meanwhile.
  const [patient, setPatient] = useState(true);
  useEffect(() => {
    if (session || !ready) return;
    const t = setTimeout(() => setPatient(false), 2500);
    return () => clearTimeout(t);
  }, [session, ready]);
  const connecting = !session && (!ready || patient);

  const claude = !!session && engine === "claude";
  const shell = engine === "shell";
  const chat = useAgentChat(sid, true) && claude;

  // Flow or fill: does the chat dock its composer?
  const [docks, setDocks] = useState(chatDocks);
  useLayoutEffect(() => {
    if (!dock || !chat) return;
    const read = () => {
      chatDocks = !!dock.querySelector(":scope > :not([data-na-dock])");
      setDocks(chatDocks);
    };
    read();
    const seen = new MutationObserver(read);
    seen.observe(dock, { childList: true });
    return () => seen.disconnect();
  }, [dock, chat]);
  // (An ended chat has no composer to dock, but its conversation still scrolls with the page.)
  const body: AgentBody = !session ? "flow" : !chat ? "terminal" : docks || !session.alive ? "flow" : "fill";
  useLayoutEffect(() => onBody(body), [body, onBody]);

  // A layer inside the body (a subagent's conversation) takes the bar over: its title, its Back.
  const [layer, setLayer] = useState<IslandOverride | null>(null);

  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [closing, setClosing] = useState(false);
  // "New … here" in the menu: one tap, the agent used last in this project.
  const profiles = useDaemon((c) => c.state?.profiles);
  const catalog = useDaemon((c) => c.state?.catalog);
  const openAgent = useOpenAgent();
  const { start } = useStartAgent((s) => openAgent(s.id));
  const next = ws ? agentFor(launchable(profiles, catalog), ws.id, readLast()) : undefined;
  const more = useRef<HTMLButtonElement>(null);
  useBackCloses(menu, () => setMenu(false));
  useBackCloses(renaming, () => setRenaming(false));
  useBackCloses(closing, () => setClosing(false));

  const back = () => void phoneRouter().pop();
  const fail = (e: unknown) => void toast((e as Error).message, { tone: "danger" });
  const restart = () => void client.req({ m: "session_restart", p: { id: sid } }).catch(fail);
  // Merged or discarded here: back to where one came from, unless one went there meanwhile.
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const tree = useTreeRow(session, true, () => here.current && back());
  const askClose = useCloseAsk();
  // (After Merge or Discard the agent is gone already.)
  const close = () => client.req({ m: "session_close", p: { id: sid } }).then(back, (e) => (e instanceof RequestError && e.code === "not_found" ? back() : fail(e)));

  const actions: ActionSheetAction[] = [];
  if (session) {
    if (claude) actions.push(chat ? { id: "view", label: "Show the terminal", icon: <TerminalIcon /> } : { id: "view", label: "Show the chat", icon: <BubbleLeftIcon /> });
    actions.push({ id: "rename", label: "Rename", icon: <PencilIcon /> });
    // (localhost is the computer's own: from a phone it leads nowhere.)
    if (session.preview_url && (platform.kind === "desktop" || !isLocal(session.preview_url))) actions.push({ id: "preview", label: "Open the preview", description: session.preview_url.replace(/^https?:\/\//, ""), icon: <GlobeIcon /> });
    if (session.worktree) actions.push({ id: "changes", label: "Review its changes", description: session.worktree.branch, icon: <ArrowTriangleBranchIcon /> });
    else if (ws?.git) actions.push({ id: "changes", label: "Changes", description: ws.git.changed ? `${ws.git.branch} · ${ws.git.changed} changed` : ws.git.branch, icon: <ArrowTriangleBranchIcon /> });
    if (!chat) actions.push({ id: "copy", label: "Select and copy text", icon: <CopyIcon /> });
    if (ws && next) actions.push({ id: "new", label: `New ${next.name} here`, description: ws.name, icon: <PlusIcon /> });
    actions.push({ id: "restart", label: "Restart", icon: <ArrowClockwiseIcon /> });
    if (session.alive) actions.push({ id: "stop", label: "Stop", description: shell ? "Ends the terminal and keeps its screen" : "Ends the agent and keeps its screen", icon: <StopFillIcon /> });
    actions.push({ id: "close", label: session.alive ? "Stop and close" : "Close", icon: <XmarkIcon />, destructive: true });
  }
  const onAction = (a: string) => {
    if (!session) return;
    if (a === "view") setAgentChat(sid, !chat);
    if (a === "rename") setRenaming(true);
    if (a === "preview" && session.preview_url) platform.openExternal(session.preview_url);
    if (a === "changes") showChanges(session.workspace_id, session.worktree ? sid : undefined);
    if (a === "copy") showTerminalText(sid);
    if (a === "new" && ws && next) void start(ws.id, next);
    if (a === "restart") restart();
    if (a === "stop") void client.req({ m: "session_stop", p: { id: sid } }).catch(fail);
    if (a === "close") void askClose(session, close, () => (session.alive ? setClosing(true) : void close()));
  };

  // The run island: only while there is something to say that the chat does not say itself (runIsland.ts).
  const run = runOf(session);
  const shown = islandShown(session, { says: chat && docks, covered: !!layer });
  const kept = useKept(shown, 320);
  const last = useRef<RunState>("running");
  if (run) last.current = run;
  const failed = run === "error" ? humanError(saidLine(session!, agentSays(session!, notices)) || saidLine(session!, session!.last_line ?? "")).text : undefined;

  const title = layer?.title ?? session?.title ?? cachedAgent(sid)?.title ?? "Agent";
  const stopped = !!session && !session.alive && session.status !== "error";

  return (
    <>
      <NavigationBar
        // The agent's name needs the room: Back is the chevron alone, and when another agent needs
        // you an orange dot sits on it (phone.css), not a mark beside it that widens the button.
        className={backMark && !layer ? "na-agent__nav na-agent__nav--mark" : "na-agent__nav"}
        titleDisplay="inline"
        title={title}
        onBack={layer ? layer.onBack : back}
        backLabel={layer ? `Back to ${layer.backLabel}` : `Back to ${backLabel}${backMark ? " (another agent needs you)" : ""}`}
        backTitle={layer ? layer.backLabel : NO_WORDS}
        trailing={session && !layer ? <NavigationBarButton ref={more} icon={<EllipsisIcon />} aria-label={`More for ${session.title}`} onClick={() => setMenu(true)} /> : undefined}
      />
      <div className="na-agent__run" data-on={shown ? "" : undefined}>
        <div className="na-agent__run-inner">
          {(shown || kept) && (
            <RunStatusBar
              variant="island"
              open={shown}
              state={run ?? last.current}
              startedAt={session?.status_since}
              step={step}
              reason={failed}
              onRetry={run === "error" ? restart : undefined}
              labels={{ states: { running: session?.status === "starting" ? "Starting" : "Working", paused: "Needs you" }, retry: "Restart", bar: "What the agent is doing" }}
            />
          )}
        </div>
      </div>
      <IslandOverrideContext.Provider value={setLayer}>
        {!session ? (
          <div className="na-agent__state">
            {connecting ? (
              <Waiting>Connecting</Waiting>
            ) : (
              <EmptyState
                illustration="agents"
                title="This agent is gone"
                description="It was closed on the computer."
                actions={
                  <Button variant="soft" onClick={back}>
                    Back to {backLabel}
                  </Button>
                }
              />
            )}
          </div>
        ) : !dock ? (
          // The dock comes one render later (its element): a terminal's room and hint are there at once.
          chat ? null : <TerminalRoom />
        ) : chat ? (
          <ChatGuard key={`${sid}|${session.started_at}`} onTerminal={() => setAgentChat(sid, false)}>
            <div className={body === "fill" ? "na-agent__fill" : "na-agent__flow"}>
              <ClaudeView session={session} webgl onFocus={noop} />
            </div>
          </ChatGuard>
        ) : (
          <TerminalBody session={session} />
        )}
      </IslandOverrideContext.Provider>
      {/* What stands on the composer: the connection first, else that the agent has stopped. */}
      {session && dock && tree && !disconnected && (
        <Docked>
          <div data-na-dock="notice">{tree}</div>
        </Docked>
      )}
      {session && dock && (disconnected || stopped) && (
        <Docked>
          <div data-na-dock="notice">
            {disconnected ? (
              <ConnectionNotice />
            ) : (
              <Banner
                size="sm"
                variant="material"
                tone="neutral"
                layout="inline"
                icon={false}
                title="The agent has stopped"
                actions={
                  <Button variant="soft" leadingIcon={<ArrowClockwiseIcon />} onClick={restart}>
                    Restart
                  </Button>
                }
              />
            )}
          </div>
        </Docked>
      )}
      {session && (
        <>
          {/* A list that grows out of "…", where the finger is (not a sheet from below). */}
          <ActionSheet open={menu} onOpenChange={setMenu} anchorRef={more} title={session.title} message={ws?.name} actions={actions} onAction={onAction} presentation="popover" />
          <PromptDialog
            open={renaming}
            onOpenChange={setRenaming}
            title="Rename the agent"
            label="Name"
            defaultValue={session.title}
            confirmLabel="Rename"
            onSubmit={(name) => (name === session.title ? undefined : client.req({ m: "session_rename", p: { id: sid, title: name } }))}
          />
          <Dialog
            open={closing}
            onOpenChange={setClosing}
            size="sm"
            title={`Stop and close ${session.title}?`}
            description={`The ${shell ? "terminal" : "agent"} stops and its screen closes.`}
            actions={inOrder({ label: "Stop", variant: "destructive", onClick: close }, { label: "Cancel" })}
          />
        </>
      )}
    </>
  );
}

function TerminalBody({ session }: { session: Session }) {
  return (
    <>
      <TerminalRoom>
        <TerminalView sid={session.id} focused startedAt={session.started_at} webgl touch onFocus={noop} />
      </TerminalRoom>
      {session.alive && (
        <Docked>
          <div data-na-dock="keys">
            <KeyBar sid={session.id} />
          </div>
        </Docked>
      )}
    </>
  );
}

/**
 * The terminal's room, with a calm hint until the terminal has drawn itself (its font may still be
 * on its way to the phone, its screen on its way from the computer). The hint waits a moment, so a
 * terminal that is there at once never shows it.
 */
function TerminalRoom({ children }: { children?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => !!el.querySelector(".xterm-screen") && (setDrawn(true), true);
    if (check()) return;
    const seen = new MutationObserver(() => check() && seen.disconnect());
    seen.observe(el, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, []);
  return (
    <div ref={box} className="na-agent__fill na-agent__term">
      {children}
      {!drawn && (
        <div className="na-agent__term-wait">
          <Waiting>Opening the terminal</Waiting>
        </div>
      )}
    </div>
  );
}

/** The chat failed to draw: the terminal is still there, and it is the same agent. */
class ChatGuard extends Component<{ onTerminal: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="na-agent__state">
        <EmptyState
          tone="error"
          title="The chat could not be shown"
          description="The agent is fine. Its terminal shows the same conversation."
          actions={
            <Button variant="soft" leadingIcon={<TerminalIcon />} onClick={this.props.onTerminal}>
              Show the terminal
            </Button>
          }
        />
      </div>
    );
  }
}
