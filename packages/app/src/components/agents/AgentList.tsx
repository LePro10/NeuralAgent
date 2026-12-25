// Agents in sections ("Needs you", "Working", …), the phone's inbox and project pages and the
// desktop's Agents page: the rows (rows.tsx), what can be done with one, and the two dialogs.
import type { Session } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { ArrowClockwiseIcon, ArrowUpForwardSquareIcon, Button, Dialog, PencilIcon, PromptDialog, StopFillIcon, TrashIcon, type MenuEntry, type SwipeAction } from "fluid-goo";
import { useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { useNow } from "../../lib/agentui";
import type { InboxItem } from "../../lib/inbox";
import { useClient, useDaemon } from "../../lib/store";
import { agentNumbers } from "../desktop/attention";
import { useBackCloses } from "../phone/overlay";
import { fold } from "./board";
import { AgentRow } from "./rows";

export interface AgentSection {
  id: "needs" | "failed" | "working" | "finished" | "others";
  label: string;
  items: InboxItem[];
  /** A long one shows its newest rows and "Show 23 more" (board.ts `fold`). */
  folds?: boolean;
}

/** How many waiting rows may follow their CLI's menu live (each is a conversation subscription). */
const LIVE_ANSWERS = 4;

export function AgentList({ sections, label, showProject = () => true, touch = false, onOpen, note }: {
  sections: AgentSection[];
  label: string;
  /** Name the project on a row. */
  showProject?: (s: Session) => boolean;
  touch?: boolean;
  onOpen: (sid: string) => void;
  /** Stands first ("Nothing needs you right now"). */
  note?: ReactNode;
}) {
  const client = useClient();
  const workspaces = useDaemon((c) => c.state?.workspaces);
  const numbers = useDaemon((c) => JSON.stringify([...agentNumbers(c.state)]));
  const nth = useMemo(() => new Map(JSON.parse(numbers) as [string, number][]), [numbers]);
  const now = useNow(15000);
  const [closing, setClosing] = useState<Session | null>(null);
  const [renaming, setRenaming] = useState<Session | null>(null);
  const [unfolded, setUnfolded] = useState(false);
  useBackCloses(closing !== null, () => setClosing(null));
  useBackCloses(renaming !== null, () => setRenaming(null));
  const fail = (e: unknown) => void toast((e as Error).message, { tone: "danger" });
  const req = (m: "session_stop" | "session_restart", id: string) => () => void client.req({ m, p: { id } }).catch(fail);

  const menu = (s: Session): MenuEntry[] => [
    { label: "Open", icon: <ArrowUpForwardSquareIcon />, onSelect: () => onOpen(s.id) },
    { label: "Rename…", icon: <PencilIcon />, onSelect: () => setRenaming(s) },
    { separator: true },
    ...(s.alive ? [{ label: "Stop", icon: <StopFillIcon />, onSelect: req("session_stop", s.id) }] : []),
    { label: "Restart", icon: <ArrowClockwiseIcon />, onSelect: req("session_restart", s.id) },
    { label: "Close…", icon: <TrashIcon />, danger: true, onSelect: () => setClosing(s) },
  ];
  // Closing asks first, so the row does not fold away under the swipe.
  const swipe = (s: Session): SwipeAction[] => [
    { label: "Close", icon: <TrashIcon />, tone: "red", destructive: false, onAction: () => setClosing(s) },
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

  let waiting = 0;
  return (
    <div className="na-agents" role="group" aria-label={label} onKeyDown={onKeyDown}>
      {note}
      {sections
        .filter((sec) => sec.items.length)
        .map((sec) => ({ ...sec, ...(sec.folds ? fold(sec.items, unfolded) : { shown: sec.items, more: 0 }) }))
        .map((sec) => (
          <section key={sec.id} className="na-list" data-section={sec.id} aria-label={sec.label}>
            {/* The tour points at the first agent that waits. */}
            <h2 className="na-list__heading" data-tour={sec.id === "needs" ? "needs-you" : undefined}>
              {/* The one moving word on the page says that work goes on (a row's edge says which). */}
              <span className={sec.id === "working" ? "fg-ai-shimmer" : undefined}>{sec.label}</span>
            </h2>
            <ul className="na-list__rows">
              {sec.shown.map(({ s }) => (
                <AgentRow
                  key={s.id}
                  s={s}
                  project={showProject(s) ? workspaces?.find((w) => w.id === s.workspace_id)?.name : undefined}
                  nth={nth.get(s.id)}
                  now={now}
                  touch={touch}
                  live={s.alive && s.status === "waiting" && waiting++ < LIVE_ANSWERS}
                  menu={menu(s)}
                  swipe={swipe(s)}
                  onOpen={() => onOpen(s.id)}
                />
              ))}
            </ul>
            {sec.folds && (sec.more > 0 || unfolded) && (
              <Button size="sm" variant="plain" className="na-list__more" onClick={() => setUnfolded((o) => !o)}>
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
        actions={[
          { label: "Cancel" },
          { label: "Close agent", variant: "destructive", onClick: () => (closing ? client.req({ m: "session_close", p: { id: closing.id } }).catch(fail) : undefined) },
        ]}
      />
      <PromptDialog
        open={renaming !== null}
        onOpenChange={(o) => !o && setRenaming(null)}
        title="Rename agent"
        label="Name"
        defaultValue={renaming?.title ?? ""}
        selectOnOpen
        confirmLabel="Rename"
        onSubmit={(title) => (renaming && title !== renaming.title ? client.req({ m: "session_rename", p: { id: renaming.id, title } }) : undefined)}
      />
    </div>
  );
}
