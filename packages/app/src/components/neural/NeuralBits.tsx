// Pieces of the Neural conversation that are not plain chat: what Neural said on its own,
// actions waiting for your OK, and the "while you were away" card (D63).
import type { NeuralPending } from "@neuralagent/protocol";
import { Button, ConfirmCard, FLUID, cn, toast } from "@neuralagent/ui";
import { Card } from "fluid-goo";
import { BellRing, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { awayLine, neuralOf, type Away } from "../../lib/neural";
import { clock } from "../../lib/agentui";
import { useClient, useDaemon } from "../../lib/store";
import { AskRoom } from "../ask/AskRoom";
import { Exact } from "../ask/Exact";
import { useAskGuard } from "../ask/useAskGuard";
import { askTitle, requestView } from "../claude/asks";
import { useRel } from "../claude/cwd";
import { RequestBody } from "../claude/Gate";

/** The line above a message Neural wrote on its own: it reads as a report, not an answer. */
export function ProactiveHeader({ at }: { at: number }) {
  return (
    <div className="mb-1.5 flex items-center gap-1.5 text-footnote text-accent">
      <BellRing className="size-icon-sm shrink-0" strokeWidth={2} />
      <span>On its own</span>
      <span className="text-dim tabular">· {clock(at)}</span>
    </div>
  );
}

/** Actions Neural wants to take that need your OK (newest last), each with Allow / Deny. */
export function PendingCards() {
  const pending = useDaemon((c) => neuralOf(c.state).pending);
  if (pending.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {pending.map((p) => (
        <PendingCard key={p.id} p={p} />
      ))}
    </div>
  );
}

function PendingCard({ p }: { p: NeuralPending }) {
  const client = useClient();
  const [decision, setDecision] = useState<"approved" | "denied" | null>(null);
  const guard = useAskGuard({});
  const rel = useRel();
  // The request itself, as the card in the chat shows it.
  const v = useMemo(() => (p.tool ? requestView({ title: "", options: [], tool: p.tool }, null, rel) : null), [p.tool, rel]);
  return (
    <div className="na-neural-ask" {...guard.props}>
      <ConfirmCard
        title={p.title}
        detail="Neural asks before it does this."
        decision={decision}
        danger
        onDecide={(d) => {
          setDecision(d);
          client.req({ m: "neural_confirm", p: { id: p.id, allow: d === "approved" } }).catch((e: Error) => {
            // It did not arrive: the question still stands.
            setDecision(null);
            toast(e.message, { tone: "danger" });
          });
        }}
      >
        {/* (The library's card leaves its title out when there is more: which yes, for whom.) */}
        <span className="block font-medium">{p.title}</span>
        {v ? (
          <>
            {/* (Neural's own command has no agent: its title says it.) */}
            {p.session_id && <span className="block">{askTitle(v)}</span>}
            <RequestBody id={p.id} v={v} cut={false} phone={false} />
          </>
        ) : (
          <span className="block font-mono whitespace-pre-wrap break-words">
            <Exact text={p.detail} />
          </span>
        )}
      </ConfirmCard>
      <AskRoom guard={guard} />
    </div>
  );
}

/** After a break: what happened, from the state alone; "Catch me up" asks Neural for the story. */
export function AwayCard({ away, busy, onCatchUp, className }: { away: Away; busy: boolean; onCatchUp: () => void; className?: string }) {
  // Fluid design: Fluid Goo's solid Card (accent tile, headline, description, action top right).
  if (FLUID)
    return (
      <Card
        variant="solid"
        padding={4}
        className={className}
        icon={<Sparkles size={16} strokeWidth={2} />}
        title="While you were away"
        description={awayLine(away)}
        actions={
          <Button size="sm" variant="accent" onClick={onCatchUp} className="rounded-full" disabled={busy}>
            Catch me up
          </Button>
        }
      />
    );
  return (
    <div className={cn("surface flex items-center gap-3 rounded-list px-4 py-3", className)}>
      <Sparkles className="size-icon shrink-0 text-accent" strokeWidth={1.8} />
      <div className="min-w-0 flex-1">
        <div className="text-headline text-bright">While you were away</div>
        <div className="truncate text-footnote text-dim">{awayLine(away)}</div>
      </div>
      <Button size="sm" variant="accent" onClick={onCatchUp} className="shrink-0 rounded-full" disabled={busy}>
        Catch me up
      </Button>
    </div>
  );
}
