/**
 * The steps between two texts as the library's tool rows: one calm line per call (`ToolStep`:
 * the tool's symbol, a past-tense verb, what it worked on), a mark only while it runs or when it
 * failed, the output one click away in the well. A long run of finished calls folds into one
 * line (`ToolStepGroup`: "Ran 6 commands, read 3 files"); in a narrow view consecutive reads and
 * searches fold too. Thinking is the library's quiet disclosure.
 */
import { AgentMessage, AskReceipt, DiffStat, findTool, ToolStep, ToolStepGroup, useToolRegister, type AskPermissionAnswer } from "fluid-goo";
import { memo, useContext, useRef, type ReactNode } from "react";
import { useNarrow, useRel } from "./cwd";
import type { OpenCalls, Step } from "./entries";
import { FoldContext, foldParts, OpenedContext, useOpened } from "./opened";
import { useReceipt } from "./receipts";
import { TasksContext } from "./Subagents";
import { EditBody, hasBody, StepBody } from "./tools";
import { changeRows, diffStat, duration, inputOf, isAsyncLaunch, isBackground, problem, stepSummary, str, type Res, type Use } from "./toolText";
import { lookedTitle, stepLines, toolLine, toolMeta, unknownTitle, wantsTo, type StepLine } from "./transcriptData";
import { isLive, STATUS_WORD, statusOf as statusOfTask } from "./work";

type ToolStepItem = Extract<Step, { t: "tool" }>;

/** "✓ Allowed once", right above the call it was about (answers given in this client). */
export function PermissionReceiptLine({ id }: { id: string }) {
  const r = useReceipt(id);
  if (!r?.scope) return null;
  const answer: AskPermissionAnswer = { kind: "permission", verdict: "allow", status: "allowed", word: "Allowed", choices: [r.scope], text: "", files: [] };
  return <AskReceipt answer={answer} />;
}

type State = ReturnType<OpenCalls["get"]>;

/** How a call stands: running, waiting for the owner's yes (until it is given here or the CLI moves on), over. */
function useStatus(id: string, res: Res | undefined, state: State) {
  const answered = useReceipt(id);
  const issue = problem(res);
  if (!res && answered?.scope === null) return { issue, status: "denied" as const };
  if (!res && state) return { issue, status: state === "waits" && !answered ? ("pending" as const) : ("running" as const) };
  return { issue, status: issue?.error ? ("error" as const) : issue ? ("denied" as const) : ("done" as const) };
}

/** What the row says of a call that waits: the card at the prompt bar asks, the row does not claim that it runs. */
const WAITS = "Waits for you";
const waitingRow = (name: string, target: string | undefined, narrow: boolean) => ({
  title: (
    <>
      {wantsTo(name)} {target && <code>{target}</code>}
    </>
  ),
  meta: narrow ? undefined : WAITS,
  statusLabels: { pending: WAITS },
});

/** A command that runs on beside the chat: whether it still does. */
function Background({ id }: { id: string }) {
  const task = useContext(TasksContext).tasks.find((t) => t.tool_use_id === id);
  return <>{task && !isLive(statusOfTask(task)) ? STATUS_WORD[statusOfTask(task)].toLowerCase() : "in the background"}</>;
}

export const ToolRow = memo(function ToolRow({ use, res, state, cwd }: { use: Use; res?: Res; state?: State; cwd?: string }) {
  const rel = useRel();
  const narrow = useNarrow();
  const register = useToolRegister();
  const [open, setOpen] = useOpened(use.id);
  const line = toolLine(use, rel, narrow ? 28 : 64);
  const { issue, status } = useStatus(use.id, res, state);
  let title: ReactNode;
  if (line.title) title = line.title;
  else if (line.mcp)
    title = (
      <>
        {line.mcp.server}: {line.mcp.tool.replace(/_/g, " ")} {line.target && <code>{line.target}</code>}
      </>
    );
  else if (!findTool(register, use.name)) title = unknownTitle(use, "") ? <>{unknownTitle(use, "")} {line.target && <code>{line.target}</code>}</> : undefined;
  const meta = toolMeta(use, res) ?? (isAsyncLaunch(res) ? "in the background" : isBackground(res) ? <Background id={use.id} /> : undefined);
  const body = hasBody(use, res);
  return (
    <>
      <PermissionReceiptLine id={use.id} />
      {/* (A step that gets its body later is a new one: the library shuts a panel only as the step comes,
          and one that came afterwards left 12 px of air under the row. fluid-goo 0.22.1) */}
      <ToolStep key={body ? "opens" : "plain"} tool={use.name} title={title} target={title ? undefined : line.target || undefined} status={status} meta={meta} detail={issue?.text} open={open} onOpenChange={setOpen} {...(status === "pending" ? waitingRow(use.name, line.target, narrow) : {})}>
        {body ? <StepBody use={use} res={res} cwd={cwd} /> : undefined}
      </ToolStep>
    </>
  );
});

