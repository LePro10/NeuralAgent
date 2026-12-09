// Agents as rows of Fluid Goo's SessionList, the same on the phone (phone/AgentList.tsx) and on the
// desktop's Agents page (AgentsDashboard.tsx): title, project, time, the one status mark, and a line
// of what the agent said. An agent that asks yes or no is answered right in its row; anything
// richer (a question with options, a plan) opens its screen.
import type { CvPrompt, Session } from "@neuralagent/protocol";
import { haptic } from "@neuralagent/ui";
import { Button, type SessionListItem } from "fluid-goo";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { humanError } from "../../lib/agentReason";
import { agentSays } from "../../lib/agentui";
import type { InboxItem } from "../../lib/inbox";
import { sessionStateOf } from "../../lib/status";
import { useClient, useDaemon } from "../../lib/store";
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
      const claude = profiles?.find((p) => p.id === s.profile_id)?.engine === "claude";
      let preview: ReactNode = said || undefined;
      // A Claude agent's menu comes live (its question, Allow / Deny); others say what they said.
      if (waiting && (said || claude)) preview = <Ask s={s} said={said} live={claude && live++ < LIVE_ANSWERS} />;
      else if (s.status === "error") preview = humanError(said || saidLine(s, s.last_line ?? "")).text;
      return {
        id: s.id,
        title: s.title,
        folder: showProject(s) ? workspaces?.find((w) => w.id === s.workspace_id)?.name : undefined,
        status: sessionStateOf(s.status, s.alive),
        updatedAt: s.status_since,
        preview,
      };
    });
  };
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
 * Under a waiting agent: what it asks, and Allow / Deny when the question is a plain yes or no.
 * Anything else (several options, a plan, free text) is answered on the agent's screen: the row
 * opens it.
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
  useEffect(() => setSent(false), [asked]);
  if (!question && !quick && !sent) return null;
  return (
    <div className="na-ask">
      {question && <p className="na-ask__text">{question}</p>}
      {sent ? (
        <p className="na-ask__sent" role="status">
          Sent
        </p>
      ) : (
        quick && (
          // The buttons answer; they must not open the row or start its swipe.
          <div className="na-ask__actions" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <Button variant="primary" onClick={() => choose(quick.allow)}>
              Allow
            </Button>
            {quick.deny && (
              <Button variant="soft" onClick={() => choose(quick.deny!)}>
                Deny
              </Button>
            )}
          </div>
        )
      )}
    </div>
  );
}
