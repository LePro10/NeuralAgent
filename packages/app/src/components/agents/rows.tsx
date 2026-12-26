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
import { AllowDeny, haptic, useYesFirst } from "@neuralagent/ui";
import { AgentStatusSymbol, Button, EllipsisIcon, Menu, SwipeActions, useContextMenu, type MenuEntry, type SwipeAction } from "fluid-goo";
import { useEffect, useId, useLayoutEffect, useMemo, useState } from "react";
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
  /** It asked, and stands there until the mouse has left (board.ts `holdPlaces`). */
  held?: boolean;
  menu: MenuEntry[];
  swipe: SwipeAction[];
  onOpen: () => void;
}

const MARK_LABEL = { needs: "Needs you", failed: "Failed", working: "Working", done: "Done" };

export function AgentRow({ s, project, nth, now, touch, held, menu, swipe, onOpen }: AgentRowProps) {
  const profile = useDaemon((c) => c.state?.profiles.find((p) => p.id === s.profile_id));
  const notices = useDaemon((c) => c.state?.orchestrator?.messages);
  const { getTriggerProps, menu: popup, open: popped, close } = useContextMenu<Session>({ items: menu, "aria-label": `More for ${s.title}` });
  // Android's Back closes the menu first.
  useBackCloses(popped, close);
  const state = sessionStateOf(s.status, s.alive);
  const working = state === "working" || state === "starting";
  const waiting = state === "waiting";
  const failed = state === "error";
  /** It asks, or its answered question still stands there. */
  const asks = waiting || !!held;
  // Only a working agent shows its screen's last line; at rest that is shell and CLI furniture.
  const said = saidLine(s, agentSays({ ...s, last_line: undefined }, notices));
  const line = asks ? "" : failed ? humanError(said || saidLine(s, s.last_line ?? "")).text : working ? workingLine(s) : said;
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
      {asks && <Ask s={s} said={said} live={s.alive && waiting && profile?.engine === "claude"} waiting={waiting} touch={touch} onOpen={onOpen} />}
    </div>
  );

  return (
    <li className="na-agent-row" data-agent={s.id} data-state={state} data-asks={asks || undefined}>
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

/** In sight, or a short way from it. */
function useNear(el: HTMLElement | null): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!el) return;
    const io = new IntersectionObserver((es) => setNear(es.at(-1)!.isIntersecting), { rootMargin: "240px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [el]);
  return near;
}

/** What an agent asks, followed live (only its menu; the transcript is not kept). */
interface Asked {
  /** The last request. It stands until the next one, also when it was answered. */
  prompt: CvPrompt | null;
  /** The menu is known: until then nobody can say what is asked. */
  known: boolean;
  /** The CLI does not ask it any more. */
  over: boolean;
  /** Counts the requests: the same words asked again are another one. */
  n: number;
}
const NOTHING: Asked = { prompt: null, known: false, over: false, n: 0 };

/** `live`: the daemon plays answers itself. */
function useAsked(sid: string, on: boolean): { asked: Asked; live: boolean } {
  const client = useClient();
  const [asked, setAsked] = useState(NOTHING);
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!on) return;
    const take = (p: CvPrompt | null) =>
      setAsked((a) => {
        if (!p) return { ...a, known: true, over: a.prompt !== null };
        const key = (x: CvPrompt) => identityOf(x, guarded(client)).key;
        const same = a.prompt && !a.over && key(a.prompt) === key(p);
        return { prompt: p, known: true, over: false, n: same ? a.n : a.n + 1 };
      });
    return client.attachCv(sid, {
      reset: (r) => (take(r.prompt ?? null), setLive(serverActions(r.meta))),
      event: (ev) => {
        if (ev.k === "prompt") take(ev.prompt ?? null);
      },
    });
  }, [client, sid, on]);
  return { asked, live };
}

/** How high each agent's last question stood, and since when it waited: coming back to the page, its row has that room at once. */
const rooms = new Map<string, { since: number; high: number }>();

/**
 * Under a waiting agent: what it asks, and Allow / Deny when that is a plain yes or no that stands
 * here whole. Anything else (a longer command, a change, options, a plan) is answered on the
 * agent's screen. The same rules as the card in the chat: `useAskGuard`, and an answer names the
 * request it is for. Answered, the request stays as it is and "Sent" stands where the buttons were,
 * until the agent asks something else or the row goes: nothing below it moves under the pointer.
 */
