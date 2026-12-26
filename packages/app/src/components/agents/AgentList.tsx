// Agents in sections ("Needs you", "Working", …), the phone's inbox and project pages and the
// desktop's Agents page: the rows (rows.tsx), what can be done with one, and the two dialogs.
import type { Session } from "@neuralagent/protocol";
import { inOrder, PromptDialog, toast } from "@neuralagent/ui";
import { ArrowClockwiseIcon, ArrowUpForwardSquareIcon, Button, PencilIcon, StopFillIcon, TrashIcon, type MenuEntry, type SwipeAction } from "fluid-goo";
import { Dialog } from "../Dialog";
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useNow } from "../../lib/agentui";
import type { InboxItem } from "../../lib/inbox";
import { useRemembered } from "../../lib/remember";
import { useClient, useDaemon } from "../../lib/store";
import { agentNumbers } from "../desktop/attention";
import { useBackCloses } from "../phone/overlay";
import { useCloseAsk } from "../trees/tree";
import { fold, holdPlaces } from "./board";
import { AgentRow } from "./rows";
import { useSettle } from "./settle";

export interface AgentSection {
  id: "needs" | "failed" | "working" | "finished" | "others";
  label: string;
  items: InboxItem[];
  /** A long one shows its newest rows and "Show 23 more" (board.ts `fold`). */
  folds?: boolean;
}

