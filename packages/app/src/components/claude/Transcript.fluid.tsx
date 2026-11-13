/**
 * The conversation in the fluid design (D94), set like Fluid Goo's agent transcript: one
 * document that reads top to bottom, never chat bubbles.
 *
 *  ours                          Fluid Goo
 *  the list                      AgentTranscript (a `log` region)
 *  a prompt + Claude's answer    AgentTurn: the owner's message is the turn's prompt (soft fill),
 *                                everything Claude did hangs under it on the turn's rule; the
 *                                newest turn shows running (light on the rule) or waiting
 *                                (orange) and older turns fold to their prompt
 *  Claude's text                 AgentMessage (streaming caret while Claude writes)
 *  time separator                Divider with the time, in place of the hairline between turns
 *  notes (errors, hooks, tasks)  ToolStep with the note's symbol; errors as status error
 *  compaction and other rules    Divider with a label
 *
 * Entries keep their `data-entry` wrapper (stick-to-bottom and history anchoring find them) and
 * their rise-in for live arrivals; what renders an entry stays in Transcript.tsx.
 */
import { AgentMessage, AgentTranscript, AgentTurn, Divider, ToolStep } from "fluid-goo";
import { useState, type ReactNode } from "react";
import type { Entry } from "./entries";
import { Markdown } from "./Markdown";

export function FluidRule({ children }: { children: ReactNode }) {
  return <Divider label={children} spacing={4} />;
}

export function FluidFold({ icon, title, tone, children }: { icon: ReactNode; title: ReactNode; tone?: "danger"; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <ToolStep tool="note" icon={icon} status={tone === "danger" ? "error" : "done"} title={title} open={open} onOpenChange={setOpen}>
      {children}
    </ToolStep>
  );
}

export function FluidText({ text, live }: { text: string; live: boolean }) {
  return (
    <AgentMessage streaming={live}>
      <Markdown text={text} streaming={live} />
    </AgentMessage>
  );
}

export function FluidTurns({ entries, tail, working, waiting, renderEntry, renderPrompt, sepOf }: {
  entries: Entry[];
  /** The newest turn of Claude (it carries the live state). */
  tail: Entry | null;
  working: boolean;
  waiting: boolean;
  /** One entry with its `data-entry` wrapper. */
  renderEntry: (e: Entry) => ReactNode;
  /** The owner's message as a turn's prompt (with its `data-entry` wrapper). */
  renderPrompt: (e: Extract<Entry, { t: "user" }>) => ReactNode;
  /** The time separator before a prompt, if any. */
  sepOf: (e: Extract<Entry, { t: "user" }>) => ReactNode;
}) {
  // Entries before the first prompt (history that starts mid-turn) hang on no prompt.
  const lead: Entry[] = [];
  const turns: { user: Extract<Entry, { t: "user" }>; body: Entry[] }[] = [];
  for (const e of entries) {
    if (e.t === "user") turns.push({ user: e, body: [] });
    else if (turns.length) turns[turns.length - 1]!.body.push(e);
    else lead.push(e);
  }
  const last = turns[turns.length - 1];
  return (
    <AgentTranscript>
      {lead.length > 0 && <div className="flex min-w-0 flex-col gap-2 pb-5">{lead.map(renderEntry)}</div>}
      {turns.map((t) => {
        const own = t === last;
        const live = own && (working || waiting) && (!tail || t.body.includes(tail) || !t.body.length);
        const sep = sepOf(t.user);
        return [
          sep ? <Divider key={`${t.user.key}:sep`} label={sep} spacing={2} /> : null,
          <AgentTurn key={t.user.key} prompt={renderPrompt(t.user)} status={live ? (waiting ? "waiting" : "running") : "done"} collapsible={t.body.length > 0}>
            {t.body.map(renderEntry)}
          </AgentTurn>,
        ];
      })}
    </AgentTranscript>
  );
}
