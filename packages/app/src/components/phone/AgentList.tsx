// Phones: agents as a list (the Agents tab and a project's page), sorted by what they need from
// you: "Needs you", "Working", "Finished", "Other agents". Fluid Goo's SessionList draws the rows (shared with the
// desktop's Agents page: ../agents/rows.tsx) and the swipe actions. An agent that asks yes or no
// is answered right in its row.
import type { Session } from "@neuralagent/protocol";
import { toast } from "@neuralagent/ui";
import { ArrowClockwiseIcon, Dialog, SessionList, StopFillIcon, TrashIcon, type MenuEntry, type SessionListItem, type SessionListSection } from "fluid-goo";
import { useMemo, useState } from "react";
import { shortAgo, useNow } from "../../lib/agentui";
import type { Inbox } from "../../lib/inbox";
import { useOpenAgent } from "../../lib/openAgent";
import { useClient } from "../../lib/store";
import { boardOf } from "../agents/board";
import { useAgentRows, useSwipeTap } from "../agents/rows";
import { useBackCloses } from "./overlay";

// The agent's screen reads it from here.
export { saidLine } from "../agents/said";

export function AgentList({ inbox, showProject = true, label }: { inbox: Inbox; showProject?: boolean; label: string }) {
  const client = useClient();
  const openAgent = useOpenAgent();
  const now = useNow(15000);
  const [closing, setClosing] = useState<Session | null>(null);
  useBackCloses(closing !== null, () => setClosing(null));
  const fail = (e: unknown) => void toast((e as Error).message, { tone: "danger" });
  const { list, quiet } = useSwipeTap();
  const rows = useAgentRows(() => showProject);

  // The groups of the desktop's Agents page.
  const { finished, others } = useMemo(() => boardOf(inbox), [inbox]);
  const all = useMemo(() => [...inbox.needs, ...inbox.working, ...finished, ...others], [inbox, finished, others]);
  const byId = useMemo(() => new Map(all.map((i) => [i.id, i.s])), [all]);

  const sections: SessionListSection[] = [
    // The tour points at the first agent that waits.
    { label: <span data-tour="needs-you">Needs you</span>, ids: inbox.needs.map((i) => i.id) },
    { label: "Working", ids: inbox.working.map((i) => i.id) },
    { label: "Finished", ids: finished.map((i) => i.id) },
    { label: "Other agents", ids: others.map((i) => i.id) },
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
        sessions={rows(all)}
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
        description={closing?.alive ? "The agent stops and leaves the list." : "It leaves the list."}
        actions={[
          { label: "Close agent", variant: "destructive", onClick: () => (closing ? client.req({ m: "session_close", p: { id: closing.id } }).catch(fail) : undefined) },
          { label: "Cancel" },
        ]}
      />
    </>
  );
}

