// One React notification per frame for a burst of store changes (R20).
//
// The daemon sends its status tick for every working agent at once (up to 3×/s each, a full
// session upsert every time the agent's status line changes). Notified per event, React re-ran
// every `useDaemon` selector and re-rendered the desktop shell 30–70×/s while agents worked, which
// made the whole window lag. Batched, a burst is one render. The live conversations share the same
// frame. A timer backs the frame up, so a hidden window (no frames) still follows within ~100 ms
// (tray counts, alerts' state).

type Listener = () => void;
type Subscribe = (l: Listener) => () => void;
/** `now`: somebody's own hand did this (a layout): it is not one of a burst and does not wait. */
type Source = (l: (now?: boolean) => void) => () => void;

export interface FrameClock {
  frame: (f: () => void) => number;
  cancelFrame: (id: number) => void;
  later: (f: () => void, ms: number) => unknown;
  cancelLater: (id: unknown) => void;
}

/** What the shared frame runs on (a fake one in the tests). */
export interface FrameHost {
  now: () => number;
  /** Before the next picture. */
  frame: (f: () => void) => void;
  later: (f: () => void, ms: number) => unknown;
  cancelLater: (id: unknown) => void;
  /** Nobody sees the window: no frames come. */
  hidden: () => boolean;
}

const browser: FrameHost = {
  now: () => performance.now(),
  frame: (f) => void (typeof requestAnimationFrame === "function" && requestAnimationFrame(f)),
  later: (f, ms) => setTimeout(f, ms),
  cancelLater: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  hidden: () => typeof document === "undefined" || document.visibilityState !== "visible",
};

/** A round that took longer than this is followed by a pause. */
const CHEAP_MS = 12;
/** …of twice its length, so two thirds of the time stay for typing, scrolling and motion, but at most this. */
const PAUSE_MAX_MS = 250;

/**
 * One frame for everything that is batched. The panes of a wall change together: in one frame React
 * draws them in one go and the page is laid out once, not once per pane. When that takes long (many
 * panes, a slow computer) the next round waits, so live output never takes the whole main thread.
 */
export function sharedFrame(host: FrameHost = browser): FrameClock {
  const jobs = new Map<number, () => void>();
  let ids = 0;
  let waiting = false;
  /** A round's picture is being made: what it cost decides when the next one comes. */
  let drawing = false;
  let backup: unknown;
  let resume = 0;
  const run = () => {
    if (!waiting) return;
    waiting = false;
    host.cancelLater(backup);
    const start = host.now();
    const round = [...jobs.values()];
    jobs.clear();
    drawing = true;
    // Runs after the picture is made: script, style, layout and paint of this round.
    host.later(() => {
      drawing = false;
      const ms = host.now() - start;
      resume = ms > CHEAP_MS ? host.now() + Math.min(PAUSE_MAX_MS, 2 * ms) : 0;
      if (jobs.size) schedule();
    }, 0);
    for (const f of round) f();
  };
  const schedule = () => {
    waiting = true;
    const pause = resume - host.now();
    if (host.hidden()) backup = host.later(run, BATCH_MAX_MS);
    else {
      if (pause > 0) host.later(() => host.frame(run), pause);
      else host.frame(run);
      // Should the window be hidden meanwhile, no frame comes.
      backup = host.later(run, Math.max(0, pause) + 4 * BATCH_MAX_MS);
    }
  };
  return {
    frame: (f) => {
      jobs.set(++ids, f);
      if (!waiting && !drawing) schedule();
      return ids;
    },
    cancelFrame: (id) => void jobs.delete(id),
    // The frame has its own back-up.
    later: () => undefined,
    cancelLater: () => {},
  };
}

/** The window's shared frame. */
export const windowFrame = sharedFrame();

/** The longest a change waits when no frame comes (hidden window). */
export const BATCH_MAX_MS = 100;

/**
 * Wraps `subscribe` so its listeners hear at most once per frame. One upstream subscription for
 * all listeners; the returned function is stable (pass it to `useSyncExternalStore`).
 */
export function frameBatched(subscribe: Source, clock: FrameClock = windowFrame): Subscribe {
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
  const schedule = (now?: boolean) => {
    if (now) {
      pending = true;
      return flush();
    }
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
