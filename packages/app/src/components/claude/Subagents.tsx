/**
 * Subagents in the transcript: the library's `SubagentCard` per Agent call (type, task, live
 * status, what it does right now, time and tokens, its report once done), several launched
 * together as a `SubagentGroup`. "Open transcript" shows the subagent's own conversation.
 *
 * The parent's tool result of a background launch ("Async agent launched successfully…") is
 * internal metadata and never shown; the real outcome comes from the task (`CvTask`).
 */
import type { CvTask } from "@neuralagent/protocol";
import { SubagentCard, SubagentGroup } from "fluid-goo/claude-code";
import { createContext, useContext } from "react";
import type { OpenCalls } from "./entries";
import { inputOf, isAsyncLaunch, metaOf, str, type Res, type Use } from "./toolText";
import { agentIdOf, isLive, statusOf, stepOf, typeOf, type WorkStatus } from "./work";

/** What opening a subagent needs: its id (or, before the daemon linked it, its tool call's). */
export interface AgentRef {
  id: string;
  title: string;
  /** The Agent call that started it: finds the task while `id` is still the call's id. */
  toolUseId?: string;
}

/** The conversation's background tasks and what the view can do with them. */
export const TasksContext = createContext<{
  tasks: CvTask[];
  open?: (a: AgentRef) => void;
  /** Shows what a shell or a monitor writes. */
  output?: (t: CvTask) => void;
  /** Stops one background task; absent when the daemon cannot. */
  stop?: (t: CvTask) => void;
  canStop?: (t: CvTask) => boolean;
  /** Stops every background agent. */
  stopAll?: () => void;
}>({ tasks: [] });

function statusFor(res: Res | undefined, task: CvTask | undefined, open: boolean): WorkStatus {
  if (task) return statusOf(task);
  if (!res) return open ? "running" : "stopped";
  if (isAsyncLaunch(res)) return "background";
  return res.is_error ? "failed" : "done";
}

/** A plain function, not a component: `SubagentGroup` counts its direct `SubagentCard` children. */
function card(use: Use, res: Res | undefined, running: boolean, ctx: React.ContextType<typeof TasksContext>) {
  const task = ctx.tasks.find((t) => t.tool_use_id === use.id);
  const meta = metaOf(res);
  const input = inputOf(use);
  const desc = task?.description || str(input.description) || "Subagent";
  const status = statusFor(res, task, running);
  const live = isLive(status);
  const report = task?.result ?? (res && !isAsyncLaunch(res) ? res.text : "");
  const agentId = agentIdOf(task, meta?.agent_id);
  // Still running without an id: open anyway, the view picks the id up when it arrives.
  const canOpen = !!ctx.open && (!!agentId || live);
  // The task is the name of the row: five "reviewer" in a column say nothing apart.
  const type = task ? typeOf(task) : str(input.subagent_type) !== "general-purpose" ? str(input.subagent_type) : "";
  return (
    <SubagentCard
      key={use.id}
      data-agent={agentId ?? use.id}
      name={desc}
      description={type && type !== "Agent" ? type : undefined}
      status={live ? "running" : status === "failed" ? "failed" : status === "stopped" ? "stopped" : "done"}
      background={status === "background"}
      lastAction={task && live ? stepOf(task) || undefined : undefined}
      toolUses={task?.tool_count ?? meta?.tool_count ?? undefined}
      tokens={task?.tokens ?? meta?.tokens ?? undefined}
      startedAt={live ? (task?.started ?? undefined) : undefined}
      durationMs={!live ? (task?.duration_ms ?? meta?.duration_ms ?? undefined) : undefined}
      result={!live && report ? report : !live && task?.summary ? task.summary : undefined}
      onOpen={canOpen ? () => ctx.open!({ id: agentId ?? use.id, title: desc, toolUseId: use.id }) : undefined}
      onStop={task && ctx.stop && ctx.canStop?.(task) ? () => ctx.stop!(task) : undefined}
    />
  );
}

export function AgentCards({ uses, results, running }: { uses: Use[]; results: Map<string, Res>; running: OpenCalls }) {
  const ctx = useContext(TasksContext);
  const cards = uses.map((u) => card(u, results.get(u.id), running.has(u.id), ctx));
  if (cards.length === 1) return cards[0]!;
  const stoppable = uses.filter((u) => {
    const t = ctx.tasks.find((x) => x.tool_use_id === u.id);
    return t && ctx.canStop?.(t);
  }).length;
  return <SubagentGroup onStopAll={ctx.stopAll && stoppable > 1 ? ctx.stopAll : undefined}>{cards}</SubagentGroup>;
}
