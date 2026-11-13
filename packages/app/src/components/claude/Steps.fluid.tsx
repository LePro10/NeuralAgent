/**
 * The steps between two texts, in the fluid design (D94): Fluid Goo's `ToolStepGroup` folds a
 * run into one line ("Ran 6 commands, read 3 files"), each step is a `ToolStep` (status, the
 * tool's own symbol, verb and target, its body poured open on the goo spring).
 *
 *  ours                       Fluid Goo
 *  StepRun (one step)         ToolStep
 *  StepRun (several)          ToolStepGroup of ToolSteps
 *  live tail                  the group's title is the current step while Claude works, status
 *                             running (its activity indicator); "+n" as meta
 *  failed / denied steps      status error / denied, the reason as the step's detail
 *  "Waiting for you"          meta of the running step while a prompt card waits
 *  thinking                   ToolStep with the sparkles symbol, the thought as its body
 */
import { SparklesIcon, ToolStep, ToolStepGroup } from "fluid-goo";
import { memo, type ReactNode } from "react";
import { useRel } from "./cwd";
import type { Step } from "./entries";
import { StepBody } from "./tools";
import { duration, inputOf, isAsyncLaunch, isCodeArg, isPathTool, problem, rowText, stepSummary, toolArg, toolTitle, verbOf, type Res } from "./toolText";

/** "Read `src/form.ts`" as Fluid Goo sets it (code in mono). */
export function FluidStepLabel({ step, res }: { step: Step; res?: Res }) {
  const rel = useRel();
  if (step.t === "think") return <>{step.ms && step.ms >= 1000 ? `Thought for ${duration(step.ms)}` : "Thought"}</>;
  const { use } = step;
  const text = rowText(use);
  if (text) return <>{text}</>;
  const { mcp } = toolTitle(use.name);
  const raw = toolArg(use.name, inputOf(use));
  const arg = isPathTool(use.name) ? rel(raw) : raw;
  return (
    <>
      {verbOf(use.name)}
      {mcp && <span style={{ color: "var(--fg-label-tertiary)" }}> {mcp}</span>}
      {arg && " "}
      {arg && (isCodeArg(use.name) ? <code>{arg}</code> : <span style={{ color: "var(--fg-label-secondary)" }}>{arg}</span>)}
      {res && isAsyncLaunch(res) && <span style={{ color: "var(--fg-label-tertiary)" }}> · background</span>}
    </>
  );
}

const thinkIcon = <SparklesIcon size={15} />;

function FluidStep({ step, res, running, waiting }: { step: Step; res?: Res; running: boolean; waiting: boolean }) {
  if (step.t === "think") {
    return (
      <ToolStep tool="thinking" icon={thinkIcon} title={<FluidStepLabel step={step} />}>
        {step.text ? <div className="whitespace-pre-wrap" style={{ fontSize: "var(--fg-text-footnote)", color: "var(--fg-label-secondary)" }}>{step.text}</div> : undefined}
      </ToolStep>
    );
  }
  const issue = problem(res);
  const status = running ? "running" : issue?.error ? "error" : issue ? "denied" : "done";
  let meta: ReactNode;
  if (waiting && running) meta = <span style={{ color: "var(--fg-system-orange)" }}>Waiting for you</span>;
  else if (issue && !issue.error) meta = issue.text;
  return (
    <ToolStep tool={step.use.name} status={status} title={<FluidStepLabel step={step} res={res} />} meta={meta} detail={issue?.error ? issue.text : undefined}>
      <StepBody use={step.use} res={res} />
    </ToolStep>
  );
}

const resOf = (s: Step, res: Map<string, Res>) => (s.t === "tool" ? res.get(s.use.id) : undefined);

export const FluidStepRun = memo(
  function FluidStepRun({ steps, res, running, live, waiting }: { steps: Step[]; res: Map<string, Res>; running: ReadonlySet<string>; live: boolean; waiting: boolean }) {
    const tools = steps.flatMap((s) => (s.t === "tool" ? [s.use] : []));
    const failed = tools.filter((u) => problem(res.get(u.id))?.error);
    const thinkMs = steps.reduce((n, s) => n + (s.t === "think" ? (s.ms ?? 0) : 0), 0);
    const isRunning = (s: Step) => s.t === "tool" && running.has(s.use.id);
    const anyRunning = steps.some(isRunning);
    const items = steps.map((s) => <FluidStep key={s.key} step={s} res={resOf(s, res)} running={isRunning(s)} waiting={waiting} />);
    if (steps.length === 1) return <div className="min-w-0">{items}</div>;
    const cur = steps[steps.length - 1]!;
    const working = live;
    const title = working ? <FluidStepLabel step={cur} res={resOf(cur, res)} /> : stepSummary(tools.map((u) => u.name), thinkMs);
    let meta: ReactNode;
    if (working) meta = `+${steps.length - 1}`;
    else if (failed.length) meta = <span style={{ color: "var(--fg-danger-text)" }}>{failed.length} failed</span>;
    return (
      <div className="min-w-0" role={live ? "status" : undefined} aria-live={live ? "polite" : undefined}>
        <ToolStepGroup title={title} status={anyRunning || working ? "running" : failed.length ? "error" : "done"} meta={meta}>
          {items}
        </ToolStepGroup>
      </div>
    );
  },
  (a, b) => a.steps === b.steps && a.res === b.res && a.running === b.running && a.live === b.live && a.waiting === b.waiting,
);
