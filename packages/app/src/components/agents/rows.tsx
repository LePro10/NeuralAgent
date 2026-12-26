// One agent as a row, the same on the phone and on the desktop's Agents page (AgentList.tsx): the
// agent's mark and title, the time, and one line about it (what it asks, what it does now, why it
// failed, what it said). An agent that asks yes or no is answered right here when the whole request
// fits into its row; anything longer or richer (a change, a question, a plan) on its screen.
//
// Rows have no box: everything stands on the list's one left edge. A row's state is the library's
// status symbol, in the same column on every row (the sidebar's vocabulary); the only filled thing
// is the button that answers.
//
// The row's menu: right click or touch and hold, Shift+F10; a swipe on touch; a button on hover
// with a mouse.
import type { CvPrompt, Session } from "@neuralagent/protocol";
import { haptic } from "@neuralagent/ui";
import { AgentStatusSymbol, Button, EllipsisIcon, Menu, SwipeActions, useContextMenu, type MenuEntry, type SwipeAction } from "fluid-goo";
import { useEffect, useMemo, useState } from "react";
import { humanError } from "../../lib/agentReason";
import { agentSays, shortAgo } from "../../lib/agentui";
import { sessionStateOf } from "../../lib/status";
import { useClient, useDaemon } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { rowMark } from "../desktop/attention";
import { AskRoom } from "../ask/AskRoom";
import { Exact } from "../ask/Exact";
import { identityOf } from "../ask/identity";
import { useAskGuard } from "../ask/useAskGuard";
import { act, guarded, serverActions } from "../claude/actions";
import { refused } from "../claude/useChatSession";
import { useBackCloses } from "../phone/overlay";
import { promptQuestion, quickAnswer, type QuickAnswer } from "../phone/quickAnswer";
import { saidLine, workingLine } from "./said";

export interface AgentRowProps {
  s: Session;
  /** The project's name, left out where the list is one project's. */
  project?: string;
  /** Its number when another agent of the project has the same name. */
  nth?: number;
  now: number;
  /** A finger: swipe for Stop and Close. A mouse: the menu button on hover. */
  touch: boolean;
  /** Follow this agent's menu live (each is a conversation subscription). */
  live: boolean;
  menu: MenuEntry[];
  swipe: SwipeAction[];
  onOpen: () => void;
}

const MARK_LABEL = { needs: "Needs you", failed: "Failed", working: "Working", done: "Done" };

export function AgentRow({ s, project, nth, now, touch, live, menu, swipe, onOpen }: AgentRowProps) {
  const profile = useDaemon((c) => c.state?.profiles.find((p) => p.id === s.profile_id));
  const notices = useDaemon((c) => c.state?.orchestrator?.messages);
  const { getTriggerProps, menu: popup, open: popped, close } = useContextMenu<Session>({ items: menu, "aria-label": `More for ${s.title}` });
  // Android's Back closes the menu first.
  useBackCloses(popped, close);
  const state = sessionStateOf(s.status, s.alive);
  const working = state === "working" || state === "starting";
  const waiting = state === "waiting";
  const failed = state === "error";
  // Only a working agent shows its screen's last line; at rest that is shell and CLI furniture.
  // And what a waiting one was asked earlier is not its question.
  const said = saidLine(s, agentSays({ ...s, last_line: undefined, prompt: state === "waiting" ? undefined : s.prompt }, notices));
  const line = waiting ? "" : failed ? humanError(said || saidLine(s, s.last_line ?? "")).text : working ? workingLine(s) : said;
  const word = state === "ended" ? "Ended" : "";
  // The sidebar's own vocabulary (attention.ts): needs, failed, working, done and not looked at.
  const mark = rowMark([s], !s.alive);

  const body = (
    <div className="na-agent-row__body">
      {/* The menu's presses are the head's alone: an answer button must not take part in them. */}
      <div className="na-agent-row__head" {...getTriggerProps(s)}>
        {/* The button covers the row (agents.css); the answers stand above it. */}
        <button type="button" className="na-agent-row__open" onClick={onOpen}>
          {profile && <AgentLogo profile={profile} size={16} tone="mono" />}
          <span className="na-agent-row__title">
            {s.title}
            {nth && <span className="na-agent-row__nth"> {nth}</span>}
          </span>
        </button>
        <span className="na-agent-row__time">{shortAgo(s.status_since, now)}</span>
        {/* With a mouse the menu button lies in the time's own cell, so nothing can cover it. */}
        {!touch && (
          <div className="na-agent-row__more" onPointerDown={(e) => e.stopPropagation()}>
            <Menu aria-label={`More for ${s.title}`} placement="bottom-end" items={menu} trigger={<Button size="sm" variant="ghost" aria-label={`More for ${s.title}`} leadingIcon={<EllipsisIcon />} />} />
          </div>
        )}
        {/* One place for the state on every row: the last column of the title's line. */}
        <span className="na-agent-row__mark">{mark && <AgentStatusSymbol status={mark} size="small" label={MARK_LABEL[mark]} />}</span>
        {(project || word || line) && (
          <p className="na-agent-row__line">
            {[project, word, line].filter(Boolean).flatMap((x, i) => (i ? [" · ", x] : [x]))}
          </p>
        )}
      </div>
      {waiting && <Ask s={s} said={said} live={live && profile?.engine === "claude"} touch={touch} onOpen={onOpen} />}
    </div>
  );

  return (
    <li className="na-agent-row" data-state={state}>
      {touch ? (
        <SwipeActions trailing={swipe} fullSwipe={false}>
          {body}
        </SwipeActions>
      ) : (
        body
      )}
      {popup}
    </li>
  );
}

