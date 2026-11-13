/**
 * What a tool call shows, in the fluid design (D94), with Fluid Goo's agent kit:
 *
 *  ours                 Fluid Goo
 *  Output               CommandLine (the command) over TerminalOutput (clips at 12 lines,
 *                       "Show all n lines", copy built in); a label line above when given
 *  StepBody             ToolStep.Input (key/value) / ToolStep.Output (TerminalOutput),
 *                       Bash as CommandLine + TerminalOutput, TodoWrite as TodoList
 *  Diff, EditCard(s)    DiffView (Xcode-style, word marks, unchanged runs fold); the real line
 *                       numbers are kept by handing it a unified patch per hunk
 *  TodoCard             TodoList (progress ring, the active item breathes); older lists stay a
 *                       quiet line
 *  PlanCard             Card (solid) with "Plan" and its state as eyebrow, Markdown body
 *  Answered             ToolStep (AskUserQuestion) whose body holds the questions and answer
 */
import { cn } from "@neuralagent/ui";
import { Card, CommandLine, DiffView, TerminalOutput, TodoList, ToolStep } from "fluid-goo";
import { memo, useMemo, useState } from "react";
import { Markdown } from "./Markdown";
import { changeHunks, deniedReason, inputOf, metaOf, problem, str, todosOf, type Res, type Row, type Todo, type Use } from "./toolText";
import { withoutSources } from "../../lib/cvImages";
import { useRel } from "./cwd";

const resultText = (res: Res) => (res.images?.length ? withoutSources(res.text) : res.text);

const footnote = { fontSize: "var(--fg-text-footnote)", color: "var(--fg-label-secondary)" } as const;

/** Rows of one hunk → a unified patch, so DiffView shows the CLI's own line numbers. */
export function patchOf(rows: Row[]): string {
  const at = (pred: (r: Row) => boolean) => rows.findIndex((r) => pred(r) && r.n !== undefined);
  const before = (i: number, kinds: string) => rows.slice(0, i).filter((r) => kinds.includes(r.kind)).length;
  const iNew = at((r) => r.kind !== "-");
  const iOld = at((r) => r.kind === "-");
  const newStart = iNew >= 0 ? rows[iNew]!.n! - before(iNew, " +") : 1;
  const oldStart = iOld >= 0 ? rows[iOld]!.n! - before(iOld, " -") : newStart;
  const oldLen = rows.filter((r) => r.kind !== "+").length;
  const newLen = rows.filter((r) => r.kind !== "-").length;
  return [`@@ -${oldStart},${oldLen} +${newStart},${newLen} @@`, ...rows.map((r) => `${r.kind}${r.text}`)].join("\n");
}

/** A diff of our rows (also used by the permission card). */
export function FluidDiff({ rows, path, max = 40 }: { rows: Row[]; path?: string; max?: number; wrap?: boolean }) {
  return <DiffView {...diffProps([rows])} path={path} hideHeader={!path} mode="unified" maxHeight={rows.length > max ? "24em" : undefined} />;
}

/** Hunks with the CLI's line numbers go in as a patch; without numbers as before/after text. */
function diffProps(hunks: Row[][]): { patch: string } | { before: string; after: string } {
  const all = hunks.flat();
  if (all.some((r) => r.n !== undefined)) return { patch: hunks.filter((h) => h.length).map(patchOf).join("\n") };
  const side = (k: string) => all.filter((r) => r.kind !== k).map((r) => r.text).join("\n");
  return { before: all.some((r) => r.kind !== "+") ? side("+") : "", after: side("-") };
}

export function FluidOutput({ text, error, cmd, stderr, label, max = 12 }: { text: string; error?: boolean; cmd?: string; stderr?: string; label?: string; max?: number }) {
  const body = text.replace(/\n+$/, "");
  const err = (stderr ?? "").replace(/\n+$/, "");
  // Errors in red, like a terminal would show them (ANSI 31).
  const out = [body, err && `\x1b[31m${err}\x1b[0m`].filter(Boolean).join("\n") || (error ? "" : "(no output)");
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {label && label !== "Output" && label !== "Command" && <div style={footnote}>{label}</div>}
      {cmd && <CommandLine command={cmd} />}
      {(out || !cmd) && <TerminalOutput text={error && !err ? `\x1b[31m${out}\x1b[0m` : out} maxLines={max} wrap />}
    </div>
  );
}

const shown = (v: unknown) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return <span className="line-clamp-4 font-mono whitespace-pre-wrap [overflow-wrap:anywhere]">{s}</span>;
};

export function FluidStepBody({ use, res }: { use: Use; res?: Res }) {
  const input = inputOf(use);
  const meta = metaOf(res);
  const text = res ? resultText(res) : "";
  const result = res && text ? <FluidOutput text={text} error={res.is_error} /> : null;
  switch (use.name) {
    case "Bash":
      return <FluidOutput cmd={str(input.command)} text={meta?.stdout ?? res?.text ?? ""} stderr={meta?.stderr} error={res?.is_error} />;
    case "Read":
    case "Glob":
    case "Grep":
    case "LS":
    case "WebSearch":
    case "WebFetch":
    case "ToolSearch":
    case "BashOutput":
      return result ? <ToolStep.Output>{result}</ToolStep.Output> : <div style={footnote}>{res ? "No output" : "Waiting for the result…"}</div>;
    case "TodoWrite":
      return <FluidTodos todos={todosOf(use)} title={null} />;
    default: {
      const keys = Object.keys(input).filter((k) => input[k] !== undefined && input[k] !== null && input[k] !== "");
      return (
        <>
          {keys.length > 0 && <ToolStep.Input values={Object.fromEntries(keys.map((k) => [k.replace(/_/g, " "), shown(input[k])]))} />}
          {result && <ToolStep.Output>{result}</ToolStep.Output>}
        </>
      );
    }
  }
}