function Ask({ s, said, live, waiting, touch, onOpen }: { s: Session; said: string; live: boolean; waiting: boolean; touch: boolean; onOpen: () => void }) {
  const client = useClient();
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const near = useNear(box);
  // The menu of a row in sight is followed live (each is a conversation subscription); one further down keeps its room.
  const { asked, live: plays } = useAsked(s.id, live && near);
  const { prompt, n } = asked;
  /** The request that was answered here. */
  const [sent, setSent] = useState(0);
  const quick = useMemo(() => quickAnswer(prompt), [prompt]);
  const question = (prompt && promptQuestion(prompt)) || said || "Needs your answer";
  const size = touch ? undefined : "sm";
  const since = s.status_since;
  const room = rooms.get(s.id);
  const whole = !live || asked.known;
  useLayoutEffect(() => {
    if (!whole || !box) return;
    return () => void rooms.set(s.id, { since, high: box.offsetHeight });
  }, [whole, box, s.id, since]);
  const choose = (a: string) => {
    haptic("select");
    setSent(n);
    // The button goes: the keyboard, if it was on it, stays with the row.
    if (box?.contains(document.activeElement)) box.closest("[data-agent]")?.querySelector<HTMLElement>(".na-agent-row__open")?.focus({ preventScroll: true });
    const action = { k: "answer" as const, n: a, ...(prompt?.id ? { prompt_id: prompt.id } : {}) };
    act(client, s.id, plays, action, [{ write: a }]).catch((e: unknown) => (setSent(0), refused(e)));
  };
  const done = n > 0 && sent === n ? "Sent" : asked.over || !waiting ? "Answered" : null;
  const answer = (
    <div className="na-ask__actions" onPointerDown={(e) => e.stopPropagation()}>
      {/* It only opens the agent, as a tap on the row does: Allow is the one that acts. */}
      <Button variant="soft" size={size} onClick={onOpen}>
        Answer
      </Button>
    </div>
  );
  // For a moment nobody knows the whole request: the row keeps the room of the usual one. When that takes long (a
  // slow connection), what the computer said about it and the way to the agent stand in it (agents.css).
  if (!whole)
    return (
      <div ref={setBox} className="na-ask na-ask--coming" style={{ minHeight: room?.since === since ? room.high : undefined }}>
        <p className="na-ask__text">{question}</p>
        {answer}
      </div>
    );
  return (
    <div ref={setBox} className="na-ask">
      {quick ? (
        done ? (
          <div className="na-ask__quick">
            <Request quick={quick} />
            <Done word={done} quick={quick} size={size} />
          </div>
        ) : (
          <Quick key={n} quick={quick} agent={s.title} size={size} choose={choose} />
        )
      ) : (
        <div className="na-ask__quick na-ask__quick--words">
          {question && <p className="na-ask__text">{question}</p>}
          {done ? (
            <Done word={done} size={size} />
          ) : (
            answer
          )}
        </div>
      )}
    </div>
  );
}

/** As high and as wide as the buttons it stands for: the request beside it keeps its lines. */
const Done = ({ word, quick, size }: { word: string; quick?: QuickAnswer; size?: "sm" }) => (
  <div className="na-ask__sent">
    <p role="status">{word}</p>
    <div className="na-ask__actions" aria-hidden inert>
      {(!quick || quick.deny) && (
        <Button variant="soft" size={size}>
          {quick ? "Deny" : "Answer"}
        </Button>
      )}
      {quick && (
        <Button variant="primary" size={size}>
          Allow
        </Button>
      )}
    </div>
  </div>
);

/** `id`: of the words that say what it is, for a screen reader on the answers. */
const Request = ({ quick, id }: { quick: QuickAnswer; id?: string }) => (
  <>
    {quick.title && <p id={id && `${id}-title`} className="na-ask__text">{quick.title}</p>}
    <p id={id} className="na-ask__text na-ask__what">
      <Exact text={quick.what} code={quick.code} />
    </p>
    {quick.note && <p className="na-ask__note">{quick.note}</p>}
  </>
);

/** One request, whole, and its yes and no. Keyed by the request: another one starts anew. */
function Quick({ quick, agent, size, choose }: { quick: QuickAnswer; agent: string; size?: "sm"; choose: (n: string) => void }) {
  const guard = useAskGuard({});
  const what = useId();
  const row = useYesFirst<HTMLDivElement>();
  return (
    <div className="na-ask__quick" role="group" aria-label={`${agent} asks`} aria-describedby={`${what}-title ${what}`} {...guard.props}>
      <Request quick={quick} id={what} />
      {/* The buttons answer; they must not start the row's swipe or its menu. In the chat's order. */}
      <div ref={row} className="na-ask__actions" data-ask-actions onPointerDown={(e) => e.stopPropagation()}>
        <AllowDeny size={size} onAllow={() => choose(quick.allow)} onDeny={quick.deny ? () => choose(quick.deny!) : undefined} />
      </div>
      <AskRoom guard={guard} size={size} />
    </div>
  );
}
