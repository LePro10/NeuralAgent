// One agent as a row, the same on the phone and on the desktop's Agents page (AgentList.tsx): the
// agent's mark and title, the time, and one line about it (what it asks, what it does now, why it
// failed, what it said). An agent that asks yes or no is answered right under its question;
// anything richer (a question with options, a plan) is answered on its screen.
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
import { useEffect, useState } from "react";
import { humanError } from "../../lib/agentReason";
import { agentSays, shortAgo } from "../../lib/agentui";
import { sessionStateOf } from "../../lib/status";
import { useClient, useDaemon } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { rowMark } from "../desktop/attention";
import { useBackCloses } from "../phone/overlay";
import { promptQuestion, quickAnswer } from "../phone/quickAnswer";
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
          {profile && <AgentLogo profile={profile} size={16} />}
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

/** The CLI's menu of one agent, live (only the menu; the transcript is not kept). */
function usePrompt(sid: string, on: boolean): CvPrompt | null | undefined {
  const client = useClient();
  const [prompt, setPrompt] = useState<CvPrompt | null | undefined>(undefined);
  useEffect(() => {
    if (!on) return setPrompt(undefined);
    return client.attachCv(sid, {
      reset: (r) => setPrompt(r.prompt ?? null),
      event: (ev) => {
        if (ev.k === "prompt") setPrompt(ev.prompt ?? null);
      },
    });
  }, [client, sid, on]);
  return prompt;
}

/**
 * Under a waiting agent: what it asks, and Allow / Deny when the question is a plain yes or no.
 * Anything else (several options, a plan, free text) is answered on the agent's screen.
 */
function Ask({ s, said, live, touch, onOpen }: { s: Session; said: string; live: boolean; touch: boolean; onOpen: () => void }) {
  const size = touch ? undefined : "sm";
  const client = useClient();
  const prompt = usePrompt(s.id, live);
  const [sent, setSent] = useState(false);
  const quick = quickAnswer(prompt);
  const question = (prompt && promptQuestion(prompt)) || said;
  const choose = (n: string) => {
    haptic("select");
    setSent(true);
    client.write(s.id, n);
  };
  // A new question after the answer: ask again. By its words, not by the object: the same menu
  // sent once more must not bring the buttons back (a second tap would answer the next question).
  const asked = prompt ? `${prompt.title}\n${prompt.options.map((o) => o.label).join("\n")}` : "";
  useEffect(() => setSent(false), [asked]);
  return (
    <div className="na-ask">
      {question && <p className="na-ask__text">{question}</p>}
      {sent ? (
        <p className="na-ask__sent" role="status">
          Sent
        </p>
      ) : (
        // The buttons answer; they must not start the row's swipe or its menu.
        <div className="na-ask__actions" onPointerDown={(e) => e.stopPropagation()}>
          {quick ? (
            <>
              <Button variant="primary" size={size} onClick={() => choose(quick.allow)}>
                Allow
              </Button>
              {quick.deny && (
                <Button variant="soft" size={size} onClick={() => choose(quick.deny!)}>
                  Deny
                </Button>
              )}
            </>
          ) : (
            // It only opens the agent, as a tap on the row does: Allow is the one that acts.
            <Button variant="soft" size={size} onClick={onOpen}>
              Answer
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
