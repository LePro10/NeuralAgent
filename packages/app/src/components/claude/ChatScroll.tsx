/**
 * Where a conversation scrolls (main chat or a subagent's).
 *
 * In a desktop pane (and anywhere without a shell dock) the chat owns its scroller:
 * `useStickToBottom` follows new output only while the reader is at the end, keeps the first
 * visible line still when older history is added on top, and a round button brings the reader
 * back to the latest line.
 *
 * In the phone shell (`useShellSlots().dock` exists) the shell's scroller is the conversation's:
 * the chat renders only its column and the shell keeps it glued to the dock. Older history still
 * loads when the top comes near, and the reader's line stays where it is.
 *
 * Both draw only the rows around the reader (`renderWindow.ts`): the end while they follow it, more
 * as they scroll, older messages from the daemon after that. What is drawn is reported (`keep`), so
 * the conversation never lets go of a message on screen.
 */
import type { CvMessage } from "@neuralagent/protocol";
import { ArrowDownIcon, Button, useMobileShell } from "fluid-goo";
import { TranscriptNotice } from "fluid-goo/claude-code";
import { forwardRef, memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { holdLine, moved, type Anchor } from "./anchor";
import type { Entry } from "./entries";
import { RenderWindow, slice, unitsOf, type TurnSlice } from "./renderWindow";
import { StickModel } from "./stickModel";
import { Transcript, type Activity } from "./Transcript";
import { promptTurns, type PromptTurn } from "./transcriptData";
import { useStickToBottom } from "./useStickToBottom";

export interface ChatScrollHandle {
  toBottom: (o?: { smooth?: boolean }) => void;
}

export interface ChatScrollProps {
  entries: Entry[];
  /** The first prompt answers messages that left memory (`withPrompt`): there is more under it. */
  headless?: boolean;
  /** Told the first message on screen while the reader is further up, null while they follow the end. */
  keep?: (from: number | null) => void;
  /** Another conversation (or after a reconnect reset): start at its end. */
  resetKey: string;
  more: boolean;
  loadingOlder: boolean;
  loadOlder: () => void;
  running: ReadonlySet<string>;
  working: boolean;
  waiting: boolean;
  activity?: Activity | null;
  /** A run bar over the conversation says what Claude does: the turn shows only its thinking line. */
  runBar?: boolean;
  /** Shown while the conversation has never had a turn. */
  empty?: ReactNode;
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
}

/** The rows to draw, and how they become more. */
interface Rows {
  turns: PromptTurn[];
  shown: TurnSlice[];
  /** Changes when rows are added or removed on top. */
  firstKey: string | null;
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
  const floor = pinned || !first ? null : first.i;
  useLayoutEffect(() => keep?.(floor), [keep, floor]);

  return {
    turns,
    shown,
    firstKey: first ? `${turns[first.turn]!.key} ${first.key}` : null,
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
      <Transcript entries={p.entries} turns={rows.turns} shown={rows.shown} running={p.running} working={p.working} waiting={p.waiting} activity={p.activity} runBar={p.runBar} empty={p.empty} todosOpen={p.todosOpen} onTodosOpen={p.onTodosOpen} onRewind={p.onRewind} hover={p.hover} />
      {rows.below ? <div ref={p.end} aria-hidden className="cc-sentinel" /> : p.bottom}
    </>
  );
}

const OwnScroll = forwardRef<ChatScrollHandle, ChatScrollProps>(function OwnScroll(p, ref) {
  const model = useRef<StickModel>(null!);
  model.current ??= new StickModel();
  const rows = useRows(p, () => model.current.pinned);
  const [top, setTop] = useState<HTMLDivElement | null>(null);
  const [end, setEnd] = useState<HTMLDivElement | null>(null);
  const stick = useStickToBottom(model.current, {
    count: p.entries.length,
    firstKey: rows.firstKey,
    lastKey: p.entries[p.entries.length - 1]?.key ?? null,
    resetKey: p.resetKey,
  });
  useNear(stick.scroller, top, p.more || rows.above > 0, rows.up, `${rows.firstKey} ${rows.above} ${p.loadingOlder}`);
  useNear(stick.scroller, end, rows.below, rows.down, rows.shown);
  useImperativeHandle(ref, () => ({ toBottom: stick.toBottom }), [stick.toBottom]);
  const label = stick.unseen > 0 ? `${stick.unseen} new` : p.working ? "Claude is working" : "";
  return (
    <div className="cc-scroll-box">
      <div ref={stick.scrollerRef} className="cc-scroll" data-empty={p.entries.length === 0 ? "" : undefined} data-bars={classicBars() ? "classic" : undefined}>
        <div ref={stick.contentRef} className="cc-column">
          <Column {...p} rows={rows} top={setTop} end={setEnd} />
        </div>
      </div>
      {!stick.pinned && (
        <Button variant="glass" size="sm" className="cc-jump" leadingIcon={<ArrowDownIcon size={14} weight="semibold" />} aria-label={label ? `${label}, scroll to the latest` : "Scroll to the latest"} onClick={() => stick.toBottom({ smooth: true })}>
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
function classicBars(): boolean {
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
  const rows = useRows(p, () => shell?.conversation?.following ?? true);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [top, setTop] = useState<HTMLDivElement | null>(null);
  const [end, setEnd] = useState<HTMLDivElement | null>(null);
  const root = useMemo(() => scrollerOf(content), [content]);
  const follow = useRef(p.onFollow);
  follow.current = p.onFollow;
  useImperativeHandle(ref, () => ({ toBottom: () => follow.current?.() }), []);
  useNear(root, top, p.more || rows.above > 0, rows.up, `${rows.firstKey} ${rows.above} ${p.loadingOlder}`);
  useNear(root, end, rows.below, rows.down, rows.shown);

  // Rows on top change: the line at the top edge is remembered while the document still shows the old
  // ones, and put back once the new ones are in. At the end the shell's own glue does it.
  const prev = useRef(rows.firstKey);
  const anchor = useRef<Anchor | null>(null);
  const change = prev.current !== null && prev.current !== rows.firstKey && !(shell?.conversation?.following ?? true);
  anchor.current = change && root && content ? holdLine(root, content) : null;
  useLayoutEffect(() => {
    prev.current = rows.firstKey;
    if (root && content && anchor.current) root.scrollTop += moved(root, content, anchor.current);
    anchor.current = null;
  }, [root, content, rows.firstKey]);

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
