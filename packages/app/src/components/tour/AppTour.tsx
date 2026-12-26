// One tour on the real screen: Fluid Goo's `Tour` with steps from lib/tours.ts. It first makes the
// targets appear (opens the sidebar, a workspace, the Agents tab), waits for that to settle, keeps
// only the steps whose target is on screen and opens with that list. Esc, Skip and a click outside
// end it; ending puts back what it opened for itself (the sidebar).
import { Tour, formatHotkey, type TourStep } from "fluid-goo";
import type { DaemonClient } from "@neuralagent/protocol";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useClient } from "../../lib/store";
import { actionsFor, stepsOnScreen, type TourDef, type TourStepShown } from "../../lib/tours";
import { onScreen, prepare, settle, visibleEl } from "./screen";

export type TourEnd = "done" | "skipped" | "empty";

/** The Tour's exit (its presence time) before the tour counts as gone. */
const EXIT_MS = 260;
/** A page, tab or the sidebar the tour brought up gets this long to settle before targets are measured. */
const SETTLE_MS = 420;

/** The element a shown step points at: the first of its targets on screen, else the one it opened with. */
const targetOf = (s: TourStepShown) => () => s.targets.map(visibleEl).find(Boolean) ?? document.querySelector<HTMLElement>(s.target);

/** A target as wide as the screen (a row on the phone) has its light inside its edges: outside there is no room for it. */
const PAD = 6;
const padOf = (s: TourStepShown) => {
  const r = targetOf(s)()?.getBoundingClientRect();
  return r && (r.left < PAD || innerWidth - r.right < PAD) ? -PAD : PAD;
};

export function AppTour({ tour, onEnd }: { tour: TourDef; onEnd: (how: TourEnd) => void }) {
  const client = useClient();
  const [shown, setShown] = useState<TourStepShown[] | null>(null);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const undo = useRef<(() => void)[]>([]);
  const finished = useRef(false);
  const ended = useRef(false);
  const mounted = useRef(true);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const end = (how: TourEnd) => {
    if (ended.current) return;
    ended.current = true;
    setOpen(false);
    setTimeout(() => {
      undo.current.splice(0).forEach((f) => f());
      onEndRef.current(how);
    }, how === "empty" ? 0 : EXIT_MS);
  };

  // Prepare the screen, then freeze the steps that can show (the step count stays true).
  const started = useRef(false);
  useEffect(() => {
    mounted.current = true;
    if (!started.current) {
      started.current = true;
      void (async () => {
        let changed = false;
        for (const a of actionsFor(tour)) {
          const done = prepare(a, client.state);
          if (done?.undo) undo.current.push(done.undo);
          changed ||= !!done;
        }
        // Everything was there already: nothing to wait for.
        if (changed) await settle(SETTLE_MS);
        if (!mounted.current) return;
        const list = stepsOnScreen(tour, onScreen, { search: formatHotkey("mod+k") });
        if (!list) return end("empty");
        setShown(list);
        setOpen(true);
      })();
    }
    return () => {
      mounted.current = false;
    };
    // Once per tour (the component is keyed by it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const steps = useMemo<TourStep[]>(() => (shown ?? []).map((s) => ({ target: targetOf(s), title: s.title, content: s.text, placement: s.placement, padding: padOf(s) })), [shown]);
  useFollow(open ? (shown?.[step] ?? null) : null, undo, client);

  if (!shown) return null;
  return (
    <Tour
      className="na-tour"
      steps={steps}
      open={open}
      step={step}
      onStepChange={setStep}
      onFinish={() => (finished.current = true)}
      onOpenChange={(o) => !o && end(finished.current ? "done" : "skipped")}
    />
  );
}

/**
 * fluid-goo gap: `Tour` re-aims only on a window scroll or resize and when <html> changes size,
 * so a target that moves without those (the sidebar tucked away or brought out, which moves the
 * whole page by a transform) leaves the spotlight behind. While something around the target moves,
 * a scroll event from the tour's own layer makes it re-aim every frame. And when a window turned
 * narrow tucks the sidebar away under a sidebar step, the step's preparation brings it back.
 */
function useFollow(step: TourStepShown | null, undo: RefObject<(() => void)[]>, client: DaemonClient) {
  useEffect(() => {
    if (!step) return;
    const target = targetOf(step);
    let raf = 0;
    let until = 0;
    const nudge = () => document.querySelector(".na-tour")?.dispatchEvent(new Event("scroll"));
    const tick = () => {
      nudge();
      raf = performance.now() < until ? requestAnimationFrame(tick) : 0;
    };
    const follow = (ms: number) => {
      until = Math.max(until, performance.now() + ms);
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const moved = (e: Event) => {
      const el = target();
      if (!el || !(e.target instanceof Node) || !e.target.contains(el)) return;
      follow(e.type === "transitionend" || e.type === "animationend" ? 48 : 1200);
    };
    const kinds = ["transitionrun", "transitionend", "animationstart", "animationend"] as const;
    kinds.forEach((k) => document.addEventListener(k, moved, true));
    const first = target();
    const ro = first && typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => follow(48)) : null;
    if (first) ro?.observe(first);
    let back: ReturnType<typeof setTimeout> | undefined;
    const resized = () => {
      clearTimeout(back);
      back = setTimeout(() => {
        if (!step.before || step.targets.some(onScreen)) return;
        const done = prepare(step.before, client.state);
        if (done?.undo) undo.current.push(done.undo);
        follow(1200);
      }, 350);
    };
    window.addEventListener("resize", resized);
    return () => {
      kinds.forEach((k) => document.removeEventListener(k, moved, true));
      ro?.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(back);
      window.removeEventListener("resize", resized);
    };
  }, [step, undo, client]);
}