function FluidTodos({ todos, title, className }: { todos: Todo[]; title?: string | null; className?: string }) {
  const items = todos.map((t, i) => ({ id: `${i}:${t.content}`, content: t.content, activeForm: t.activeForm, status: t.status as "pending" | "in_progress" | "completed" }));
  return <TodoList items={items} title={title === undefined ? "Tasks" : title} showProgress={title !== null} className={className} />;
}

const TODO_MAX = 8;

export const FluidTodoCard = memo(function FluidTodoCard({ use, latest }: { use: Use; latest: boolean }) {
  const [all, setAll] = useState(false);
  const todos = todosOf(use);
  const done = todos.filter((t) => t.status === "completed").length;
  if (!latest) return <ToolStep tool="TodoWrite" title={`Updated tasks · ${done} of ${todos.length} done`} />;
  let list = todos;
  if (!all && todos.length > TODO_MAX) {
    const at = Math.max(0, todos.findIndex((t) => t.status !== "completed"));
    const start = Math.max(0, Math.min(at - 3, todos.length - (TODO_MAX - 1)));
    list = todos.slice(start, start + TODO_MAX - 1);
  }
  return (
    <div className="my-1">
      <FluidTodos todos={list} />
      {list.length < todos.length && (
        <button type="button" onClick={() => setAll(true)} className="fg-chat-action mt-1 w-auto px-3" style={footnote}>
          {todos.length - list.length} more
        </button>
      )}
    </div>
  );
});

/** A file change: Fluid Goo's DiffView with the path and +/− in its header. */
export const FluidEditCard = memo(
  function FluidEditCard({ use, res, running }: { use: Use; res?: Res; running: boolean }) {
    const rel = useRel();
    const input = inputOf(use);
    const path = rel(str(input.file_path ?? input.notebook_path)) || use.name;
    const hunks = useMemo(() => changeHunks(use, res), [use.id, res]); // eslint-disable-line react-hooks/exhaustive-deps
    const diff = useMemo(() => diffProps(hunks), [hunks]);
    const issue = problem(res);
    const lines = hunks.reduce((n, h) => n + h.length, 0);
    return (
      <div className="my-1 flex min-w-0 flex-col gap-1.5">
        {(issue || (running && !res)) && (
          <ToolStep tool={use.name} status={running && !res ? "running" : issue?.error ? "error" : "denied"} title={path} detail={issue?.text} />
        )}
        {lines > 0 && <DiffView {...diff} path={path} mode="unified" maxHeight={lines > 40 ? "28em" : undefined} />}
      </div>
    );
  },
  (a, b) => a.use.id === b.use.id && a.res === b.res && a.running === b.running,
);

const EDITS_SHOWN = 3;

export function FluidEditCards({ uses, results, running }: { uses: Use[]; results: Map<string, Res>; running: ReadonlySet<string> }) {
  const [all, setAll] = useState(false);
  const list = all ? uses : uses.slice(0, EDITS_SHOWN);
  const files = new Set(uses.slice(EDITS_SHOWN).map((u) => str(inputOf(u).file_path ?? inputOf(u).notebook_path))).size;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {list.map((u) => (
        <FluidEditCard key={u.id} use={u} res={results.get(u.id)} running={running.has(u.id)} />
      ))}
      {!all && uses.length > EDITS_SHOWN && (
        <ToolStep tool="Edit" title={files === 1 ? `${uses.length - EDITS_SHOWN} more changes` : `Edited ${files} more files`} onClick={() => setAll(true)} className="cursor-pointer" />
      )}
    </div>
  );
}

const PLAN_LINES = 14;

export const FluidPlanCard = memo(function FluidPlanCard({ use, res }: { use: Use; res?: Res }) {
  const plan = str(inputOf(use).plan);
  const denied = deniedReason(res);
  const status = !res ? null : denied !== null ? (denied ? `Not approved · ${denied}` : "Not approved") : res.is_error ? null : "Approved";
  const long = plan.split("\n").length > PLAN_LINES;
  const [all, setAll] = useState(false);
  return (
    <Card variant="solid" eyebrow={status ? `Plan · ${status}` : "Plan"} className="my-2 min-w-0">
      <div className={cn(long && !all && "cv-clamp")}>
        <Markdown text={plan} />
      </div>
      {long && (
        <button type="button" onClick={() => setAll(!all)} className="fg-chat-action mt-2 w-auto px-3" style={footnote}>
          {all ? "Show less" : "Show full plan"}
        </button>
      )}
    </Card>
  );
});

export const FluidAnswered = memo(function FluidAnswered({ use, res }: { use: Use; res?: Res }) {
  const qs = (inputOf(use).questions as { question: string; header?: string }[] | undefined) ?? [];
  const given = metaOf(res)?.answers;
  const answer = given && Object.keys(given).length ? Object.values(given).join(", ") : res?.text.replace(/^User has answered[^:]*:\s*/i, "").replace(/\. You can now continue.*$/s, "").trim();
  const q = qs[0];
  return (
    <ToolStep tool="AskUserQuestion" status={answer ? "done" : "pending"} title={q?.header || q?.question || "Question"} meta={answer ? answer.split("\n")[0] : "Waiting for you"}>
      <div className="flex flex-col gap-1">
        {qs.map((x, i) => (
          <div key={i} style={footnote}>{x.question}</div>
        ))}
        {answer && <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{answer}</div>}
      </div>
    </ToolStep>
  );
});
