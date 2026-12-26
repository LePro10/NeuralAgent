/**
 * The Claude chat over the real CLI, built from the Fluid Goo Claude Code kit: the conversation
 * is read from Claude's transcript by the daemon, input and commands go into the CLI's terminal.
 * Menus that only exist in the terminal UI open the live terminal on top, so every CLI function
 * stays reachable.
 *
 * Hosts: a desktop pane (own scroller; the composer is mounted only while the pane has the
 * keyboard or Claude asks something), the phone shell (the composer renders into the shell's
 * dock and the shell's scroller is the conversation's) and the old phone frame (own scroller,
 * composer in place). The view sizes itself from its own width, never the viewport.
 */
import type { CvMessage, CvTask, Session } from "@neuralagent/protocol";
import { toast, useAiLight, useKeyboard, useLayoutMode } from "@neuralagent/ui";
import { Button, ChatGreeting, IntelligenceContext, Spinner, TerminalIcon, TerminalOutput, useLightPlan, useMobileShell } from "fluid-goo";
import { Dialog } from "../Dialog";
import { TranscriptNotice } from "fluid-goo/claude-code";
import { cloneElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode, type RefObject } from "react";
import { useCover } from "../../lib/cover";
import { last } from "../../lib/last";
import { phoneRouter, usePhoneNav } from "../../lib/phoneRoute";
import { sessionStateOf } from "../../lib/status";
import { Docked, useShellSlots } from "../../lib/shellSlots";
import { useClient, useDaemon } from "../../lib/store";
import { KeyBar } from "../KeyBar";
import { TerminalView } from "../TerminalView";
import { useOnScreen } from "../workspace/onScreen";
import { requestInWorkspace } from "../workspace/requests";
import { act, requestRewind, serverActions, STOP_AGENTS } from "./actions";
import { withPrompt } from "./bounded";
import { ChatScroll, classicBars, type ChatScrollHandle } from "./ChatScroll";
import { Composer } from "./Composer";
import { CwdContext, NarrowContext, ShowPlaceContext } from "./cwd";
import { lastTurn, latestTodo, openCalls, openTools, pendingUse, wasStopped, type Entry, type OpenCalls } from "./entries";
import { filesOf } from "./files";
import { useGate } from "./Gate";
import { ImageSidContext } from "./Images";
import { runStep, type RunInput } from "./runPhrase";
import { RunContext } from "./RunNote";
import { usePublishRunStep } from "./useRunStep";
import { usePendingPrompt } from "./pending";
import { TasksContext, type AgentRef } from "./Subagents";
import { SubagentView } from "./SubagentView";
import { activityWord, lastError } from "./transcriptData";
import { useFresh } from "./fresh";
import { useEntries, type Activity } from "./Transcript";
import { copyText } from "./Markdown";
import { flash, useChatSession } from "./useChatSession";
import { useConversation, useTaskList } from "./useConversation";
import { usePublishTasks, useTasksOpener } from "./useTasks";
import { agentIdOf, canStop, titleOf, trailOf } from "./work";

/** Sizes the CLI draws at while the view is shown (menus stay readable, nothing wraps oddly). */
const VIEW_COLS = 110;
const VIEW_ROWS = 36;
/** Below this width a pane folds look-ups and shortens paths. */
const NARROW = 460;

/** The conversation is on its way: said only when that takes a while (claude.css), so a quick one just stands there. */
const OPENING = (
  <div className="cc-empty cc-opening" role="status">
    <Spinner size="sm" label="" />
    Opening the chat
  </div>
);

export interface ClaudeViewProps {
  session: Session;
  webgl: boolean;
  onFocus: () => void;
  /** This view is the focused pane of its wall (a desktop pane that is not passes false). */
  focused?: boolean;
  /** …and has the keyboard (default: `focused`; false while its wall is kept behind another, R19). */
  keys?: boolean;
  /** It is what the pane shows (default), not kept behind the agent's terminal: then the terminal says how large it is. */
  shown?: boolean;
  /** Stands where the prompt bar was once the agent has stopped. */
  ended?: ReactElement<{ said?: boolean }>;
  /** Stands on the prompt bar (or on `ended`): the finished agent's own folder. */
  above?: ReactNode;
}

