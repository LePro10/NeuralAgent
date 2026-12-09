/**
 * The steps between two texts as the library's tool rows: one calm line per call (`ToolStep`:
 * the tool's symbol, a past-tense verb, what it worked on), a mark only while it runs or when it
 * failed, the output one click away in the well. A long run of finished calls folds into one
 * line (`ToolStepGroup`: "Ran 6 commands, read 3 files"); in a narrow view consecutive reads and
 * searches fold too. Thinking is the library's quiet disclosure.
 */
import { AgentMessage, AskReceipt, DiffStat, findTool, ToolStep, ToolStepGroup, useToolRegister, type AskPermissionAnswer } from "fluid-goo";
import { memo, type ReactNode } from "react";
import { useNarrow, useRel } from "./cwd";
import type { Step } from "./entries";
import { useReceipt } from "./receipts";
import { EditBody, hasBody, StepBody } from "./tools";
import { changeRows, diffStat, duration, inputOf, isAsyncLaunch, problem, stepSummary, str, type Res, type Use } from "./toolText";
import { lookedTitle, stepLines, toolLine, toolMeta, unknownTitle, type StepLine } from "./transcriptData";

type ToolStepItem = Extract<Step, { t: "tool" }>;

/** "✓ Allowed once", right above the call it was about (answers given in this client). */
export function PermissionReceiptLine({ id }: { id: string }) {
  const r = useReceipt(id);
  if (!r) return null;
  const answer: AskPermissionAnswer = { kind: "permission", verdict: "allow", status: "allowed", word: "Allowed", choices: [r.scope], text: "", files: [] };
  return <AskReceipt answer={answer} />;
}

const statusOf = (res: Res | undefined, running: boolean) => {
  const issue = problem(res);
  return { issue, status: running && !res ? ("running" as const) : issue?.error ? ("error" as const) : issue ? ("denied" as const) : ("done" as const) };
};

export const ToolRow = memo(function ToolRow({ use, res, running, cwd }: { use: Use; res?: Res; running: boolean; cwd?: string }) {
  const rel = useRel();
  const narrow = useNarrow();
  const register = useToolRegister();
  const line = toolLine(use, rel, narrow ? 28 : 64);
  const { issue, status } = statusOf(res, running);
  let title: ReactNode;
  if (line.title) title = line.title;
  else if (line.mcp)
    title = (
      <>
        {line.mcp.server}: {line.mcp.tool.replace(/_/g, " ")} {line.target && <code>{line.target}</code>}
      </>
    );
  else if (!findTool(register, use.name)) title = unknownTitle(use, "") ? <>{unknownTitle(use, "")} {line.target && <code>{line.target}</code>}</> : undefined;
  const meta = toolMeta(use, res) ?? (res && isAsyncLaunch(res) ? "in the background" : undefined);
  return (
    <>
      <PermissionReceiptLine id={use.id} />
      <ToolStep tool={use.name} title={title} target={title ? undefined : line.target || undefined} status={status} meta={meta} detail={issue?.text}>
        {hasBody(use, res) ? <StepBody use={use} res={res} cwd={cwd} /> : undefined}
      </ToolStep>
    </>
  );
});

function Thought({ step }: { step: Extract<Step, { t: "think" }> }) {
  return <AgentMessage thinking={step.text} thinkingLabel={step.ms && step.ms >= 1000 ? `Thought for ${duration(step.ms)}` : "Thought"} />;
}

function Line({ line, res, running }: { line: StepLine; res: Map<string, Res>; running: ReadonlySet<string> }) {
  if (line.t === "think") return <Thought step={line.step} />;
  if (line.t === "tool") return <ToolRow use={line.step.use} res={res.get(line.step.use.id)} running={running.has(line.step.use.id)} />;
  return (
    <ToolStep tool={line.steps[0]!.use.name} title={lookedTitle(line.steps.map((s) => s.use.name))}>
      {line.steps.map((s) => (
        <ToolRow key={s.key} use={s.use} res={res.get(s.use.id)} running={false} />
      ))}
    </ToolStep>
  );
}

