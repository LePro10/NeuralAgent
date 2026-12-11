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
 */
import type { CvMessage } from "@neuralagent/protocol";
import { ArrowDownIcon, Button } from "fluid-goo";
import { TranscriptNotice } from "fluid-goo/claude-code";
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Entry } from "./entries";
import { firstVisible } from "./stickModel";
import { Transcript, type Activity } from "./Transcript";
import { useStickToBottom } from "./useStickToBottom";

export interface ChatScrollHandle {
  toBottom: (o?: { smooth?: boolean }) => void;
}

export interface ChatScrollProps {
  entries: Entry[];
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

function Column(p: ChatScrollProps & { sentinel: (el: HTMLDivElement | null) => void }) {
  return (
    <>
      <div ref={p.sentinel} aria-hidden className="cc-sentinel" />
      {p.more && (
        <TranscriptNotice kind="info" running={p.loadingOlder} className="cc-older">
          {p.loadingOlder ? "Loading earlier messages" : "Earlier messages"}
        </TranscriptNotice>
      )}
      <Transcript entries={p.entries} running={p.running} working={p.working} waiting={p.waiting} activity={p.activity} runBar={p.runBar} empty={p.empty} todosOpen={p.todosOpen} onTodosOpen={p.onTodosOpen} onRewind={p.onRewind} hover={p.hover} />
      {p.bottom}
    </>
  );
}

const OwnScroll = forwardRef<ChatScrollHandle, ChatScrollProps>(function OwnScroll(p, ref) {
  const stick = useStickToBottom({
    count: p.entries.length,
    firstKey: p.entries[0]?.key ?? null,
    lastKey: p.entries[p.entries.length - 1]?.key ?? null,
    resetKey: p.resetKey,
    more: p.more,
    loadingOlder: p.loadingOlder,
    onNearTop: p.loadOlder,
  });
  useImperativeHandle(ref, () => ({ toBottom: stick.toBottom }), [stick.toBottom]);
  const label = stick.unseen > 0 ? `${stick.unseen} new` : p.working ? "Claude is working" : "";
  return (
    <div className="cc-scroll-box">
      <div ref={stick.scrollerRef} className="cc-scroll" data-empty={p.entries.length === 0 ? "" : undefined} data-bars={classicBars() ? "classic" : undefined}>
        <div ref={stick.contentRef} className="cc-column">
          <Column {...p} sentinel={stick.sentinelRef} />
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
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
  const anchor = useRef<{ key: string; off: number } | null>(null);
  const loadOlder = useRef(p.loadOlder);
  loadOlder.current = p.loadOlder;
  const follow = useRef(p.onFollow);
  follow.current = p.onFollow;
  useImperativeHandle(ref, () => ({ toBottom: () => follow.current?.() }), []);

  // Older history: ask for it when the top comes near.
  useEffect(() => {
    const root = scrollerOf(content);
    if (!root || !sentinel || !p.more || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && loadOlder.current(), { root, rootMargin: "100% 0px 0px 0px" });
    io.observe(sentinel);
    return () => io.disconnect();
  }, [content, sentinel, p.more, p.entries[0]?.key, p.loadingOlder]); // eslint-disable-line react-hooks/exhaustive-deps

  // Loading starts: remember the line at the top edge; once the page is in, put it back there.
  useLayoutEffect(() => {
    const root = scrollerOf(content);
    if (!root || !content) return;
    if (p.loadingOlder) {
      const items = content.querySelectorAll<HTMLElement>("[data-entry]");
      const top = root.getBoundingClientRect().top;
      const i = firstVisible(items.length, (j) => ({ top: items[j]!.getBoundingClientRect().top - top, height: items[j]!.getBoundingClientRect().height }), 0);
      anchor.current = i >= 0 ? { key: items[i]!.dataset.entry!, off: items[i]!.getBoundingClientRect().top - top } : null;
      return;
    }
    const a = anchor.current;
    anchor.current = null;
    const it = a ? content.querySelector<HTMLElement>(`[data-entry="${CSS.escape(a.key)}"]`) : null;
    if (a && it) root.scrollTop += it.getBoundingClientRect().top - root.getBoundingClientRect().top - a.off;
  }, [content, p.loadingOlder, p.entries[0]?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={setContent} className="cc-column cc-column--shell">
      <Column {...p} sentinel={setSentinel} />
    </div>
  );
});

export const ChatScroll = forwardRef<ChatScrollHandle, ChatScrollProps>(function ChatScroll(p, ref) {
  return p.shell ? <ShellScroll ref={ref} {...p} /> : <OwnScroll ref={ref} {...p} />;
});
