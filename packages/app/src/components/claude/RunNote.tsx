/**
 * What Claude does right now, beside the button that stops it: one phrase and one clock in the
 * prompt bar's own row ("Running pnpm test  0:42"). It used to be a capsule of its own over the
 * conversation, which said "Working" a second time and lay on the text. Nothing shows at rest or
 * while Claude asks: the transcript says how a turn ended, the card says what is asked.
 */
import { createContext, memo, useContext, useEffect, useRef, useState } from "react";
import { useOnScreen } from "../workspace/onScreen";
import { clock, runState, runStep, type RunInput } from "./runPhrase";

/** A phrase stands at least this long: nobody reads faster, and the row moves for each one. */
const READ_MS = 700;

/** `value`, but not more often than one can read it; a change of `now` (the run's state) shows at once. */
function useReadable<T>(value: T, now: unknown): T {
  const [shown, setShown] = useState({ value, now });
  const since = useRef(0);
  const urgent = shown.now !== now;
  useEffect(() => {
    if (shown.value === value && !urgent) return;
    const show = () => ((since.current = performance.now()), setShown({ value, now }));
    const wait = since.current + READ_MS - performance.now();
    if (urgent || wait <= 0) return show();
    const t = setTimeout(show, wait);
    return () => clearTimeout(t);
  }, [value, now, urgent, shown]);
  return urgent ? value : shown.value;
}

/** Counts by itself, in the text node: a second that passes renders nothing. */
function Clock({ since }: { since: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useOnScreen();
  useEffect(() => {
    if (!shown) return;
    const tick = () => {
      const text = clock(Date.now() - since);
      if (ref.current && ref.current.textContent !== text) ref.current.textContent = text;
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [since, shown]);
  return <span ref={ref} className="cc-run__clock" />;
}

/** The run as the chat sees it. A context: a new step draws this note, never the composer around it. */
export const RunContext = createContext<{ input: RunInput; turnStart?: number } | null>(null);
const NO_RUN: RunInput = { working: false, asking: null, pending: null, writing: false, word: "", failed: false };

export const RunNote = memo(function RunNote() {
  const { input, turnStart } = useContext(RunContext) ?? { input: NO_RUN, turnStart: undefined };
  const state = runState(input);
  const step = useReadable(runStep(input), state);
  // The turn's first moment is the owner's message; without one, when this view saw it start.
  const seen = useRef(0);
  if (state !== "running") seen.current = 0;
  else seen.current ||= Date.now();
  return (
    <>
      {state === "running" && (
        <span className="cc-run" title={step}>
          <span className="cc-run__step">{step}</span>
          <Clock since={turnStart ?? seen.current} />
        </span>
      )}
      <span role="status" className="cc-run__say">
        {state === "running" ? "Claude is working" : state === "paused" ? "Claude needs you" : ""}
      </span>
    </>
  );
});