/** The CLI's menu of one agent, live (only the menu; the transcript is not kept). `live`: the daemon plays answers itself. */
function usePrompt(sid: string, on: boolean): { prompt: CvPrompt | null | undefined; live: boolean } {
  const client = useClient();
  const [prompt, setPrompt] = useState<CvPrompt | null | undefined>(undefined);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!on) return setPrompt(undefined);
    return client.attachCv(sid, {
      reset: (r) => (setPrompt(r.prompt ?? null), setLive(serverActions(r.meta))),
      event: (ev) => {
        if (ev.k === "prompt") setPrompt(ev.prompt ?? null);
      },
    });
  }, [client, sid, on]);
  return useMemo(() => ({ prompt, live }), [prompt, live]);
}

/**
 * Under a waiting agent: what it asks, and Allow / Deny when that is a plain yes or no that stands
 * here whole. Anything else (a longer command, a change, options, a plan) is answered on the
 * agent's screen. The same rules as the card in the chat: `useAskGuard`, and an answer names the
 * request it is for.
 */
function Ask({ s, said, live, touch, onOpen }: { s: Session; said: string; live: boolean; touch: boolean; onOpen: () => void }) {
  const client = useClient();
  const { prompt, live: plays } = usePrompt(s.id, live);
  const guard = guarded(client);
  const [sent, setSent] = useState<string | null>(null);
  const quick = useMemo(() => quickAnswer(prompt), [prompt]);
  const id = useMemo(() => (prompt ? identityOf(prompt, guard).key : null), [prompt, guard]);
  const question = (prompt && promptQuestion(prompt)) || said;
  // Nothing is asked any more: what comes next is a new question, even with the same words.
  useEffect(() => {
    if (prompt === null) setSent(null);
  }, [prompt]);
  const choose = (n: string) => {
    haptic("select");
    setSent(id);
    const action = { k: "answer" as const, n, ...(prompt?.id ? { prompt_id: prompt.id } : {}) };
    act(client, s.id, plays, action, [{ write: n }]).catch((e: unknown) => (setSent(null), refused(e)));
  };
  return (
    <div className="na-ask">
      {sent !== null && sent === id ? (
        <>
          {question && <p className="na-ask__text">{question}</p>}
          <p className="na-ask__sent" role="status">
            Sent
          </p>
        </>
      ) : quick ? (
        <Quick key={id} quick={quick} size={touch ? undefined : "sm"} choose={choose} />
      ) : (
        <>
          {question && <p className="na-ask__text">{question}</p>}
          <div className="na-ask__actions" onPointerDown={(e) => e.stopPropagation()}>
            {/* It only opens the agent, as a tap on the row does: Allow is the one that acts. */}
            <Button variant="soft" size={touch ? undefined : "sm"} onClick={onOpen}>
              Answer
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** One request, whole, and its yes and no. Keyed by the request: another one starts anew. */
function Quick({ quick, size, choose }: { quick: QuickAnswer; size?: "sm"; choose: (n: string) => void }) {
  const guard = useAskGuard({});
  return (
    <div className="na-ask__quick" {...guard.props}>
      {quick.title && <p className="na-ask__text">{quick.title}</p>}
      <p className="na-ask__text na-ask__what">
        <Exact text={quick.what} code={quick.code} />
      </p>
      {quick.note && <p className="na-ask__note">{quick.note}</p>}
      {/* The buttons answer; they must not start the row's swipe or its menu. */}
      <div className="na-ask__actions" data-ask-actions onPointerDown={(e) => e.stopPropagation()}>
        <Button variant="primary" size={size} onClick={() => choose(quick.allow)}>
          Allow
        </Button>
        {quick.deny && (
          <Button variant="soft" size={size} onClick={() => choose(quick.deny!)}>
            Deny
          </Button>
        )}
      </div>
      <AskRoom guard={guard} size={size} />
    </div>
  );
}
