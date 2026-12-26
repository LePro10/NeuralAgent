/**
 * Where a conversation scrolls (main chat or a subagent's).
 *
 * In a desktop pane (and anywhere without a shell dock) the chat owns its scroller:
 * `useStickToBottom` follows new output only while the reader is at the end, keeps the words before
 * them still through everything else (`holdPlace.ts`), and a round button brings them back to the
 * latest line.
 *
 * In the phone shell (`useShellSlots().dock` exists) the shell's scroller is the conversation's:
 * the chat renders only its column and the shell keeps it glued to the dock. Older history still
 * loads when the top comes near, and the reader's line stays where it is.
 *
 * Both draw only the rows around the reader (`renderWindow.ts`): the end while they follow it, more
 * as they scroll, older messages from the daemon after that. What is drawn is reported (`keep`), so
 * the conversation never lets go of a message on screen.
 */
import type { CvMessage, CvTodo } from "@neuralagent/protocol";
import { ArrowDownIcon, Button, useMobileShell } from "fluid-goo";
import { TranscriptNotice } from "fluid-goo/claude-code";
import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { holdLine, moved } from "./anchor";
import type { Entry, OpenCalls } from "./entries";
import { RenderWindow, slice, unitsOf, type TurnSlice } from "./renderWindow";
import { StickModel } from "./stickModel";
import { Transcript, type Activity } from "./Transcript";
import { promptTurns, type PromptTurn } from "./transcriptData";
import { useStickToBottom } from "./useStickToBottom";

export interface ChatScrollHandle {
  toBottom: () => void;
}

export interface ChatScrollProps {
  entries: Entry[];
  /** The first prompt answers messages that left memory (`withPrompt`): there is more under it. */
  headless?: boolean;
  /** Told the first message that is drawn, and whether the reader is further up (or follows the end). */
  keep?: (from: number | null, reading: boolean) => void;
  /** Another conversation (or after a reconnect reset): start at its end. */
  resetKey: string;
  more: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  running: OpenCalls;
  working: boolean;
  waiting: boolean;
  activity?: Activity | null;
  /** A run bar over the conversation says what Claude does: the turn shows only its thinking line. */
  runBar?: boolean;
  /** Shown while the conversation has never had a turn. */
  empty?: ReactNode;
  /** The to-do list as the daemon keeps it, however long ago it was written. */
  todos?: readonly CvTodo[] | null;
  todosOpen?: boolean;
  onTodosOpen?: (open: boolean) => void;
  onRewind?: (m: CvMessage) => void;
  hover?: boolean;
  /** The shell scrolls the conversation (phone dock): no scroller of our own. */
  shell?: boolean;
  /** The shell's way to follow the end again (after a message went out). */
  onFollow?: () => void;
  /** After the last entry ("This session has ended"). */
  bottom?: ReactNode;
  /** The prompt bar's place over the conversation's foot (a pane): the last line ends above it. */
  dock?: HTMLElement | null;
}

/** The rows to draw, and how they become more. */
interface Rows {
  turns: PromptTurn[];
  shown: TurnSlice[];
  /** Changes when rows are added or removed on top. */
  firstKey: string | null;
  /** The view follows the end. */
  pinned: boolean;
  /** Rows above the drawn ones; whether there are some below. */
  above: number;
  below: boolean;
  up: () => void;
  down: () => void;
}

