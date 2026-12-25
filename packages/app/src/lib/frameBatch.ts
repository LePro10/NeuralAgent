// One React notification per frame for a burst of store changes (R20).
//
// The daemon sends its status tick for every working agent at once (up to 3×/s each, a full
// session upsert every time the agent's status line changes). Notified per event, React re-ran
// every `useDaemon` selector and re-rendered the desktop shell 30–70×/s while agents worked, which
// made the whole window lag. Batched, a burst is one render. A timer backs the frame up, so a
// hidden window (no frames) still follows within ~100 ms (tray counts, alerts' state).

type Listener = () => void;
type Subscribe = (l: Listener) => () => void;

export interface FrameClock {
  frame: (f: () => void) => number;
  cancelFrame: (id: number) => void;
  later: (f: () => void, ms: number) => unknown;
  cancelLater: (id: unknown) => void;
}

export const browserClock = (): FrameClock => ({
  frame: (f) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(f) : 0),
  cancelFrame: (id) => {
    if (id && typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
  },
  later: (f, ms) => setTimeout(f, ms),
  cancelLater: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
});

/** The longest a change waits when no frame comes (hidden window). */
export const BATCH_MAX_MS = 100;

/**
 * Wraps `subscribe` so its listeners hear at most once per frame. One upstream subscription for
 * all listeners; the returned function is stable (pass it to `useSyncExternalStore`).
 */
export function frameBatched(subscribe: Subscribe, clock: FrameClock = browserClock()): Subscribe {
  const listeners = new Set<Listener>();
  let off: (() => void) | null = null;
  let pending = false;
  let raf = 0;
  let timer: unknown;
  const cancel = () => {
    pending = false;
    clock.cancelFrame(raf);
    raf = 0;
    if (timer !== undefined) clock.cancelLater(timer);
    timer = undefined;
  };
  const flush = () => {
    if (!pending) return;
    cancel();
    for (const l of [...listeners]) l();
  };
  const schedule = () => {
    if (pending) return;
    pending = true;
    raf = clock.frame(flush);
    timer = clock.later(flush, BATCH_MAX_MS);
  };
  return (l) => {
    listeners.add(l);
    if (!off) off = subscribe(schedule);
    return () => {
      listeners.delete(l);
      if (listeners.size || !off) return;
      off();
      off = null;
      cancel();
    };
  };
}
