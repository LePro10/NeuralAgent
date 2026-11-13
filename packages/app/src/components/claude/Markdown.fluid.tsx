/**
 * Markdown in the fluid design (D94): Fluid Goo's own `Markdown` (headings, lists, task lists,
 * tables, quotes, inline code) with fenced code as Fluid Goo's `CodeBlock`, and Copy as its
 * `ChatAction`. Links open in the system browser like in the neural renderer (a click on any
 * link inside is caught and handed to the platform), never inside the app's window.
 *
 *  ours                 Fluid Goo
 *  Markdown             Markdown (compact → callout size)
 *  CodeBlock            CodeBlock (copy built in, wrap off; long code scrolls inside 28em)
 *  CopyButton           ChatAction with CopyIcon → CheckmarkIcon (withLabel adds the word)
 */
import { cn } from "@neuralagent/ui";
import { ChatAction, CheckmarkIcon, CodeBlock as GooCodeBlock, CopyIcon, Markdown as GooMarkdown } from "fluid-goo";
import { memo, useState, type MouseEvent } from "react";
import { writeClipboard } from "../../lib/clipboard";
import { usePlatform } from "../../lib/store";

const LONG = 24;

export function FluidCodeBlock({ code, lang }: { code: string; lang?: string; bare?: boolean }) {
  const long = code.split("\n").length > LONG;
  return <GooCodeBlock code={code.replace(/\n$/, "")} language={lang || undefined} className="cv-thin my-1 min-w-0" style={long ? { maxHeight: "28em", overflow: "auto" } : undefined} />;
}

export const FluidMarkdown = memo(function FluidMarkdown({ text, compact, streaming }: { text: string; compact?: boolean; streaming?: boolean }) {
  const platform = usePlatform();
  const onClick = (e: MouseEvent) => {
    const a = (e.target as Element).closest("a[href]");
    if (!a) return;
    e.preventDefault();
    platform.openExternal(a.getAttribute("href")!);
  };
  return (
    <GooMarkdown
      streaming={streaming}
      onClickCapture={onClick}
      renderCode={(code, lang) => <FluidCodeBlock code={code} lang={lang} />}
      className={cn("selectable min-w-0 [overflow-wrap:anywhere]")}
      style={compact ? { fontSize: "var(--fg-text-callout)" } : undefined}
    >
      {text}
    </GooMarkdown>
  );
});

export function FluidCopyButton({ text, label = "Copy", withLabel, className }: { text: string; label?: string; withLabel?: boolean; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = (e: MouseEvent) => {
    e.stopPropagation();
    void writeClipboard(text).then((ok) => {
      if (!ok) return;
      setDone(true);
      setTimeout(() => setDone(false), 1400);
    });
  };
  if (withLabel) {
    return (
      <button type="button" aria-label={done ? "Copied" : label} title={label} onClick={copy} className={cn("fg-chat-action flex w-auto items-center gap-1.5 px-2", className)}>
        {done ? <CheckmarkIcon size={14} weight="semibold" /> : <CopyIcon size={14} />}
        <span style={{ fontSize: "var(--fg-text-footnote)" }}>{done ? "Copied" : "Copy"}</span>
      </button>
    );
  }
  return (
    <ChatAction label={done ? "Copied" : label} onClick={copy} className={cn(done && "is-done", className)}>
      {done ? <CheckmarkIcon size={15} weight="semibold" /> : <CopyIcon size={15} />}
    </ChatAction>
  );
}