/** `following`: whether the view stays at the end (asked while drawing: a scroll may just have changed it). */
function useRows(p: ChatScrollProps, following: () => boolean): Rows {
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const was = useRef<PromptTurn[]>([]);
  const turns = useMemo(() => (was.current = promptTurns(p.entries, was.current)), [p.entries]);
  const units = useMemo(() => unitsOf(turns, p.headless), [turns, p.headless]);
  const win = useMemo(() => new RenderWindow(), [p.resetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const pinned = following();
  const { from, to } = win.at(units, pinned);
  const shown = useMemo(() => slice(turns, units, from, to), [turns, units, from, to]);
  const first = units[from];

  const { keep } = p;
  const floor = first ? first.i : null;
  useLayoutEffect(() => keep?.(floor, !pinned), [keep, floor, pinned]);

  return {
    turns,
    shown,
    firstKey: first ? `${turns[first.turn]!.key} ${first.key}` : null,
    pinned,
    above: from,
    below: to < units.length,
    up: () => {
      if (from > 0) {
        win.up(units, following());
        draw();
      } else p.loadOlder();
    },
    down: () => {
      win.down(units);
      draw();
    },
  };
}

/** Calls `near` when `edge` (an empty element at the top or bottom) comes within a pane's height, again after every change of `again`. */
function useNear(root: HTMLElement | null, edge: HTMLElement | null, on: boolean, near: () => void, again: unknown) {
  const fn = useRef(near);
  fn.current = near;
  useEffect(() => {
    if (!root || !edge || !on || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && fn.current(), { root, rootMargin: "100% 0px 100% 0px" });
    io.observe(edge);
    return () => io.disconnect();
  }, [root, edge, on, again]);
}

function Column(p: ChatScrollProps & { rows: Rows; top: (el: HTMLDivElement | null) => void; end: (el: HTMLDivElement | null) => void }) {
  const { rows } = p;
  return (
    <>
      <div ref={p.top} aria-hidden className="cc-sentinel" />
      {(p.more || rows.above > 0) && (
        <TranscriptNotice kind="info" running={p.loadingOlder} className="cc-older">
          {p.loadingOlder ? "Loading earlier messages" : "Earlier messages"}
        </TranscriptNotice>
      )}
      <Transcript entries={p.entries} turns={rows.turns} shown={rows.shown} running={p.running} working={p.working} waiting={p.waiting} activity={p.activity} runBar={p.runBar} empty={p.empty} todos={p.todos} todosOpen={p.todosOpen} onTodosOpen={p.onTodosOpen} onRewind={p.onRewind} hover={p.hover} />
      {rows.below ? <div ref={p.end} aria-hidden className="cc-sentinel" /> : p.bottom}
    </>
  );
}

/** The air under the last line can give up this much (of 40 px), when the first message then stays whole. */
const GIVE = 32;
/** The least air between the header and that message. */
const AIR = 6;

/**
 * The conversation runs under the prompt bar, a piece of glass over its foot. An empty box as tall
 * as the bar ends the column, so the last line stands above it; as the bar grows (a second line, a
 * question) the box grows in the same frame and the view follows its end, like for any new line.
 * Written straight on the elements: a variable on the chat would restyle every row, every frame.
 *
 * `fit` (before every follow): a chat that has just begun and is a little too long takes that from
 * the air above the bar. Else the header cut through the first message while there was room under
 * the last line. `whole`: nothing older is left out above.
 */
function useUnderDock(dock: HTMLElement | null | undefined, whole: boolean) {
  const foot = useRef<HTMLDivElement>(null);
  const jump = useRef<HTMLButtonElement>(null);
  const tall = useRef(0);
  const given = useRef(0);
  const place = useCallback(() => {
    if (foot.current) foot.current.style.height = `${tall.current - given.current}px`;
  }, []);
  const fit = useCallback(
    (view: HTMLElement) => {
      const give = (px: number) => {
        if (px === given.current) return;
        given.current = px;
        place();
      };
      give(0);
      const over = view.scrollHeight - (view.lastElementChild as HTMLElement).offsetHeight - view.clientHeight;
      if (!whole || over <= 0 || over > view.clientHeight) return 0;
      const first = view.querySelector(".fg-agent-turn__head");
      if (!first) return 0;
      const clear = view.getBoundingClientRect().top + parseFloat(getComputedStyle(view).paddingTop);
      const above = first.getBoundingClientRect().top + view.scrollTop - clear - AIR;
      if (over <= above + GIVE) give(Math.min(GIVE, over));
      return given.current;
    },
    [place, whole],
  );
  const write = useCallback(() => {
    const h = `${tall.current}px`;
    place();
    if (jump.current) jump.current.style.marginBottom = h;
    const scroller = foot.current?.closest<HTMLElement>(".cc-scroll");
    if (scroller) scroller.style.scrollPaddingBottom = h;
  }, [place]);
  useLayoutEffect(() => {
    tall.current = dock?.offsetHeight ?? 0;
    write();
    if (!dock || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => {
      tall.current = e?.borderBoxSize?.[0]?.blockSize ?? dock.offsetHeight;
      write();
    });
    ro.observe(dock);
    return () => ro.disconnect();
  }, [dock, write]);
  const jumpRef = useCallback((el: HTMLButtonElement | null) => {
    jump.current = el;
    if (el) el.style.marginBottom = `${tall.current}px`;
  }, []);
  return { foot, jumpRef, fit };
}

const OwnScroll = forwardRef<ChatScrollHandle, ChatScrollProps>(function OwnScroll(p, ref) {
  const model = useRef<StickModel>(null!);
  model.current ??= new StickModel();
  const rows = useRows(p, () => model.current.pinned);
  const [top, setTop] = useState<HTMLDivElement | null>(null);
  const [end, setEnd] = useState<HTMLDivElement | null>(null);
  const under = useUnderDock(p.dock, !p.more && rows.above === 0);
  const stick = useStickToBottom(model.current, { fit: under.fit, entries: p.entries, resetKey: p.resetKey, above: p.more || rows.above > 0, news: p });
  // Short rows do not fill a tall pane: more of them come before the first picture, not after it.
  useLayoutEffect(() => {
    const s = stick.scroller;
    if (s?.clientHeight && rows.pinned && rows.above > 0 && s.scrollHeight < 1.5 * s.clientHeight) rows.up();
  });
  useNear(stick.scroller, top, p.more || rows.above > 0, rows.up, `${rows.firstKey} ${rows.above} ${p.loadingOlder} ${rows.pinned}`);
  useNear(stick.scroller, end, rows.below, rows.down, rows.shown);
  useImperativeHandle(ref, () => ({ toBottom: stick.toBottom }), [stick.toBottom]);
  const label = stick.unseen > 0 ? `${stick.unseen} new` : p.working ? "Claude is working" : "";
  return (
    <div className="cc-scroll-box">
      <div ref={stick.scrollerRef} className="cc-scroll" data-empty={p.entries.length === 0 ? "" : undefined} data-bars={classicBars() ? "classic" : undefined}>
        {/* (What glides in under the prompt bar makes the page no longer.) */}
        <div className="cc-sheet">
          <div ref={stick.contentRef} className="cc-column">
            <Column {...p} rows={rows} top={setTop} end={setEnd} />
            <div ref={under.foot} aria-hidden className="cc-foot" />
          </div>
        </div>
        <div ref={stick.roomRef} aria-hidden />
      </div>
      {!stick.pinned && (
        <Button ref={under.jumpRef} variant="glass" size="sm" className="cc-jump" leadingIcon={<ArrowDownIcon size={14} weight="semibold" />} aria-label={label ? `${label}, scroll to the latest` : "Scroll to the latest"} onClick={stick.toBottom}>
          {stick.unseen > 0 ? label : null}
        </Button>
      )}
    </div>
  );
});

let classic: boolean | undefined;

/**
 * Scrollbars that take room (Windows, Linux, a Mac set to show them always): the chat gets thin
 * ones. Overlay scrollbars (a Mac's default, phones) stay the platform's own.
 */
export function classicBars(): boolean {
  if (classic !== undefined) return classic;
  if (typeof document === "undefined" || !document.body) return false;
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;top:-200px;width:50px;height:50px;overflow:scroll";
  document.body.appendChild(probe);
  classic = probe.offsetWidth - probe.clientWidth > 0;
  probe.remove();
  return classic;
}

/** The nearest ancestor that scrolls (the shell's scroller, or the pane's inside a pane stack). */
function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let n = el?.parentElement ?? null; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if (o === "auto" || o === "scroll") return n;
  }
  return null;
}

