/**
 * A subagent's own transcript, laid over the conversation: a bar ("‹ Conversation / Explore
 * Find the build script"), the same transcript as the main chat (read-only, from `cv_attach`
 * with `agent`, live while it runs) and one status line (state, last step, time, tokens).
 * Back (Escape, Android back, the button) pops one level; nested subagents push further.
 *
 * Opened before the daemon linked the agent's id (a foreground agent that just started), it
 * waits for the id on the task list and attaches then.
 */
import type { CvTask } from "@neuralagent/protocol";
import { useLayer } from "@neuralagent/ui";
import { Button, ChevronLeftIcon } from "fluid-goo";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { useCover } from "../../lib/cover";
import { AgentStatus } from "../status/AgentStatus";
import { useIslandOverride } from "../workspace/islandOverride";
import { useOnScreen } from "../workspace/onScreen";
import { withPrompt } from "./bounded";
import { ChatScroll } from "./ChatScroll";
import { lastTurn, openCalls, openTools, type OpenCalls } from "./entries";
import { ImageAgentContext } from "./Images";
import { TasksContext, type AgentRef } from "./Subagents";
import { useEntries } from "./Transcript";
import { useConversation } from "./useConversation";
import { useNow } from "./useWork";
import { agentIdOf, detailOf, isLive, isToolId, STATUS_WORD, statusOf, typeOf } from "./work";

const NONE: OpenCalls = new Map();

/** The task behind a ref: by id, else by the Agent call that started it. */
export function taskOfRef(tasks: CvTask[], a: AgentRef): CvTask | undefined {
  return tasks.find((t) => t.id === a.id) ?? (a.toolUseId ? tasks.find((t) => t.tool_use_id === a.toolUseId) : undefined);
}

export function SubagentView({ sid, startedAt, trail, phone, fixed, onBack }: {
  sid: string;
  startedAt: number;
  /** Opened subagents, outermost first; the last one is shown. */
  trail: AgentRef[];
  phone: boolean;
  /** The shell scrolls the page: the layer covers the screen instead of the view. */
  fixed?: boolean;
  onBack: () => void;
}) {
  const top = trail[trail.length - 1]!;
  const layer = useRef<HTMLDivElement>(null);
  useLayer(true, onBack);
  useCover(layer, { under: () => layer.current?.parentElement?.children ?? [], first: () => layer.current?.querySelector<HTMLElement>(".cc-layer__bar button") ?? null });
  const { tasks } = useContext(TasksContext);
  const task = taskOfRef(tasks, top);
  const agentId = agentIdOf(task) ?? (isToolId(top.id) ? undefined : top.id);
  const { conv, past, loadOlder, loadingOlder, keep } = useConversation(sid, startedAt, { agent: agentId, skip: !agentId, paused: !useOnScreen() });
  const messages = useMemo(() => withPrompt(conv.messages, past), [conv.messages, past]);
  const entries = useEntries(messages);
  // An older daemon (or a subagent without a file) never answers the attach.
  const late = useAfter(4000, agentId);
  // What is there in a moment needs no word for the wait.
  const slow = useAfter(300, agentId);
  const tail = useMemo(() => lastTurn(entries), [entries]);
  const status = task ? statusOf(task) : conv.meta.busy ? "running" : "done";
  const live = isLive(status);
  const now = useNow(live && !!task?.started);
  const open = useMemo(() => openCalls(openTools(tail), null), [tail]);
  const running = live ? open : NONE;
  const back = trail.length > 1 ? trail[trail.length - 2]!.title : "Conversation";
  const type = task ? typeOf(task) : "Agent";
  const detail = task ? detailOf(task, now) || (!live ? task.summary : "") || "" : "";
  // The old phone frame: its Island shows "‹ Title / Conversation › Explore" and its back pops
  // this layer, so there is one back on screen.
  const inIsland = useIslandOverride(phone ? { title: top.title, subtitle: [back, type].filter(Boolean).join(" › "), backLabel: back, onBack } : null);
  const note = !agentId && live ? "Starting" : !conv.ready && !late ? (slow ? "Loading" : "") : live ? "Starting" : "The steps of this subagent are not available.";

  const empty = useMemo(() => <p className="cc-note">{note}</p>, [note]);

  return (
    <div ref={layer} tabIndex={-1} className={fixed ? (inIsland ? "cc-layer cc-layer--fixed cc-layer--under-bar" : "cc-layer cc-layer--fixed") : inIsland ? "cc-layer" : "cc-layer cc-layer--island"} role="dialog" aria-label={`Subagent: ${top.title}`}>
      {!inIsland && (
        <div className="cc-layer__bar">
          <Button variant="plain" size="sm" leadingIcon={<ChevronLeftIcon size={16} weight="semibold" />} onClick={onBack}>
            {back}
          </Button>
          <div className="cc-layer__title">
            <span className="cc-layer__kind">{type}</span>
            <span>{top.title}</span>
          </div>
        </div>
      )}
      <div className="cc-layer__body">
        <ImageAgentContext.Provider value={agentId ?? top.id}>
          <ChatScroll
            entries={entries}
            headless={messages !== conv.messages}
            keep={keep}
            resetKey={`${sid}|${agentId ?? top.id}`}
            more={conv.more}
            loadingOlder={loadingOlder}
            loadOlder={loadOlder}
            running={running}
            working={live}
            waiting={false}
            hover={!phone}
            empty={empty}
          />
        </ImageAgentContext.Provider>
      </div>
      <div className="cc-layer__foot" role="status" aria-live="polite">
        <AgentStatus status={live ? "working" : status === "failed" ? "error" : "idle"} label={[STATUS_WORD[status], detail].filter(Boolean).join(" · ")} size="sm" />
      </div>
    </div>
  );
}

/** Whether `ms` have gone by since `what` changed. */
function useAfter(ms: number, what: unknown): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    setOver(false);
    const t = setTimeout(() => setOver(true), ms);
    return () => clearTimeout(t);
  }, [ms, what]);
  return over;
}
