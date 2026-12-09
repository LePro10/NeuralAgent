/**
 * The terminal's text as plain, selectable text: phones cannot select in xterm's canvas, so this
 * sheet shows scrollback + screen (a snapshot, colours stripped, wrapped rows joined) where the
 * system's long-press selection works, with "Copy all" and "Copy screen".
 */
import { useLayoutMode } from "@neuralagent/ui";
import { Button, CopyIcon, DisplayIcon, Drawer, EmptyState, TerminalIcon } from "fluid-goo";
import { useLayoutEffect, useRef } from "react";
import { copyWithToast } from "../lib/clipboard";
import { usePlatform } from "../lib/store";
import type { TerminalText } from "../lib/termtext";
import { useBackCloses } from "./phone/overlay";

const EVENT = "na-terminal-text";

/** Opens the text sheet of the terminal showing `sid` (KeyBar, menus). */
export const showTerminalText = (sid: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: sid }));

/** Calls `open` when someone asks for the text of `sid`. */
export function onShowTerminalText(sid: string, open: () => void): () => void {
  const on = (e: Event) => (e as CustomEvent<string>).detail === sid && open();
  window.addEventListener(EVENT, on);
  return () => window.removeEventListener(EVENT, on);
}

/** The nearest ancestor that scrolls (the drawer's body). */
function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let e = el?.parentElement ?? null; e; e = e.parentElement) {
    const y = getComputedStyle(e).overflowY;
    if ((y === "auto" || y === "scroll") && e.scrollHeight > e.clientHeight) return e;
  }
  return null;
}

/** A drawer: from the bottom on a phone (one large detent), from the side on the desktop. */
export function TerminalTextSheet({ open, text, onClose }: { open: boolean; text: TerminalText | null; onClose: () => void }) {
  const platform = usePlatform();
  const phone = useLayoutMode() === "phone";
  const pre = useRef<HTMLPreElement>(null);
  useBackCloses(open && phone, onClose);

  // Newest output first in view: scroll the drawer to the end once the text is in.
  // The drawer settles into its detent over a few frames (its body changes size as it does), so
  // keep pinning the end for a moment, until the reader touches or scrolls it themselves.
  useLayoutEffect(() => {
    if (!open || !text) return;
    let f = 0;
    let frames = 0;
    const stop = () => cancelAnimationFrame(f);
    const toEnd = () => {
      const sc = scrollerOf(pre.current);
      if (sc) sc.scrollTop = sc.scrollHeight;
      if (++frames < 45) f = requestAnimationFrame(toEnd);
    };
    toEnd();
    const opts = { capture: true, passive: true } as const;
    for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"]) window.addEventListener(ev, stop, opts);
    return () => {
      stop();
      for (const ev of ["wheel", "touchstart", "pointerdown", "keydown"]) window.removeEventListener(ev, stop, opts);
    };
  }, [open, text]);

  const copy = (s: string) => void copyWithToast(s, platform);
  // Two labels side by side fit a 360 px phone only without their symbols.
  const footer = (
    <div className="na-termtext__actions">
      <Button variant="soft" size="md" leadingIcon={phone ? undefined : <DisplayIcon />} fullWidth onClick={() => copy(text?.screen ?? "")}>
        Copy screen
      </Button>
      <Button variant="primary" size="md" leadingIcon={phone ? undefined : <CopyIcon />} fullWidth onClick={() => copy(text?.all ?? "")}>
        Copy all
      </Button>
    </div>
  );

  return (
    <Drawer
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Terminal text"
      description={text?.truncated ? `The last ${text.lines.toLocaleString()} lines` : undefined}
      footer={footer}
      {...(phone ? { side: "bottom" as const, detents: ["large"] } : { side: "right" as const, size: "lg" as const })}
      className="na-reading-drawer"
    >
      {text && !text.all ? (
        <EmptyState size="sm" icon={<TerminalIcon />} title="No output yet" />
      ) : (
        <pre ref={pre} className="na-termtext selectable">
          {text?.all}
        </pre>
      )}
    </Drawer>
  );
}
