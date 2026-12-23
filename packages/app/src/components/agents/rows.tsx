// Agents as rows of Fluid Goo's SessionList, the same on the phone (phone/AgentList.tsx) and on the
// desktop's Agents page (AgentsDashboard.tsx): the agent's mark and title, project, time, the one
// status mark, and a line of what the agent said. An agent that asks yes or no is answered right in
// its row; anything richer (a question with options, a plan) opens its screen.
//
// A row wears the AI light of its agent's pane, so the list tells at a glance who works and who
// needs you, and stays calm with many rows lit (agents.css): a faint, still spectrum while it
// works, orange while it waits for you, a steady red while it has failed (off when the AI light is
// off in Settings → Appearance). A finished agent you have not looked at yet is "unread" (the
// list's blue dot and bold title).
import type { CvPrompt, Session } from "@neuralagent/protocol";
import { AllowDeny, haptic, toast, useAiLight } from "@neuralagent/ui";
import { IntelligenceLight, type IntelligenceTone, type SessionListItem, type SessionState } from "fluid-goo";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { humanError } from "../../lib/agentReason";
import { agentSays } from "../../lib/agentui";
import type { InboxItem } from "../../lib/inbox";
import { sessionStateOf } from "../../lib/status";
import { Steady } from "../../lib/steady";
import { useClient, useDaemon } from "../../lib/store";
import { AgentLogo } from "../AgentLogo";
import { promptQuestion, quickAnswer } from "../phone/quickAnswer";
import { saidLine } from "./said";

/** How many waiting rows may follow their CLI's menu live (each is a conversation subscription). */
const LIVE_ANSWERS = 4;

/**
 * The rows for some agents. `showProject` names the project under the title (left out where the
 * list is one project's). One call per list: it counts the live answers.
 */
export function useAgentRows(showProject: (s: Session) => boolean): (items: InboxItem[]) => SessionListItem[] {
  const profiles = useDaemon((c) => c.state?.profiles);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const notices = useDaemon((c) => c.state?.orchestrator?.messages);
  return (items) => {
    let live = 0;
    return items.map(({ s }) => {
      const said = saidLine(s, agentSays(s, notices));
      const waiting = s.alive && s.status === "waiting";
      const profile = profiles?.find((p) => p.id === s.profile_id);
      const claude = profile?.engine === "claude";
      const status = sessionStateOf(s.status, s.alive);
      let preview: ReactNode = said || undefined;
      // A Claude agent's menu comes live (its question, Allow / Deny); others say what they said.
      if (waiting && (said || claude)) preview = <Ask s={s} said={said} live={claude && live++ < LIVE_ANSWERS} />;
      else if (s.status === "error") preview = humanError(said || saidLine(s, s.last_line ?? "")).text;
      return {
        id: s.id,
        title: (
          <>
            <RowLight status={status} />
            {profile && <AgentLogo profile={profile} size={15} className="na-row__logo" />}
            {s.title}
          </>
        ),
        folder: showProject(s) ? workspaces?.find((w) => w.id === s.workspace_id)?.name : undefined,
        status,
        updatedAt: s.status_since,
        // Finished and not looked at yet (D97): the list's own "something new here".
        unread: s.alive && s.status === "done",
        preview,
      };
    });
  };
}

/**
 * The AI light on an agent's row: Fluid Goo's IntelligenceLight on the row's edge, as on its pane.
 * fluid-goo gap: a SessionList item has no slot on the row itself, so this sits in the title (a
 * hidden anchor) and puts the light into the row element (the light reads its host's corners; the
 * row clips it). It glows up in place: a list that comes into view must not pour ten lights at once.
 * Unlike a pane's light (one red pulse, then off), a failed row stays lit: the list is where you
 * look for what went wrong.
 */
const ROW_TONE: Partial<Record<SessionState, IntelligenceTone>> = { working: "run", waiting: "attention", error: "error" };

function RowLight({ status }: { status: SessionState }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  // The row element can only be found once it is in the document (and a row that moves to another
  // section may be a new element): looked up after every render; an unchanged host does not re-render.
  useLayoutEffect(() => setHost(anchor.current?.closest<HTMLElement>(".fg-session-list__row") ?? null));
  const settings = useAiLight();
  const tone = ROW_TONE[status];
  // "Only alerts": a row that simply works stays dark, as its pane does.
  const on = !!tone && (settings.window === "always" || (settings.window === "alerts" && tone !== "run"));
  return (
    <>
      <span ref={anchor} hidden />
      {host && createPortal(<IntelligenceLight active={on} variant="edge" tone={tone ?? "run"} palette={settings.palette} entrance="glow" className="na-row__light" />, host)}
    </>
  );
}

