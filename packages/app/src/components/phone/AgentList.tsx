// Phones: agents as a list (the Agents tab and a project's page), sorted by what they need from
// you: "Needs you", "Working", "Finished". Fluid Goo's SessionList draws the rows (title, time,
// the one status mark, a line of what the agent said) and the swipe actions. An agent that asks
// yes or no is answered right in its row.
import type { CvPrompt, Session } from "@neuralagent/protocol";
import { haptic, toast } from "@neuralagent/ui";
import { ArrowClockwiseIcon, Button, Dialog, SessionList, StopFillIcon, TrashIcon, type MenuEntry, type SessionListItem, type SessionListSection } from "fluid-goo";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { humanError, isNoiseLine } from "../../lib/agentReason";
import { agentSays, shortAgo, useNow } from "../../lib/agentui";
import type { Inbox, InboxItem } from "../../lib/inbox";
import { useOpenAgent } from "../../lib/openAgent";
import { sessionStateOf } from "../../lib/status";
import { useClient, useDaemon } from "../../lib/store";
import { useBackCloses } from "./overlay";
import { promptQuestion, quickAnswer } from "./quickAnswer";

/** How many waiting rows may follow their CLI's menu live (each is a conversation subscription). */
const LIVE_ANSWERS = 4;

/** What the agent said, when that says more than the row already does (not a hook's name, not its own title again). */
export function saidLine(s: Session, said: string): string {
  const q = said.trim();
  // A hook's bare name ("PermissionRequest") is the protocol talking, not the agent.
  if (!q || isNoiseLine(q) || /^[A-Z][a-z]+(?:[A-Z][a-z]+)+$/.test(q)) return "";
  const a = q.toLowerCase();
  const b = s.title.trim().toLowerCase();
  return a.startsWith(b) || b.startsWith(a) ? "" : q;
}

export function AgentList({ inbox, showProject = true, label }: { inbox: Inbox; showProject?: boolean; label: string }) {
  const client = useClient();
  const profiles = useDaemon((c) => c.state?.profiles);
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const notices = useDaemon((c) => c.state?.orchestrator?.messages);
  const openAgent = useOpenAgent();
  const now = useNow(15000);
  const [closing, setClosing] = useState<Session | null>(null);
  useBackCloses(closing !== null, () => setClosing(null));
  const fail = (e: unknown) => void toast((e as Error).message, { tone: "danger" });
  const { list, quiet } = useSwipeTap();

  const all = useMemo(() => [...inbox.needs, ...inbox.working, ...inbox.done], [inbox]);
  const byId = useMemo(() => new Map(all.map((i) => [i.id, i.s])), [all]);

  let live = 0;
  const row = (i: InboxItem): SessionListItem => {
    const s = i.s;
    const said = saidLine(s, agentSays(s, notices));
    const waiting = s.alive && s.status === "waiting";
    const claude = profiles?.find((p) => p.id === s.profile_id)?.engine === "claude";
    let preview: ReactNode = said || undefined;
    if (waiting) preview = <Ask s={s} said={said} live={claude && live++ < LIVE_ANSWERS} />;
    else if (s.status === "error") preview = humanError(said || saidLine(s, s.last_line ?? "")).text;
    return {
      id: s.id,
      title: s.title,
      folder: showProject ? workspaces?.find((w) => w.id === s.workspace_id)?.name : undefined,
      status: sessionStateOf(s.status, s.alive),
      updatedAt: s.status_since,
      preview,
    };
  };

  const sections: SessionListSection[] = [
    // The tour points at the first agent that waits.
    { label: <span data-tour="needs-you">Needs you</span>, ids: inbox.needs.map((i) => i.id) },
    { label: "Working", ids: inbox.working.map((i) => i.id) },
    { label: "Finished", ids: inbox.done.map((i) => i.id) },
  ].filter((s) => s.ids.length);

  const actions = (item: SessionListItem): MenuEntry[] => {
    const s = byId.get(item.id);
    if (!s) return [];
    return [
      s.alive
        ? { label: "Stop", icon: <StopFillIcon />, onSelect: () => void client.req({ m: "session_stop", p: { id: s.id } }).catch(fail) }
        : { label: "Restart", icon: <ArrowClockwiseIcon />, onSelect: () => void client.req({ m: "session_restart", p: { id: s.id } }).catch(fail) },
      { label: "Close", icon: <TrashIcon />, danger: true, onSelect: () => setClosing(s) },
    ];
  };

  return (
    <>
      <SessionList
        ref={list}
        className="na-agents"
        aria-label={label}
        sessions={all.map(row)}
        sections={sections}
        value={null}
        onValueChange={(id) => {
          if (!quiet.current) openAgent(id);
        }}
        actions={actions}
        relativeTime={(d) => shortAgo(+d, now)}
      />
      <Dialog
        open={closing !== null}
        onOpenChange={(o) => !o && setClosing(null)}
        size="sm"
        title={`Close “${closing?.title ?? ""}”?`}
        description={closing?.alive ? "The agent stops. Its conversation stays in History." : "Its conversation stays in History."}
        actions={[
          { label: "Cancel" },
          { label: "Close agent", variant: "destructive", onClick: () => (closing ? client.req({ m: "session_close", p: { id: closing.id } }).catch(fail) : undefined) },
        ]}
      />
    </>
  );
}

// fluid-goo gap: SessionList remembers "that was a swipe" until the row's next click (`swiped.current`
// in SessionList.tsx), and a touch swipe fires no click, so the next tap on that row does nothing.
// After a sideways touch drag that no click followed, one click the list does not act on clears it.
function useSwipeTap() {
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
