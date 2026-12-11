/**
 * The chat's run bar, as in Fluid Goo's Claude Code example (`AgentShell`'s banner): the library's
 * `RunStatusBar`, centred over the conversation once a run has started in this view. It says the
 * state once, what Claude does right now and one clock, has Stop while it runs, and wears the AI
 * light (`IntelligenceContext`, set by the chat) while Claude works. The phone has its own island
 * in the navigation bar (`phone/AgentScreen.tsx`), so this is for panes.
 */
import { RunStatusBar } from "fluid-goo";
import { memo, useEffect, useRef, useState } from "react";
import { runState, runStep, type RunInput } from "./runPhrase";

/**
 * The run's clock, from the moment this view saw the run start to its end. A view that opens in
 * the middle of a run starts from the turn's first moment (the owner's message).
 */
function useRunClock(busy: boolean, turnStart: number | undefined) {
  const [seen, setSeen] = useState<{ start: number; end: number | null } | null>(() => (busy ? { start: turnStart ?? Date.now(), end: null } : null));
  const was = useRef(busy);
  useEffect(() => {
    if (busy && !was.current) setSeen({ start: Date.now(), end: null });
    if (!busy && was.current) setSeen((s) => (s ? { ...s, end: Date.now() } : s));
    was.current = busy;
  }, [busy]);
  return { on: seen !== null, startedAt: seen?.start, elapsed: seen?.end != null ? seen.end - seen.start : undefined };
}

/** Its words, once (a new object per render re-rendered the bar on every render of the chat). */
const LABELS = { states: { paused: "Needs you" }, bar: "What Claude is doing" };

/** Memoised on what it says: the chat re-renders for many things the bar does not show. */
export const RunBar = memo(function RunBar({ input, turnStart, onStop }: { input: RunInput; turnStart?: number; onStop?: () => void }) {
  const busy = input.working || !!input.asking;
  const clock = useRunClock(busy, turnStart);
  if (!clock.on) return null;
  const state = runState(input);
  return (
    <div className="cc-runbar">
      <RunStatusBar
        state={state}
        step={runStep(input)}
        startedAt={clock.startedAt}
        elapsed={busy ? undefined : clock.elapsed}
        labels={LABELS}
        onStop={busy ? onStop : undefined}
      />
    </div>
  );
});