function Thought({ step }: { step: Extract<Step, { t: "think" }> }) {
  const [open, setOpen] = useOpened(step.key);
  return <AgentMessage thinking={step.text} thinkingOpen={open} onThinkingOpenChange={setOpen} thinkingLabel={step.ms && step.ms >= 1000 ? `Thought for ${duration(step.ms)}` : "Thought"} />;
}

function Line({ line, res, running }: { line: StepLine; res: Map<string, Res>; running: OpenCalls }) {
  if (line.t === "think") return <Thought step={line.step} />;
  if (line.t === "tool") return <ToolRow use={line.step.use} res={res.get(line.step.use.id)} state={running.get(line.step.use.id)} />;
  return <Looked line={line} res={res} />;
}

/** Several look-ups in one line. */
function Looked({ line, res }: { line: Extract<StepLine, { t: "looked" }>; res: Map<string, Res> }) {
  const [open, setOpen] = useOpened(`looked ${line.key}`);
  return (
    <ToolStep tool={line.steps[0]!.use.name} title={lookedTitle(line.steps.map((s) => s.use.name))} open={open} onOpenChange={setOpen}>
      <FoldContext.Provider value>
        {line.steps.map((s) => (
          <ToolRow key={s.key} use={s.use} res={res.get(s.use.id)} />
        ))}
      </FoldContext.Provider>
    </ToolStep>
  );
}

/** A run longer than this folds its finished part into one line. */
const FOLD_AT = 5;

/** Once a run has grown before the reader it stays as it is; drawn anew it is one line. */
function useGrown(live: boolean): boolean {
  const grown = useRef(live);
  grown.current ||= live;
  return grown.current;
}

/** Finished steps in one line. */
function StepFold({ steps, res, children }: { steps: Step[]; res: Map<string, Res>; children: ReactNode }) {
  const [open, setOpen] = useOpened(`fold ${steps[0]!.key}`);
  const tools = steps.flatMap((s) => (s.t === "tool" ? [s.use] : []));
  const failed = tools.filter((u) => problem(res.get(u.id))?.error).length;
  const thinkMs = steps.reduce((n, s) => n + (s.t === "think" ? (s.ms ?? 0) : 0), 0);
  return (
    <ToolStepGroup title={stepSummary(tools.map((u) => u.name), thinkMs)} status={failed ? "error" : "done"} meta={failed ? `${failed} failed` : undefined} open={open} onOpenChange={setOpen}>
      <FoldContext.Provider value>{children}</FoldContext.Provider>
    </ToolStepGroup>
  );
}