const ShellScroll = forwardRef<ChatScrollHandle, ChatScrollProps>(function ShellScroll(p, ref) {
  const shell = useMobileShell();
  const engine = shell?.conversation;
  /** Being put at its end: the shell does not follow for two frames, the chat still does. */
  const placing = useRef(0);
  const rows = useRows(p, () => placing.current > 0 || (engine?.following ?? true));
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [top, setTop] = useState<HTMLDivElement | null>(null);
  const [end, setEnd] = useState<HTMLDivElement | null>(null);
  // Looked up after every update until it is there: the shell's own layout can come later than the chat's.
  // (Before the first paint: a conversation that is already here opens at its end, not above it for a frame.)
  const [root, setRoot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!root?.contains(content)) setRoot(scrollerOf(content));
  });
  const follow = useRef(p.onFollow);
  follow.current = p.onFollow;
  useImperativeHandle(ref, () => ({ toBottom: () => follow.current?.() }), []);
  useNear(root, top, p.more || rows.above > 0, rows.up, `${rows.firstKey} ${rows.above} ${p.loadingOlder} ${rows.pinned}`);
  useNear(root, end, rows.below, rows.down, rows.shown);

  // The line at the top edge is remembered while the document still shows the old state, and put back
  // once the new one is in. At the end the shell's own glue does it. (Off the end by the scroller's own
  // word, too: the shell says so only with its next render, and rows may come on top before that.)
  const firstWas = useRef<string | null>(null);
  const away = engine?.following === false || (root !== null && root.scrollHeight - root.scrollTop - root.clientHeight > 2);
  const anchor = root && content && firstWas.current !== null && (away || rows.firstKey !== firstWas.current) ? holdLine(root, content) : null;
  useLayoutEffect(() => {
    if (!root || !content) return;
    const by = anchor ? moved(root, content, anchor) : 0;
    const opens = firstWas.current === null && rows.firstKey !== null;
    firstWas.current = rows.firstKey;
    if (!opens && away && !placing.current) root.scrollTop += by;
    // The whole conversation as it opens, and older rows on top, are no new lines at the end: the shell would
    // glide past all of them. It lets go, the view stands at its end, and it follows from there. (fluid-goo 0.22.1)
    else if (engine && (opens || by > 1)) {
      engine.release();
      root.scrollTop = root.scrollHeight;
      cancelAnimationFrame(placing.current);
      // (Two frames: the shell looks at the new height at the end of this one. A hand on it means reading.)
      const hand = new AbortController();
      const stop = () => (hand.abort(), cancelAnimationFrame(placing.current), (placing.current = 0));
      for (const e of ["wheel", "touchstart"]) root.addEventListener(e, stop, { passive: true, signal: hand.signal });
      placing.current = requestAnimationFrame(() => {
        placing.current = requestAnimationFrame(() => {
          stop();
          root.scrollTop = root.scrollHeight;
          engine.follow();
        });
      });
    }
  });
  useEffect(() => () => cancelAnimationFrame(placing.current), []);

  return (
    <div ref={setContent} className="cc-column cc-column--shell">
      <Column {...p} rows={rows} top={setTop} end={setEnd} />
    </div>
  );
});

/** Memoised: typing in the composer or a new status line draws no transcript. */
export const ChatScroll = memo(
  forwardRef<ChatScrollHandle, ChatScrollProps>(function ChatScroll(p, ref) {
    return p.shell ? <ShellScroll ref={ref} {...p} /> : <OwnScroll ref={ref} {...p} />;
  }),
);
