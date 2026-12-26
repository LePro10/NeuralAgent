/**
 * What a tool call shows when its row is opened, with the library's parts: a command as
 * `CommandLine`, output as `TerminalOutput` in the step's well, a file change as `DiffView`
 * (fed with the CLI's own hunks so the line numbers are the file's), a checklist as `TodoList`.
 */
import { Button, CommandLine, DiffView, TerminalOutput, TodoList, ToolStep } from "fluid-goo";
import { useContext, useMemo } from "react";
import { sourceOf, withoutSources } from "../../lib/cvImages";
import { plainExact } from "../ask/exactText";
import { useRel } from "./cwd";
import type { Pic } from "./Images";
import { TasksContext } from "./Subagents";
import { changeHunks, inputOf, isBackground, metaOf, str, todosOf, type Res, type Row, type Todo, type Use } from "./toolText";
import { diffInput } from "./transcriptData";

export { CwdContext, useRel } from "./cwd";

/** A result's pictures, named after the file they came from. */
export function picsOf(use: Use, res?: Res): Pic[] {
  return (res?.images ?? []).map((img) => ({ img, caption: res ? picName(use, res) : undefined }));
}
export const picName = (use: Use, res: Res): string | undefined => (use.name === "Read" ? str(inputOf(use).file_path) : (sourceOf(res.text) ?? undefined));

export const resultText = (res: Res) => (res.images?.length ? withoutSources(res.text) : res.text);

const red = (t: string) => `\x1b[31m${t}\x1b[0m`;

/** stdout and stderr as one terminal text (errors in red, like a terminal shows them). */
export function outputText(text: string, stderr?: string, error?: boolean): string {
  const body = text.replace(/\n+$/, "");
  const err = (stderr ?? "").replace(/\n+$/, "");
  if (error && !err) return body ? red(body) : "";
  return [body, err && red(err)].filter(Boolean).join("\n");
}

/** Output in the well. */
export function Output({ text, stderr, error, max = 12 }: { text: string; stderr?: string; error?: boolean; max?: number }) {
  const out = outputText(text, stderr, error);
  if (!out) return null;
  return (
    <ToolStep.Output>
      <TerminalOutput text={out} maxLines={max} wrap copyable={false} />
    </ToolStep.Output>
  );
}

/** A diff of our rows (a transcript row's body, the permission Gate's detail). */
export function ChangeDiff({ hunks, path, maxHeight }: { hunks: Row[][]; path?: string; maxHeight?: number | string }) {
  const diff = useMemo(() => diffInput(hunks), [hunks]);
  const lines = hunks.reduce((n, h) => n + h.length, 0);
  if (!lines) return null;
  return <DiffView {...diff} path={path} hideHeader mode="unified" maxHeight={maxHeight ?? (lines > 40 ? "24em" : undefined)} />;
}

/** `exact`: a change that waits for a yes: characters nobody would see are named. */
export function EditBody({ use, res, exact = false }: { use: Use; res?: Res; exact?: boolean }) {
  const rel = useRel();
  const hunks = useMemo(() => {
    const all = changeHunks(use, res);
    return exact ? all.map((h) => h.map((r) => ({ ...r, text: plainExact(r.text) }))) : all;
  }, [use.id, res, exact]); // eslint-disable-line react-hooks/exhaustive-deps
  const input = inputOf(use);
  return <ChangeDiff hunks={hunks} path={rel(str(input.file_path ?? input.notebook_path))} />;
}

const shown = (v: unknown) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return <span className="cc-value">{s}</span>;
};

export function Todos({ todos }: { todos: Todo[] }) {
  const items = todos.map((t, i) => ({ id: `${i}:${t.content}`, content: t.content, activeForm: t.activeForm, status: t.status as "pending" | "in_progress" | "completed" }));
  return <TodoList items={items} title={null} showProgress={false} />;
}

/** The body of a tool row; null when there is nothing to open. */
export function StepBody({ use, res, cwd }: { use: Use; res?: Res; cwd?: string }) {
  const input = inputOf(use);
  const meta = metaOf(res);
  const text = res ? resultText(res) : "";
  switch (use.name) {
    case "Bash": {
      const command = str(input.command);
      const away = isBackground(res);
      return (
        <>
          {away || command.includes("\n") || command.length > 100 ? (
            <ToolStep.Input>
              <CommandLine command={command} cwd={cwd} copyable={false} />
            </ToolStep.Input>
          ) : null}
          {/* (The CLI's note to Claude, "running in background with ID …", is not output.) */}
          <Output text={meta?.stdout || (away ? "" : (res?.text ?? ""))} stderr={meta?.stderr} error={res?.is_error} />
          {away && <LiveOutput id={use.id} />}
        </>
      );
    }
    case "Read":
    case "Glob":
    case "Grep":
    case "LS":
    case "WebSearch":
    case "WebFetch":
    case "ToolSearch":
    case "BashOutput":
      return text ? <Output text={text} error={res?.is_error} /> : null;
    case "TodoWrite":
      return <Todos todos={todosOf(use)} />;
    default: {
      const keys = Object.keys(input).filter((k) => input[k] !== undefined && input[k] !== null && input[k] !== "");
      if (!keys.length && !text) return null;
      return (
        <>
          {keys.length > 0 && <ToolStep.Input values={Object.fromEntries(keys.map((k) => [k.replace(/_/g, " "), shown(input[k])]))} />}
          {isBackground(res) ? <LiveOutput id={use.id} /> : text && <Output text={text} error={res?.is_error} />}
        </>
      );
    }
  }
}

/** The way to what a background command or monitor writes. */
function LiveOutput({ id }: { id: string }) {
  const { tasks, output } = useContext(TasksContext);
  const task = tasks.find((t) => t.tool_use_id === id);
  if (!output || !task?.output_file) return null;
  return (
    <Button variant="plain" size="sm" className="cc-live-output" onClick={() => output(task)}>
      Show its output
    </Button>
  );
}

/** Whether `StepBody` would render something (a row without a body does not expand). */
export function hasBody(use: Use, res?: Res): boolean {
  const input = inputOf(use);
  const text = res ? resultText(res) : "";
  switch (use.name) {
    case "Bash":
      return !!(metaOf(res)?.stdout || metaOf(res)?.stderr || res?.text || str(input.command).includes("\n") || str(input.command).length > 100);
    case "Read":
    case "Glob":
    case "Grep":
    case "LS":
    case "WebSearch":
    case "WebFetch":
    case "ToolSearch":
    case "BashOutput":
      return !!text;
    case "TodoWrite":
      return todosOf(use).length > 0;
    default:
      return Object.keys(input).some((k) => input[k] !== undefined && input[k] !== null && input[k] !== "") || !!text;
  }
}