/** A run longer than this folds its finished part into one line. */
const FOLD_AT = 5;

export const StepRun = memo(
  function StepRun({ steps, res, running }: { steps: Step[]; res: Map<string, Res>; running: ReadonlySet<string> }) {
    const narrow = useNarrow();
    const quiet = (s: ToolStepItem) => !running.has(s.use.id) && !problem(res.get(s.use.id));
    // The finished head of a long run is one line; what runs now (or failed last) stays in sight.
    let cut = steps.length;
    while (cut > 0 && !(steps[cut - 1]!.t === "think" || quiet(steps[cut - 1] as ToolStepItem))) cut--;
    const fold = cut >= (narrow ? 4 : FOLD_AT);
    const head = fold ? steps.slice(0, cut) : [];
    const rest = fold ? steps.slice(cut) : steps;
    const tools = head.flatMap((s) => (s.t === "tool" ? [s.use] : []));
    const failed = tools.filter((u) => problem(res.get(u.id))?.error).length;
    const thinkMs = head.reduce((n, s) => n + (s.t === "think" ? (s.ms ?? 0) : 0), 0);
    const lines = (list: Step[]) => stepLines(list, narrow, quiet).map((l) => <Line key={l.key} line={l} res={res} running={running} />);
    return (
      <>
        {fold && (
          <ToolStepGroup title={stepSummary(tools.map((u) => u.name), thinkMs)} status={failed ? "error" : "done"} meta={failed ? `${failed} failed` : undefined}>
            {lines(head)}
          </ToolStepGroup>
        )}
        {lines(rest)}
      </>
    );
  },
  (a, b) => a.steps === b.steps && a.res === b.res && a.running === b.running,
);

/** A file change: the path and its `+12 −3`, the diff one click away. */
const EditRow = memo(
  function EditRow({ use, res, running }: { use: Use; res?: Res; running: boolean }) {
    const rel = useRel();
    const narrow = useNarrow();
    const line = toolLine(use, rel, narrow ? 20 : 56);
    const { issue, status } = statusOf(res, running);
    const rows = changeRows(use, res);
    const stat = rows ? diffStat(rows) : null;
    const path = str(inputOf(use).file_path ?? inputOf(use).notebook_path);
    return (
      <>
        <PermissionReceiptLine id={use.id} />
        <ToolStep tool={use.name} target={line.target || path || undefined} status={status} meta={stat && (stat.add || stat.del) ? <DiffStat added={stat.add} removed={stat.del} /> : undefined} detail={issue?.text}>
          {rows?.length ? <EditBody use={use} res={res} /> : undefined}
        </ToolStep>
      </>
    );
  },
  (a, b) => a.use.id === b.use.id && a.res === b.res && a.running === b.running,
);

const EDITS_FLAT = 6;

export function EditRows({ uses, results, running }: { uses: Use[]; results: Map<string, Res>; running: ReadonlySet<string> }) {
  const rows = uses.map((u) => <EditRow key={u.id} use={u} res={results.get(u.id)} running={running.has(u.id)} />);
  if (uses.length <= EDITS_FLAT || uses.some((u) => running.has(u.id))) return <>{rows}</>;
  const files = new Set(uses.map((u) => str(inputOf(u).file_path ?? inputOf(u).notebook_path))).size;
  let add = 0;
  let del = 0;
  for (const u of uses) {
    const s = diffStat(changeRows(u, results.get(u.id)) ?? []);
    add += s.add;
    del += s.del;
  }
  const failed = uses.filter((u) => problem(results.get(u.id))?.error).length;
  return (
    <ToolStepGroup title={`Edited ${files} ${files === 1 ? "file" : "files"}`} status={failed ? "error" : "done"} meta={<DiffStat added={add} removed={del} />}>
      {rows}
    </ToolStepGroup>
  );
}