export function ClaudeView(props: ClaudeViewProps) {
  const ws = props.session.workspace_id;
  const phone = useLayoutMode() === "phone";
  /** A link to a file: beside the chat on a desk, the next page on a phone. */
  const show = useCallback(
    ({ path, file }: { path: string; file?: string }) =>
      phone ? phoneRouter().push(file ? { k: "file", ws, path: file } : { k: "files", ws, path }) : requestInWorkspace(ws, { act: "files", path, file }),
    [phone, ws],
  );
  return (
    <CwdContext.Provider value={props.session.cwd}>
      <ShowPlaceContext.Provider value={show}>
        <ImageSidContext.Provider value={props.session.id}>
          <Chat {...props} />
        </ImageSidContext.Provider>
      </ShowPlaceContext.Provider>
    </CwdContext.Provider>
  );
}

const NO_CALLS: OpenCalls = new Map();

function Chat({ session, webgl, onFocus, focused = true, keys = focused, shown = true, ended, above }: ClaudeViewProps) {
  const sid = session.id;
  const client = useClient();
  const phone = useLayoutMode() === "phone";
  const keyboard = useKeyboard();
  const slots = useShellSlots();
  const shell = useMobileShell();
  /** The phone shell scrolls the conversation and holds the composer in its dock. */
  const docked = !!slots.dock;
  // Behind another tab or workspace nothing is drawn; the conversation goes on (conversationStore.ts).
  const { conv, past, loadOlder, loadingOlder, keep } = useConversation(sid, session.started_at, { paused: !useOnScreen() });
  const [terminal, setTerminal] = useState<string | null>(null);
  const scroll = useRef<ChatScrollHandle>(null);
  const root = useRef<HTMLDivElement>(null);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);

  // Narrow: from the view's own width (a 320 px pane on a wide screen is narrow).
  // Known before the first paint: the words of a wide view do not stand in a narrow one for a moment.
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = root.current;
    if (el) setNarrow(el.clientWidth < NARROW);
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => e && setNarrow(e.contentRect.width < NARROW));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A sent message shows at once; the transcript's own copy replaces it a moment later.
  const messages = useMemo(() => withPrompt(conv.messages, past), [conv.messages, past]);
  const sent = usePendingPrompt(sid, messages, conv.meta, session.alive);
  const entries = useEntries(sent.messages);
  const tail = useMemo(() => lastTurn(entries), [entries]);

  // `busy` from a newer daemon (hooks + spinner); older ones: the session status or the spinner text.
  // Once the transcript says "Interrupted" the turn is over, however long the terminal's status lags.
  const stopped = useMemo(() => wasStopped(entries), [entries]);
  const busy = session.alive && !stopped && (conv.meta.busy ?? (session.status === "working" || !!conv.meta.activity));
  // On its way to the CLI: working until it is taken, or until the chat says why it is not.
  const working = useHeld(busy || (!!sent.pending && !sent.stall), 400);
  const fresh = useFresh(working);
  const prompt = session.alive ? conv.prompt : null;

  // Calls without a result: running now, or waiting for an answer in the Gate.
  const open = useMemo(() => pendingUse(tail), [tail]);
  const openIds = useMemo(() => openTools(tail), [tail]);
  const asked = prompt ? (prompt.tool?.tool_use_id ?? (prompt.kind === "permission" ? open?.id : null) ?? null) : null;
  const running = useMemo(() => (working || prompt ? openCalls(openIds, asked) : NO_CALLS), [openIds, asked, working, !prompt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Background work: cards in the transcript, the composer's tray, badges elsewhere (`useTasks`).
  const tasks = useTaskList(conv.tasks, conv.meta.tasks_running ?? undefined);
  usePublishTasks(sid, conv.tasks, conv.meta.tasks_running ?? undefined);
  const [activityOpen, setActivityOpen] = useState(false);
  useTasksOpener(sid, useCallback(() => setActivityOpen(true), []));
  const [trail, setTrail] = useState<AgentRef[]>([]);
  const [output, setOutput] = useState<CvTask | null>(null);
  useEffect(() => (setTrail([]), setOutput(null)), [sid]);
  // From the tray: a nested subagent opens with its parents under it, so Back walks up.
  const openTask = useCallback(
    (task: CvTask) => {
      const ref = (t: CvTask): AgentRef => ({ id: agentIdOf(t) ?? t.id, title: titleOf(t), toolUseId: t.tool_use_id ?? undefined });
      const chain = trailOf(conv.tasks, task.id).filter((t) => t.kind === "agent");
      setTrail((chain.length ? chain : [task]).map(ref));
    },
    [conv.tasks],
  );
  const live = serverActions(conv.meta);
  const stoppable = live && session.alive && client.has("cv_stop_task");
  const tasksApi = useMemo(
    () => ({
      tasks: conv.tasks,
      open: (a: AgentRef) => setTrail((t) => (t.some((x) => x.id === a.id) ? t : [...t, a])),
      output: setOutput,
      ...(stoppable ? { canStop, stop: (t: CvTask) => void client.cvAction(sid, { k: "stop_task", id: t.id }).catch((e: Error) => flash(e.message)) } : {}),
      ...(session.alive ? { stopAll: () => void act(client, sid, live, { k: "stop_agents" }, STOP_AGENTS).catch((e: Error) => flash(e.message)) } : {}),
    }),
    [conv.tasks, stoppable, session.alive, client, sid, live],
  );
  // A phone link to one subagent (`#/agent/<sid>/sub/<agent>`) opens it once the transcript is in.
  const linkSub = usePhoneNav((s) => (s.sub?.sid === sid ? s.sub.agent : null));
  useEffect(() => {
    if (!linkSub || !conv.ready) return;
    usePhoneNav.setState({ sub: null });
    const task = conv.tasks.find((t) => t.kind === "agent" && (agentIdOf(t) === linkSub || t.id === linkSub));
    if (task) openTask(task);
    else setTrail([{ id: linkSub, title: "Subagent" }]);
  }, [linkSub, conv.ready, conv.tasks, openTask]);

  // The CLI draws at a size that reads well while this view is the one in use.
  useEffect(() => {
    if (!session.alive || !shown) return;
    const fit = () => {
      if (document.visibilityState === "visible") client.req({ m: "term_resize", p: { sid, cols: VIEW_COLS, rows: VIEW_ROWS } }).catch(() => {});
    };
    fit();
    document.addEventListener("visibilitychange", fit);
    window.addEventListener("focus", fit);
    return () => {
      document.removeEventListener("visibilitychange", fit);
      window.removeEventListener("focus", fit);
    };
  }, [client, sid, session.alive, session.started_at, terminal, shown]);

  // ── what outlives the composer, and what Claude asks ──
  const chat = useChatSession({ sid, meta: conv.meta, busy: working, alive: session.alive, ready: conv.ready, phone, entries, area: root });
  const field = useRef<HTMLTextAreaElement>(null);
  const gate = useGate({ sid, prompt, pending: open, phone, focused: keys, words: chat.text.trim() !== "", field, meta: conv.meta });
  const asking = gate.node !== undefined;
  // Every live pane keeps its composer (an unfocused one rests without its blur, its light stays); a click there takes the keyboard.
  const showComposer = session.alive;
  // A draft comes back (from the terminal, another workspace) with the cursor behind its last word.
  useLayoutEffect(() => {
    const end = field.current?.value.length;
    if (end) field.current!.setSelectionRange(end, end);
  }, [showComposer]);

  // ── what Claude does right now: the last line of the running turn ──
  const turnStart = useMemo(() => last(entries, (e): e is Extract<Entry, { t: "user" }> => e.t === "user")?.m.ts, [entries]);
  const lastPiece = tail?.pieces[tail.pieces.length - 1];
  const doing = !working || prompt ? null : openIds.size ? "working" : lastPiece?.t === "text" ? "writing" : "thinking";
  const word = activityWord(conv.meta.activity);
  const activity = useMemo((): Activity | null => (doing ? { state: doing, label: word || undefined, startedAt: turnStart || undefined } : null), [doing, word, turnStart]);

  // ── the AI light and the run bar, as in Fluid Goo's Claude Code example ──
  // Where it shows comes from Settings → Appearance (design.ts, default: everywhere). It depends
  // only on this session's state, never on focus: a pane that glows keeps glowing when you click
  // another one (owner, 2026-12-11). The phone shell sets its own (`MobileShell light`).
  const light = useAiLight();
  // (An agent that starts up does not work yet: no light before its first message.)
  const lightStatus = asking ? "waiting" : working ? "working" : sessionStateOf((stopped && session.status !== "error") || session.status === "starting" ? "idle" : session.status, session.alive);
  const lightPlan = useLightPlan(light, lightStatus);
  const error = useMemo(() => (working ? null : lastError(entries)), [entries, working]);
  const failed = error !== null;
  const askingKind = asking ? (prompt?.kind ?? "permission") : null;
  const writing = lastPiece?.t === "text";
  // One object per change of what the prompt bar says about the run (only RunNote reads it).
  const runInput: RunInput = useMemo(() => ({ working, asking: askingKind, pending: open, writing, word, failed }), [working, askingKind, open, writing, word, failed]);
  const run = useMemo(() => ({ input: runInput, turnStart }), [runInput, turnStart]);
  // The phone's island says the same phrase (`useRunStep`).
  usePublishRunStep(sid, session.alive ? runStep(runInput) : undefined);

  // The to-do list opens with the CLI's Ctrl+T: the daemon's copy, as the call that wrote it leaves
  // memory in a long turn (an older daemon sends none: the call then, as long as it is there).
  const [todosOpen, setTodosOpen] = useState(false);
  const todos = conv.meta.todos?.length ? conv.meta.todos : null;
  const written = useMemo(() => latestTodo(entries) !== null, [entries]);
  const hasTodos = !!todos || written;

  const follow = useCallback(() => {
    shell?.conversation?.follow();
    requestAnimationFrame(() => scroll.current?.toBottom());
  }, [shell]);

  const empty = conv.ready && sent.messages.length === 0;
  // Callbacks and nodes for the memoised transcript and composer: one identity while they mean the same.
  const focus = useRef(onFocus);
  focus.current = onFocus;
  const openTerminal = useCallback(() => (focus.current(), setTerminal("menu")), []);
  const showTerminal = useCallback((why: string) => setTerminal(why || "menu"), []);
  const toggleTodos = useCallback(() => {
    setTodosOpen(!todosOpen);
    // It opens at the end: that is where to look.
    if (!todosOpen) follow();
  }, [todosOpen, follow]);
  const all = useRef<CvMessage[]>([]);
  all.current = conv.messages;
  const older = useRef(past);
  older.current = past;
  const rewind = useCallback((m: CvMessage) => (focus.current(), void requestRewind(sid, m.id, [...older.current.prompts, ...all.current])), [sid]);
  const history = useMemo(() => (chat.rewindOpen ? { entries, past } : null), [chat.rewindOpen, entries, past]);
  const stalled = useMemo(() =>
    sent.stall === "no-transcript" ? (
      <TranscriptNotice kind="info" detail="This agent may not be the Claude Code CLI, or it is still starting. Its terminal shows what happened." action={{ label: "Open the terminal", onClick: openTerminal }}>
        Nothing from Claude Code yet
      </TranscriptNotice>
    ) : sent.stall === "slow" ? (
      <TranscriptNotice kind="info" detail="The terminal may be waiting for something." action={{ label: "Open the terminal", onClick: openTerminal }}>
        Claude has not picked up your message yet
      </TranscriptNotice>
    ) : null, [sent.stall, openTerminal]);
  // The field is gone with the session: words in it are still here to be read and copied.
  const unsent = session.alive ? "" : chat.text.trim();
  const leftWords = useMemo(() => unsent ? (
    <div className="cc-unsent">
      <TranscriptNotice kind="info" action={{ label: "Copy", onClick: () => void copyText(unsent).then((ok) => toast(ok ? "Copied" : "Could not copy", ok ? undefined : { tone: "danger" })) }}>
        These words were not sent
      </TranscriptNotice>
      <div className="cc-unsent__words" dir="auto">{unsent}</div>
    </div>
  ) : null, [unsent]);
  const project = useDaemon((c) => c.state?.workspaces.find((w) => w.id === session.workspace_id)?.name) ?? session.cwd.split(/[\/]/).filter(Boolean).pop();
  // Ended before a word was said: what happened, not a greeting (the CLI failed to start, say).
  const endedEarly = !session.alive && empty;
  const greeting = useMemo(() => endedEarly ? (
    <div className="cc-empty">
      {/* No "Open the terminal": an ended session's terminal can be empty; its last line is here. */}
      <div className="cc-over">
        <p>{failedOf(session) ? "The agent stopped with an error before the conversation began" : "This session ended before the conversation began"}</p>
        {session.last_line?.trim() && <code>{session.last_line.trim()}</code>}
        {!!session.exit_code && <span>Exit code {session.exit_code}</span>}
      </div>
    </div>
  ) : (
    <div className="cc-empty">
      {/* While Claude asks (trust this folder?) the card is the only question. */}
      {!asking && <ChatGreeting icon={false} title={project ? `What should Claude do in ${project}?` : "What should Claude do?"} description={session.worktree ? `Works on its own branch, ${session.worktree.branch}` : undefined} suggestions={[]} />}
    </div>
  ), [endedEarly, session, project, asking]);

  const composer = showComposer ? (
    <Composer
      session={session}
      meta={conv.meta}
      chat={chat}
      history={history}
      error={error}
      tasks={tasks.list}
      busy={working}
      phone={phone}
      focused={focused}
      keys={keys}
      // (An agent that starts has nothing to reply to, also before its chat has been looked up.)
      empty={empty || (!conv.ready && session.status === "starting")}
      loading={!conv.ready}
      gate={gate}
      field={field}
      onTerminal={showTerminal}
      onSent={sent.add}
      onSubmitted={follow}
      onAgent={openTask}
      onOutput={setOutput}
      onTodoToggle={hasTodos ? toggleTodos : undefined}
      activityOpen={activityOpen}
      onActivityOpenChange={setActivityOpen}
    />
  ) : null;

  const view = (
    <NarrowContext.Provider value={narrow}>
      <TasksContext.Provider value={tasksApi}>
        <RunContext.Provider value={run}>
        <div
          ref={root}
          className={docked ? "cc-view cc-view--shell" : "cc-view"}
          data-focused={focused || undefined}
          data-fresh={fresh || undefined}
          data-loading={conv.ready ? undefined : ""}
          onMouseDown={onFocus}
          onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
          onDrop={(e) => {
            const f = filesOf(e.dataTransfer);
            if (!f.length) return;
            e.preventDefault();
            onFocus();
            chat.addFiles(f);
          }}
        >
          <div className="cc-body" data-bars={!docked && classicBars() ? "classic" : undefined}>
            <ChatScroll
              ref={scroll}
              entries={entries}
              headless={messages !== conv.messages}
              keep={keep}
              resetKey={`${sid}|${session.started_at}`}
              more={conv.more}
              loadingOlder={loadingOlder}
              loadOlder={loadOlder}
              running={running}
              working={working}
              waiting={asking}
              activity={activity}
              // The prompt bar says the state: the turn keeps only its thinking line.
              runBar
              empty={conv.ready ? greeting : OPENING}
              todos={todos}
              todosOpen={hasTodos ? todosOpen : undefined}
              onTodosOpen={setTodosOpen}
              onRewind={session.alive ? rewind : undefined}
              hover={!phone}
              shell={docked}
              onFollow={follow}
              dock={dock}
              bottom={leftWords ?? (session.alive ? stalled : null)}
            />

            {docked ? (
              <Docked>{composer}</Docked>
            ) : composer || ended ? (
              <div ref={setDock} className="cc-dock" style={phone ? { paddingBottom: keyboard.open ? 8 : "max(10px, var(--safe-bottom))" } : undefined}>
                <div className="cc-dock__inner">{above}{composer ?? (endedEarly && ended ? cloneElement(ended, { said: true }) : ended)}</div>
              </div>
            ) : null}
          </div>

          {trail.length > 0 && <SubagentView key={trail[trail.length - 1]!.id} sid={sid} startedAt={session.started_at} trail={trail} phone={phone} fixed={docked} onBack={() => setTrail((t) => t.slice(0, -1))} />}

          {terminal && (
            <TerminalLayer className={docked ? "cc-layer cc-layer--fixed cc-layer--top" : "cc-layer cc-layer--island cc-layer--top"} field={field}>
              <div className="cc-layer__bar">
                <div className="cc-layer__title">
                  <TerminalIcon size={16} />
                  <span>{terminal.startsWith("/") ? `${terminal} runs in the terminal` : "Terminal"}</span>
                </div>
                <Button variant="primary" size="sm" onClick={() => setTerminal(null)}>
                  Done
                </Button>
              </div>
              <div className="cc-layer__body">
                <TerminalView sid={sid} focused startedAt={session.started_at} webgl={webgl} touch={phone} onFocus={onFocus} />
              </div>
              {phone && <KeyBar sid={sid} />}
            </TerminalLayer>
          )}

          <TaskOutput sid={sid} task={output} onClose={() => setOutput(null)} />
        </div>
        </RunContext.Provider>
      </TasksContext.Provider>
    </NarrowContext.Provider>
  );
  // The phone shell's own plan reaches the composer and its run island; a pane sets this view's.
  return docked ? view : <IntelligenceContext.Provider value={lightPlan}>{view}</IntelligenceContext.Provider>;
}

/** The live terminal over the chat; afterwards the keyboard is where it was, else in the prompt field. */
function TerminalLayer({ className, field, children }: { className: string; field: RefObject<HTMLTextAreaElement | null>; children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  useCover(layer, { under: () => layer.current?.parentElement?.children ?? [], first: () => layer.current?.querySelector<HTMLElement>("textarea") ?? null, back: () => field.current });
  return (
    <div ref={layer} tabIndex={-1} className={className} role="dialog" aria-label="Terminal">
      {children}
    </div>
  );
}

/** `value`, but a `true` lasts at least `ms` (the activity line does not blink between steps). */
function useHeld(value: boolean, ms: number): boolean {
  const [held, setHeld] = useState(value);
  useEffect(() => {
    if (value) return setHeld(true);
    const t = setTimeout(() => setHeld(false), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return value || held;
}

const failedOf = (s: Session) => s.status === "error" || (s.exit_code !== undefined && s.exit_code !== 0);

/** The end of a shell's or monitor's output, refreshed while it runs (`cv_task_output`). */
function TaskOutput({ sid, task, onClose }: { sid: string; task: CvTask | null; onClose: () => void }) {
  const client = useClient();
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setText(null);
    setFailed(false);
    if (!task) return;
    let on = true;
    const load = () =>
      client.cvTaskOutput(sid, task.id, 16_000).then(
        (r) => on && setText(r.text),
        () => on && setFailed(true),
      );
    void load();
    if (task.status !== "running") return () => void (on = false);
    const t = setInterval(load, 2000);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [client, sid, task?.id, task?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open={task !== null} onOpenChange={(o) => !o && onClose()} size="lg" align="start" title={task ? titleOf(task) : undefined} closeButton>
      {failed ? <p className="cc-note">The output is not available.</p> : text === null ? <p className="cc-note">Loading</p> : <TerminalOutput text={text.trim() || "No output yet."} maxLines={40} keep="tail" wrap />}
    </Dialog>
  );
}