export function AgentList({ sections, label, showProject = () => true, touch = false, onOpen, note }: {
  sections: AgentSection[];
  label: string;
  /** Name the project on a row. */
  showProject?: (s: Session) => boolean;
  touch?: boolean;
  onOpen: (sid: string) => void;
  /** Stands first while no agent asks ("Nothing needs you right now"). */
  note?: ReactNode;
}) {
  const client = useClient();
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const sessions = useDaemon((c) => c.state?.sessions);
  const numbers = useDaemon((c) => JSON.stringify([...agentNumbers(c.state)]));
  const nth = useMemo(() => new Map(JSON.parse(numbers) as [string, number][]), [numbers]);
  const now = useNow(15000);
  const [closing, setClosing] = useState<Session | null>(null);
  const [renaming, setRenaming] = useState<Session | null>(null);
  const [unfolded, setUnfolded] = useRemembered("agents.unfolded", false);
  useBackCloses(closing !== null, () => setClosing(null));
  useBackCloses(renaming !== null, () => setRenaming(null));
  const fail = (e: unknown) => void toast((e as Error).message, { tone: "danger" });
  const req = (m: "session_stop" | "session_restart", id: string) => () => void client.req({ m, p: { id } }).catch(fail);

  const askClose = useCloseAsk();
  const askToClose = (s: Session) => void askClose(s, () => client.req({ m: "session_close", p: { id: s.id } }).catch(() => {}), () => setClosing(s));

  const menu = (s: Session): MenuEntry[] => [
    { label: "Open", icon: <ArrowUpForwardSquareIcon />, onSelect: () => onOpen(s.id) },
    { label: "Rename…", icon: <PencilIcon />, onSelect: () => setRenaming(s) },
    { separator: true },
    ...(s.alive ? [{ label: "Stop", icon: <StopFillIcon />, onSelect: req("session_stop", s.id) }] : []),
    { label: "Restart", icon: <ArrowClockwiseIcon />, onSelect: req("session_restart", s.id) },
    { label: "Close…", icon: <TrashIcon />, danger: true, onSelect: () => askToClose(s) },
  ];
  // Closing asks first, so the row does not fold away under the swipe.
  const swipe = (s: Session): SwipeAction[] => [
    { label: "Close", icon: <TrashIcon />, tone: "red", destructive: false, onAction: () => askToClose(s) },
    s.alive ? { label: "Stop", icon: <StopFillIcon />, onAction: req("session_stop", s.id) } : { label: "Restart", icon: <ArrowClockwiseIcon />, onAction: req("session_restart", s.id) },
  ];

  // Arrows walk the rows (Tab does too); Return opens, as on any button.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    const target = e.target as HTMLElement;
    if (!step || !target.classList.contains("na-agent-row__open")) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(".na-agent-row__open")];
    e.preventDefault();
    rows[rows.indexOf(target) + step]?.focus();
  };

  // While the mouse rests on "Needs you" its rows keep their places, the answered ones too.
  const [resting, setResting] = useState(false);
  const places = useRef<string[]>([]);
  const asking = sections.find((sec) => sec.id === "needs")?.items.map((i) => i.id) ?? [];
  places.current = resting ? holdPlaces(places.current, asking).filter((id) => sessions?.[id]) : asking;
  const held = new Set(places.current.filter((id) => !asking.includes(id)));
  if (resting && !places.current.length) setResting(false);

  const list = sections
    .map((sec) => (sec.id === "needs" ? { ...sec, items: places.current.map((id): InboxItem => ({ kind: "agent", id, s: sessions![id]!, since: 0 })) } : { ...sec, items: sec.items.filter((i) => !held.has(i.id)) }))
    .filter((sec) => sec.items.length)
    .map((sec) => ({ ...sec, ...(sec.folds ? fold(sec.items, unfolded) : { shown: sec.items, more: 0 }) }));
  const root = useRef<HTMLDivElement>(null);
  useSettle(root, JSON.stringify(list.map((sec) => [sec.id, sec.shown.map((i) => i.id)])));

  return (
    <div ref={root} className="na-agents" role="group" aria-label={label} onKeyDown={onKeyDown}>
      {places.current.length === 0 && note}
      {list.map((sec) => (
          <section
            key={sec.id}
            className="na-list"
            data-section={sec.id}
            aria-label={list.length > 1 || sec.id !== "others" ? sec.label : label}
            {...(sec.id === "needs" && { onPointerEnter: (e: PointerEvent) => e.pointerType === "mouse" && setResting(true), onPointerLeave: () => setResting(false) })}
          >
            {/* The tour points at the first agent that waits. */}
            {/* (One quiet list and nothing else: "Other" than what? The page's own name says what they are.) */}
            {(list.length > 1 || sec.id !== "others") && (
              <h2 className="na-list__heading" data-tour={sec.id === "needs" ? "needs-you" : undefined}>
                {sec.label}
              </h2>
            )}
            <ul className="na-list__rows">
              {sec.shown.map(({ s }) => (
                <AgentRow
                  key={s.id}
                  s={s}
                  project={showProject(s) ? workspaces?.find((w) => w.id === s.workspace_id)?.name : undefined}
                  nth={nth.get(s.id)}
                  now={now}
                  touch={touch}
                  held={held.has(s.id)}
                  menu={menu(s)}
                  swipe={swipe(s)}
                  onOpen={() => onOpen(s.id)}
                />
              ))}
            </ul>
            {sec.folds && (sec.more > 0 || unfolded) && (
              <Button size="sm" variant="plain" className="na-list__more" onClick={() => setUnfolded(!unfolded)}>
                {unfolded ? "Show fewer" : `Show ${sec.more} more`}
              </Button>
            )}
          </section>
        ))}
      <Dialog
        open={closing !== null}
        onOpenChange={(o) => !o && setClosing(null)}
        size="sm"
        title={`Close “${closing?.title ?? ""}”?`}
        description={closing?.alive ? "The agent stops and leaves the list." : "It leaves the list."}
        actions={inOrder(
          { label: "Close agent", variant: "destructive", onClick: () => (closing ? client.req({ m: "session_close", p: { id: closing.id } }).catch(fail) : undefined) },
          { label: "Cancel" },
        )}
      />
      <PromptDialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
        title="Rename agent"
        label="Name"
        defaultValue={renaming?.title ?? ""}
        confirmLabel="Rename"
        onSubmit={(title) => (renaming && title !== renaming.title ? client.req({ m: "session_rename", p: { id: renaming.id, title } }) : undefined)}
      />
    </div>
  );
}