// fluid-goo gap: SessionList remembers "that was a swipe" until the row's next click (`swiped.current`
// in SessionList.tsx), and a touch swipe fires no click, so the next tap on that row does nothing.
// After a sideways touch drag that no click followed, one click the list does not act on clears it.
export function useSwipeTap() {
  const list = useRef<HTMLDivElement>(null);
  const quiet = useRef(false);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let drag: { x: number; y: number; row: HTMLElement; side: boolean | null } | null = null;
    let clicked = false;
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      const row = t.closest<HTMLElement>(".fg-session-list__row");
      // The answer buttons keep their touches to themselves: the row never sees those.
      drag = row && e.pointerType !== "mouse" && !t.closest(".na-ask__actions") ? { x: e.clientX, y: e.clientY, row, side: null } : null;
    };
    // The same axis lock as the list's own: decided once, after 8 px.
    const move = (e: PointerEvent) => {
      if (!drag || drag.side !== null) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.hypot(dx, dy) >= 8) drag.side = Math.abs(dx) > Math.abs(dy);
    };
    const up = () => {
      const d = drag;
      drag = null;
      if (!d?.side) return;
      clicked = false;
      setTimeout(() => {
        if (clicked || !d.row.isConnected) return;
        quiet.current = true;
        d.row.click();
        quiet.current = false;
      });
    };
    const click = () => void (clicked = true);
    const on = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up], ["click", click]] as const;
    for (const [name, fn] of on) el.addEventListener(name, fn as EventListener, true);
    return () => {
      for (const [name, fn] of on) el.removeEventListener(name, fn as EventListener, true);
    };
  }, []);
  return { list, quiet };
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
 * Whether a press on the answer buttons may say yes (lib/steady.ts): it counts for the question that stood
 * there when the finger came down. Without a press (keyboard, screen reader) for the one that stands there now.
 */
function useSteady(question: string) {
  const box = useRef<HTMLDivElement>(null);
  const steady = useRef(new Steady());
  const pressed = useRef<{ question: string; ok: boolean } | null>(null);
  const scrolledAt = useRef(-Infinity);
  const look = () => {
    const r = document.hidden ? undefined : box.current?.getBoundingClientRect();
    const now = performance.now();
    steady.current.look(r?.width ? { x: r.left, y: r.top } : null, question, now, now - scrolledAt.current < 200);
    return steady.current.ready(now);
  };
  useEffect(() => {
    if (!question) return;
    const scrolled = () => void (scrolledAt.current = performance.now());
    look();
    const timer = setInterval(look, 60);
    addEventListener("scroll", scrolled, { capture: true, passive: true });
    return () => {
      clearInterval(timer);
      removeEventListener("scroll", scrolled, { capture: true });
      steady.current = new Steady();
    };
  }, [question]);
  return {
    box,
    press: () => void (pressed.current = { question, ok: look() }),
    yes: () => {
      const p = pressed.current;
      pressed.current = null;
      return p ? p.ok && p.question === question : look();
    },
  };
}

/**
 * Under a waiting agent: what it asks, and Allow / Deny when the question is a plain yes or no.
 * Anything else (several options, a plan, free text) is answered on the agent's screen: the row
 * opens it.
 *
 * The menu comes a moment after the row. Its place is kept from the start and stays the same height
 * whatever follows (buttons, "Sent", "Open to answer"), so the rows below never move under a finger.
 */
function Ask({ s, said, live }: { s: Session; said: string; live: boolean }) {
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
  // The menu going away is the answer arriving: "Sent" stays until the next question.
  useEffect(() => {
    if (asked) setSent(false);
  }, [asked]);
  const steady = useSteady(quick && !sent ? `${prompt?.id ?? ""}\n${asked}` : "");
  const allow = (n: string) => (steady.yes() ? choose(n) : void toast("This just moved. Nothing was sent. Tap again."));
  if (!live) return question ? <div className="na-ask"><p className="na-ask__text">{question}</p></div> : null;
  if (quick && !sent)
    return (
      <div className="na-ask">
        <p className="na-ask__text">{question || " "}</p>
        {/* The buttons answer; they must not open the row or start its swipe. */}
        <div
          ref={steady.box}
          className="na-ask__actions"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => {
            e.stopPropagation();
            steady.press();
          }}
        >
          <AllowDeny onAllow={() => allow(quick.allow)} onDeny={quick.deny ? () => choose(quick.deny!) : undefined} />
        </div>
      </div>
    );
  return (
    <div className="na-ask">
      {/* What the agent said last stays on one line: the question that replaces it is one line too. */}
      <p className={prompt ? "na-ask__text" : "na-ask__text na-ask__text--wait"}>{question || " "}</p>
      <div className="na-ask__place">
        {/* Unseen and unreachable: they only give the place its height. */}
        <div className="na-ask__actions" aria-hidden="true">
          <AllowDeny onAllow={() => {}} />
        </div>
        <p className="na-ask__note" role="status">
          {sent ? "Sent" : prompt === undefined ? "" : "Open to answer"}
        </p>
      </div>
    </div>
  );
}