export const StepRun = memo(
  function StepRun({ steps, res, running, live }: { steps: Step[]; res: Map<string, Res>; running: OpenCalls; live: boolean }) {
    const narrow = useNarrow();
    const grown = useGrown(live);
    const opened = useContext(OpenedContext);
    const isOpen = (s: Step) => opened.has(s.t === "tool" ? s.use.id : s.key);
    const quiet = (s: ToolStepItem) => !running.has(s.use.id) && !problem(res.get(s.use.id)) && !isOpen(s);
    // The finished head of a long run is one line; what runs now (or failed last) stays in sight, and
    // so does a step the reader has open: it is not taken away from under them.
    let cut = steps.length;
    while (!grown && cut > 0 && !(steps[cut - 1]!.t === "think" || quiet(steps[cut - 1] as ToolStepItem))) cut--;
    const lines = (list: Step[]) => stepLines(list, narrow, quiet).map((l) => <Line key={l.key} line={l} res={res} running={running} />);
    return (
      <>
        {[
          ...foldParts(steps.slice(0, cut), (s) => isOpen(s) || (s.t === "tool" && running.has(s.use.id)), narrow ? 4 : FOLD_AT, grown).flatMap((p) =>
            p.fold
              ? [
                  <StepFold key={`fold ${p.of[0]!.key}`} steps={p.of} res={res}>
                    {lines(p.of)}
                  </StepFold>,
                ]
              : lines(p.of),
          ),
          ...lines(steps.slice(cut)),
        ]}
      </>
    );
  },
  (a, b) => a.steps === b.steps && a.res === b.res && a.running === b.running && a.live === b.live,
);

/** A file change: the path and its `+12 −3`, the diff one click away. */
const EditRow = memo(
  function EditRow({ use, res, state }: { use: Use; res?: Res; state: State }) {
    const rel = useRel();
    const narrow = useNarrow();
    const [open, setOpen] = useOpened(use.id);
    const line = toolLine(use, rel, narrow ? 20 : 56);
    const { issue, status } = useStatus(use.id, res, state);
    const rows = changeRows(use, res);
    // Nothing was written: nothing was added or removed.
    const stat = rows && !issue && status !== "denied" ? diffStat(rows) : null;
    const path = str(inputOf(use).file_path ?? inputOf(use).notebook_path);
    return (
      <>
        <PermissionReceiptLine id={use.id} />
        <ToolStep tool={use.name} target={line.target || path || undefined} status={status} meta={stat && (stat.add || stat.del) ? <DiffStat added={stat.add} removed={stat.del} /> : undefined} detail={issue?.text} open={open} onOpenChange={setOpen} {...(status === "pending" ? waitingRow(use.name, line.target || path, narrow) : {})}>
          {rows?.length ? <EditBody use={use} res={res} /> : undefined}
        </ToolStep>
      </>
    );
  },
  (a, b) => a.use.id === b.use.id && a.res === b.res && a.state === b.state,
);

/** This many finished changes in a row are one line; one that runs or is open stands by itself. */
const EDITS_FOLD = 7;

function EditFold({ uses, results, children }: { uses: Use[]; results: Map<string, Res>; children: ReactNode }) {
  const [open, setOpen] = useOpened(`fold ${uses[0]!.id}`);
  const files = new Set(uses.map((u) => str(inputOf(u).file_path ?? inputOf(u).notebook_path))).size;
  let add = 0;
  let del = 0;
  for (const u of uses) {
    if (problem(results.get(u.id))) continue;
    const s = diffStat(changeRows(u, results.get(u.id)) ?? []);
    add += s.add;
    del += s.del;
  }
  const failed = uses.filter((u) => problem(results.get(u.id))?.error).length;
  return (
    <ToolStepGroup title={`Edited ${files} ${files === 1 ? "file" : "files"}`} status={failed ? "error" : "done"} meta={<DiffStat added={add} removed={del} />} open={open} onOpenChange={setOpen}>
      <FoldContext.Provider value>{children}</FoldContext.Provider>
    </ToolStepGroup>
  );
}

export function EditRows({ uses, results, running, live }: { uses: Use[]; results: Map<string, Res>; running: OpenCalls; live: boolean }) {
  const opened = useContext(OpenedContext);
  const grown = useGrown(live);
  const rows = (list: Use[]) => list.map((u) => <EditRow key={u.id} use={u} res={results.get(u.id)} state={running.get(u.id)} />);
  return (
    <>
      {foldParts(uses, (u) => running.has(u.id) || opened.has(u.id), EDITS_FOLD, grown).flatMap((p) =>
        p.fold
          ? [
              <EditFold key={`fold ${p.of[0]!.id}`} uses={p.of} results={results}>
                {rows(p.of)}
              </EditFold>,
            ]
          : rows(p.of),
      )}
    </>
  );
}
