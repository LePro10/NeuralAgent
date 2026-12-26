/**
 * The conversation as the library's agent transcript: one document that reads top to bottom.
 *
 *  ours                            Fluid Goo
 *  the list                        AgentTranscript (a `log` region)
 *  a prompt + what Claude did      AgentTurn: the owner's message is the turn's prompt, everything
 *                                  Claude did hangs under it on the turn's rule (light while it
 *                                  runs, orange while it waits for you, red when it failed)
 *  Claude's text                   AgentMessage (new text fades in as one; Copy on the last one)
 *  steps, edits, subagents         ToolStep / ToolStepGroup / SubagentCard (Steps.tsx, Subagents.tsx)
 *  compaction, hooks, errors       TranscriptNotice (Notices.tsx)
 *  answered question / plan        AskReceipt: one quiet line
 *  "what it does right now"        one row kept at the end of the running turn
 *  time separator                  Divider with the time
 *
 * Grouping lives in `entries.ts` and `transcriptData.ts`, which rows are drawn in `renderWindow.ts`
 * (pure, tested). Entries, turns and rows keep their identity while their messages do; turns and
 * rows are `memo`, so a live update draws only the row it touches, however long the turn is.
 */
import type { CvBlock, CvMessage, CvTodo } from "@neuralagent/protocol";
import { AgentActivity, AgentMessage, AgentTranscript, AgentTurn, AskReceipt, Button, ChatAction, ClockArrowCirclepathIcon, CopyIcon, CheckmarkIcon, Divider, DocTextIcon, LightbulbIcon, ShimmerText, ToolRegister, ToolStep, cx, type AgentActivityState, type AskAnswer } from "fluid-goo";
import { AdvisorNote, claudeCodeTools, type AdvisorNoteStatus } from "fluid-goo/claude-code";
import { createContext, Fragment, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { last } from "../../lib/last";
import { textDir } from "../../lib/textDir";
import { canRewind } from "./actions";
import { entryCache, gallery, isStopNote, latestTodo, sepLabel, textOf, toEntries, usesOf, type Entry, type OpenCalls, type Piece, type Turn } from "./entries";
import { GalleryContext, NoImage, Pictures, Viewer, type Pic } from "./Images";
import { copyText, Markdown, useExternalLinks, useLinked } from "./Markdown";
import { BlockNote, SystemEntry } from "./Notices";
import { EditRows, StepRun, ToolRow } from "./Steps";
import { modelName } from "./models";
import { OpenedContext, useOpened, type Opened } from "./opened";
import { rowsOf, type Row, type TurnSlice } from "./renderWindow";
import { keyOf } from "./pending";
import { AgentCards } from "./Subagents";
import { Output, picName, picsOf, Todos } from "./tools";
import { deniedReason, inputOf, readable, str, toolArg, todosOf, type Res, type Use } from "./toolText";
import { planBody, planReceipt, planTitle, questionReceipt, turnFooter, turnState, type PromptTurn, type ReceiptData } from "./transcriptData";

export const time = (ts: number) => (ts ? new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

/** Entries with stable identity across updates (one cache per view). */
export function useEntries(messages: CvMessage[]): Entry[] {
  const cache = useRef(entryCache()).current;
  return useMemo(() => toEntries(messages, cache), [messages, cache]);
}

const NONE: OpenCalls = new Map();

interface View {
  /** The checklist that opens and folds with Ctrl+T in its place: the newest one. */
  latestTodo: string | null;
  todosOpen: boolean;
  setTodosOpen: (open: boolean) => void;
  /** Main chat: "Rewind to here" on the owner's prompts. */
  onRewind?: (m: CvMessage) => void;
  hover: boolean;
  /** The conversation has been on screen: what comes now comes before the reader's eyes. */
  watched?: { readonly current: boolean };
}
const ViewContext = createContext<View>({ latestTodo: null, todosOpen: true, setTodosOpen: () => {}, hover: true });

const receipt = (r: ReceiptData): AskAnswer =>
  r.kind === "plan"
    ? { kind: "plan", choice: r.status === "approved" ? "manual" : "keep-planning", status: r.status as "approved" | "kept", word: r.word, choices: r.choices, text: "", files: [], title: r.title }
    : { kind: "question", status: r.status as "answered" | "skipped", word: r.word, choices: r.choices, text: "", files: [], answers: [], title: r.title };

// ───────────── Claude's turn ─────────────

function TodoStep({ use }: { use: Use }) {
  const view = useContext(ViewContext);
  const todos = todosOf(use);
  const done = todos.filter((t) => t.status === "completed").length;
  const latest = use.id === view.latestTodo;
  const [open, setOpen] = useOpened(use.id);
  return (
    <ToolStep
      tool="TodoWrite"
      title="Updated the tasks"
      meta={`${done} of ${todos.length}`}
      // The newest list follows the composer's Ctrl+T; one the reader opened stays as they left it.
      open={open || (latest && view.todosOpen)}
      onOpenChange={(o) => {
        setOpen(o);
        if (latest && !o) view.setTodosOpen(false);
      }}
    >
      <Todos todos={todos} />
    </ToolStep>
  );
}

/** The to-do list as it is now, at the end of the conversation, where the CLI keeps it (Ctrl+T). */
function TodosNow({ todos }: { todos: readonly CvTodo[] }) {
  const view = useContext(ViewContext);
  return (
    <ToolStep tool="TodoWrite" title="Tasks" meta={`${todos.filter((t) => t.status === "completed").length} of ${todos.length}`} open onOpenChange={view.setTodosOpen}>
      <Todos todos={todos.map((t) => ({ content: t.content, activeForm: t.active, status: t.status }))} />
    </ToolStep>
  );
}

function PlanStep({ use, res }: { use: Use; res?: Res }) {
  const plan = str(inputOf(use).plan);
  const [open, setOpen] = useOpened(use.id);
  const r = planReceipt(use, res);
  // Open: the plan is in the Gate. Decided: the plan stays readable, and one line says how it went.
  if (!r) return null;
  return (
    <>
      {/* (A name too long for the row is said by the plan's own heading once that is open.) */}
      <ToolStep tool="ExitPlanMode" title={open && planTitle(plan).endsWith("…") ? "Plan" : <>Plan: {planTitle(plan)}</>} open={open} onOpenChange={setOpen}>
        {plan ? <Markdown text={planBody(plan)} compact /> : undefined}
      </ToolStep>
      <AskReceipt answer={receipt({ ...r, title: undefined })} />
    </>
  );
}

const Media = memo(function Media({ use, res }: { use: Use; res?: Res }) {
  const pics = useMemo(() => picsOf(use, res), [use, res]);
  return (
    <>
      <ToolRow use={use} res={res} />
      <Pictures pics={pics} size="full" />
    </>
  );
});

/** So long the light runs over words that have just come (claude.css, `cc-front`). */
const FRONT_MS = 1000;

/**
 * Claude's words. They reach us a paragraph or an answer at a time: what comes while the reader watches
 * is uncovered by a light that travels over its lines once (claude.css, `.cc-say--comes`), and is plain ink from then on.
 * The library's own front (`streaming`) knows words by when they came: all of these come at one time. Copy under
 * the last text takes the whole answer, under any other one that text.
 */
function Say({ p, live, copy, all }: { p: Extract<Piece, { t: "text" }>; live: boolean; copy: boolean; all: string }) {
  const onLink = useExternalLinks();
  const text = useLinked(p.text);
  const watched = useContext(ViewContext).watched;
  const [front, setFront] = useState(() => live && !!watched?.current);
  useEffect(() => {
    if (!front) return;
    const t = setTimeout(() => setFront(false), FRONT_MS);
    return () => clearTimeout(t);
  }, [front]);
  return (
    <AgentMessage data-entry={p.key} dir={textDir(p.text)} className={cx("cc-say", copy && "cc-say--copy", front && "cc-say--comes")} copyText={copy ? all : undefined} onClickCapture={onLink}>
      {text}
    </AgentMessage>
  );
}

/**
 * One row. Memoised on what it shows: the same piece object is the same content (`keepPieces`),
 * so of its turn only the live state of its own calls and, for the last text, Copy can differ.
 */
const PieceView = memo(function PieceView({ p, e, running, live, copy }: { p: Piece; e: Turn; running: OpenCalls; /** The end of the running turn: it grows. */ live: boolean; copy: boolean }) {
  switch (p.t) {
    case "text":
      return <Say p={p} live={live} copy={copy} all={e.text} />;
    case "steps":
      return <StepRun steps={p.steps} res={e.res} running={running} live={live} />;
    case "edits":
      return <EditRows uses={p.uses} results={e.res} running={running} live={live} />;
    case "agents":
      return <AgentCards uses={p.uses} results={e.res} running={running} />;
    case "media":
      return <Media use={p.use} res={e.res.get(p.use.id)} />;
    case "todos":
      return <TodoStep use={p.use} />;
    case "plan":
      return <PlanStep use={p.use} res={e.res.get(p.use.id)} />;
    case "ask": {
      const r = questionReceipt(p.use, e.res.get(p.use.id));
      return r ? <AskReceipt answer={receipt(r)} /> : null;
    }
    case "note":
      return <BlockNote block={p.block} />;
    case "advisor":
      // The advice itself stays encrypted in the transcript: who advised and how it went.
      return <AdvisorNote status={ADVISOR_STATUS.has(p.status) ? (p.status as AdvisorNoteStatus) : "reviewed"} model={p.model ? modelName(p.model) : "Advisor"} />;
  }
}, (a, b) => a.p === b.p && a.live === b.live && a.copy === b.copy && (!b.copy || a.e.text === b.e.text) && (a.running === b.running || usesOf(b.p).every((u) => a.running.get(u.id) === b.running.get(u.id))));

const ADVISOR_STATUS: ReadonlySet<string> = new Set(["advising", "reviewed", "declined", "unavailable"]);

// ───────────── the owner's message ─────────────

const CLAMP_LINES = 12;

function CopyAction({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <ChatAction
      label={done ? "Copied" : "Copy"}
      onClick={() =>
        void copyText(text).then((ok) => {
          if (!ok) return;
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        })
      }
    >
      {done ? <CheckmarkIcon size={14} weight="semibold" /> : <CopyIcon size={14} />}
    </ChatAction>
  );
}

const imagesOf = (m: CvMessage) => m.blocks.filter((b): b is Extract<CvBlock, { k: "image" }> => b.k === "image");

const pastedOf = (m: CvMessage) => m.blocks.filter((b): b is Extract<CvBlock, { k: "pasted" }> => b.k === "pasted");
/**
 * A message the CLI took as one paste: every long one, the owner's own words in front included. It
 * is the message then and reads like one, cut after a few lines; null when there are words beside it.
 */
function soleText(m: CvMessage): string | null {
  const pasted = pastedOf(m);
  return pasted.length && !readable(textOf(m), imagesOf(m).length > 0).trim() ? pasted.map((b) => b.text).join("\n\n") : null;
}

const Prompt = memo(function Prompt({ m }: { m: CvMessage }) {
  const view = useContext(ViewContext);
  const images = imagesOf(m);
  const pasted = soleText(m);
  const text = readable(pasted ?? textOf(m), images.length > 0);
  const pics = useMemo((): Pic[] => images.flatMap((b, i) => (b.image ? [{ img: b.image, caption: `Image ${i + 1}` }] : [])), [m]); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = images.length - pics.length;
  const shell = m.blocks.find((b): b is Extract<CvBlock, { k: "shell" }> => b.k === "shell");
  const lines = text.split("\n").length;
  const long = lines > CLAMP_LINES || text.length > 1200;
  const [all, setAll] = useState(false);
  const mono = m.kind === "command" || (m.kind === "pending" && text.startsWith("/")) || !!shell;
  const shown = shell ? `!${shell.command}` : text;
  const actions = view.hover && (
    <div className="cc-prompt__actions" dir="ltr">
      {m.ts > 0 && <span className="cc-prompt__time">{time(m.ts)}</span>}
      <CopyAction text={shown} />
      {view.onRewind && canRewind(m) && (
        <ChatAction label="Rewind to here" onClick={() => view.onRewind!(m)}>
          <ClockArrowCirclepathIcon size={14} />
        </ChatAction>
      )}
    </div>
  );
  return (
    <div className="cc-prompt">
      {pics.length > 0 && <Pictures pics={pics} size="tile" />}
      {missing > 0 && (
        <div className="cc-prompt__missing">
          {Array.from({ length: Math.min(missing, 4) }, (_, i) => (
            <NoImage key={i} />
          ))}
        </div>
      )}
      {shown && (
        <div className="cc-prompt__row">
          <div className={mono ? "cc-prompt__text cc-prompt__text--mono" : "cc-prompt__text"} dir={textDir(shown)} data-clamped={long && !all ? (pasted && lines > 30 ? "few" : "") : undefined}>
            {shown}
            {!long && actions}
          </div>
        </div>
      )}
      {long && (
        <div className="cc-prompt__foot">
          <Button variant="plain" size="sm" className="cc-prompt__more" onClick={() => setAll(!all)}>
            {all ? "Show less" : lines > 30 ? `Show all ${lines} lines` : "Show more"}
          </Button>
          {actions}
        </div>
      )}
    </div>
  );
});

/** What the owner sent besides the words: pasted text and a `!` command's output, as the turn's first rows. */
function PromptRows({ m }: { m: CvMessage }) {
  const pasted = soleText(m) === null ? pastedOf(m) : [];
  const shell = m.blocks.find((b): b is Extract<CvBlock, { k: "shell" }> => b.k === "shell");
  if (!pasted.length && !shell) return null;
  return (
    <>
      {pasted.map((b, i) => (
        <ToolStep key={i} tool="Paste" icon={<DocTextIcon size={15} />} title="Pasted text" meta={`${b.lines} ${b.lines === 1 ? "line" : "lines"}`}>
          <ToolStep.Output text={b.text} />
        </ToolStep>
      ))}
      {shell && (
        <ToolStep tool="Bash" target={shell.command} defaultOpen>
          <Output text={shell.stdout ?? ""} stderr={shell.stderr} />
        </ToolStep>
      )}
    </>
  );
}

// ───────────── one prompt and its turn ─────────────

export interface Activity {
  state: AgentActivityState;
  /** The CLI's own word for what it does ("Pondering"). */
  label?: string;
  startedAt?: number;
}

/**
 * What Claude does right now, as the last line of the running turn. With a run bar (a pane's, or the
 * phone's island) the bar says it, as in Fluid Goo's Claude Code example: the turn keeps only the
 * shimmering word while Claude thinks; a running step speaks for itself. Without one the library's
 * activity line stays.
 *
 * The line has its place, one row high, from the message on until the turn is over: the word comes and
 * goes in it, the next step and at last the turn's footer take it over, and nothing above it moves.
 */
function LiveLine({ activity, runBar }: { activity: Activity; runBar: boolean }) {
  if (!runBar) return <AgentActivity className="cc-activity" state={activity.state} label={activity.label} startedAt={activity.startedAt} display="minimal" />;
  if (activity.state === "working") return null;
  return (
    <div className="cc-now">
      {activity.state === "thinking" && (
        <>
          <LightbulbIcon size={15} aria-hidden />
          <ShimmerText>{activity.label || "Thinking"}…</ShimmerText>
        </>
      )}
    </div>
  );
}

/** The CLI ends a turn after a "no" with its own "Interrupted": the step above says "Denied" already. */
function afterDeny(r: Extract<Row, { t: "system" }>, before: Row | undefined): boolean {
  if (!isStopNote(r.m) || !before || before.t === "system") return false;
  return deniedReason(before.e.res.get(before.e.ids.at(-1) ?? "")) !== null;
}

const TurnView = memo(function TurnView({ t, rows, whole, open, tail, running, working, waiting, activity, runBar, todos }: {
  t: PromptTurn;
  /** The rows inside the render window; `whole`: from the first one on; `open`: more come below it. */
  rows: Row[];
  whole: boolean;
  open: boolean;
  /** The newest prompt's turn: it carries the live state. */
  tail: boolean;
  running: OpenCalls;
  working: boolean;
  waiting: boolean;
  activity: Activity | null;
  runBar: boolean;
  /** The to-do list, when it shows at the end. */
  todos: readonly CvTodo[] | null;
}) {
  const state = turnState(t, tail, working, waiting);
  const lastTurn = last(t.body, (e): e is Turn => e.t === "turn");
  // With a mouse Copy shows on hover; on touch it stands there, so only under the answer's end.
  const { hover } = useContext(ViewContext);
  const body = (
    <>
      {t.user && whole && <PromptRows m={t.user.m} />}
      {rows.map((r, i) => {
        if (r.t === "system") return afterDeny(r, rows[i - 1]) ? null : <SystemEntry key={r.key} m={r.m} />;
        const newest = r.e === lastTurn;
        const live = tail && working && newest;
        return <PieceView key={r.key} p={r.p} e={r.e} running={tail && newest ? running : NONE} live={live && r.end} copy={(hover || newest) && !live && r.lastText} />;
      })}
      {tail && !open && todos && <TodosNow todos={todos} />}
      {tail && !open && activity && <LiveLine activity={activity} runBar={runBar} />}
    </>
  );
  // History that starts in the middle of a turn hangs on no prompt.
  if (!t.user) return <div className="cc-lead">{body}</div>;
  return (
    <AgentTurn
      data-entry={t.key}
      // (A click on its words would make it what has the keyboard: what one types next was lost, and the next key drew
      // a ring around a message nobody chose.)
      tabIndex={undefined}
      prompt={<Prompt m={t.user.m} />}
      status={state}
      // The pane's header (or the phone's bar) says the session's state once; the turn's rule and its lines say the rest.
      statusPill={false}
      footer={!open && (state === "done" || state === "error") ? (turnFooter(t) ?? undefined) : undefined}
      collapsible={t.body.length > 0}
    >
      {body}
    </AgentTurn>
  );
});

// ───────────── the list ─────────────

/** A to-do list this close to the end is on screen. */
const NEAR_ROWS = 4;

export const Transcript = memo(function Transcript({ entries, turns, shown, running, working, waiting, activity, runBar = false, empty, todos, todosOpen, onTodosOpen, onRewind, hover = true }: {
  entries: Entry[];
  /** Every prompt with its turn… */
  turns: PromptTurn[];
  /** …and the part of them that is drawn (`renderWindow.ts`). */
  shown: TurnSlice[];
  /** Calls of the newest turn without a result (running, or waiting for an answer in the Gate). */
  running: OpenCalls;
  working: boolean;
  /** An ask waits for the owner. */
  waiting: boolean;
  /** What Claude does right now: the last line of the running turn. */
  activity?: Activity | null;
  /** A run bar over the conversation says what Claude does (`LiveLine`). */
  runBar?: boolean;
  /** Shown while the conversation has never had a turn. */
  empty?: ReactNode;
  /**
   * The to-do list as the daemon keeps it (`CvMeta.todos`). The call that wrote it is soon far up, or
   * out of memory: open, the list shows at the end then. Without it the newest call's list is used.
   */
  todos?: readonly CvTodo[] | null;
  /** The to-do list is open (the composer's Ctrl+T folds it). */
  todosOpen?: boolean;
  onTodosOpen?: (open: boolean) => void;
  onRewind?: (m: CvMessage) => void;
  /** A mouse is there: Copy, Rewind and the time show on the prompt under it. */
  hover?: boolean;
}) {
  const newest = turns[turns.length - 1];
  const written = useMemo(() => latestTodo(entries), [entries]);
  // Among the last lines it opens where it stands.
  const near = !!newest && rowsOf(newest).slice(-NEAR_ROWS).some((r) => r.t === "piece" && r.p.t === "todos" && r.p.use.id === written);
  const atEnd = !!todos?.length && !near;
  const latest = atEnd ? null : written;
  const [ownTodos, setOwnTodos] = useState(true);
  const setTodosOpen = useCallback((o: boolean) => (onTodosOpen ?? setOwnTodos)(o), [onTodosOpen]);
  const watched = useRef(false);
  useEffect(() => void (watched.current ||= turns.length > 0), [turns]);
  const view = useMemo<View>(() => ({ latestTodo: latest, todosOpen: todosOpen ?? ownTodos, setTodosOpen, onRewind, hover, watched }), [latest, todosOpen, ownTodos, setTodosOpen, onRewind, hover]);

  // One viewer that swipes across every picture of the conversation.
  const items = useMemo(() => gallery(entries, (u, r) => picName(u, r) || toolArg(u.name, inputOf(u)) || undefined), [entries]);
  const [at, setAt] = useState<string | null>(null);
  const galleryApi = useMemo(() => ({ open: (id: string) => setAt(id) }), []);
  const viewerPics = useMemo((): Pic[] => items.map((g) => ({ img: g.img, caption: g.caption })), [items]);
  const start = at ? items.findIndex((g) => g.key === at) : -1;
  const [opened] = useState<Opened>(() => new Set());

  return (
    <GalleryContext.Provider value={galleryApi}>
      <ViewContext.Provider value={view}>
        <OpenedContext.Provider value={opened}>
          <ToolRegister tools={claudeCodeTools}>
            <AgentTranscript empty={empty} className="cc-transcript">
              {shown.map(({ t, ...part }) => {
                const tail = t === newest;
                // Keyed as one: turns enter and leave on top while someone reads. Counted by place, every
                // turn below would be built anew, the reader's line and the steps they opened with it.
                return (
                  <Fragment key={keyOf(t.key)}>
                    {part.whole && t.user?.sep != null && <Divider label={sepLabel(t.user.sep)} spacing={2} />}
                    <TurnView t={t} {...part} tail={tail} running={tail ? running : NONE} working={tail && working} waiting={tail && waiting} activity={tail ? (activity ?? null) : null} runBar={runBar} todos={tail && atEnd && view.todosOpen ? todos : null} />
                  </Fragment>
                );
              })}
              {/* Working before anything was said in this view (a resumed session): the line still shows. */}
              {turns.length === 0 && activity && <LiveLine activity={activity} runBar={runBar} />}
            </AgentTranscript>
          </ToolRegister>
        </OpenedContext.Provider>
        {start >= 0 && <Viewer pics={viewerPics} start={start} onClose={() => setAt(null)} />}
      </ViewContext.Provider>
    </GalleryContext.Provider>
  );
});
