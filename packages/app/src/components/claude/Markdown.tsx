/**
 * Markdown as the library sets it (`Markdown` from Fluid Goo: headings, lists, task lists,
 * tables, quotes, inline code, fenced code as its `CodeBlock`). Links never open inside the
 * app's window: a click on one is handed to the platform (the system browser). In a chat, a link
 * to a file (`docs/plan.md`, `src/a.ts:42`) shows it in Files.
 */
import { Markdown as GooMarkdown, type MarkdownImage } from "fluid-goo";
import { memo, useCallback, useContext, useMemo, type MouseEvent, type ReactNode } from "react";
import { writeClipboard } from "../../lib/clipboard";
import { usePlatform } from "../../lib/store";
import { linkedPlace, relativeLinks } from "../files/model";
import { CwdContext, ShowPlaceContext } from "./cwd";

/** Click handler (capture) for anything that renders links from a conversation. */
export function useExternalLinks() {
  const platform = usePlatform();
  const cwd = useContext(CwdContext);
  const show = useContext(ShowPlaceContext);
  return useCallback(
    (e: MouseEvent) => {
      const a = (e.target as Element).closest("a[href]");
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute("href")!;
      const place = show && cwd ? linkedPlace(cwd, href) : null;
      if (show && place) show(place);
      else platform.openExternal(href);
    },
    [platform, cwd, show],
  );
}

/** A chat's text, its links to files written so that the library follows them. */
export function useLinked(text: string): string {
  const chat = !!useContext(ShowPlaceContext);
  return useMemo(() => (chat ? relativeLinks(text) : text), [chat, text]);
}

/** `renderImage`: pictures in the text (a file's own, in the files pane); without it they stay links. */
export const Markdown = memo(function Markdown({ text, compact, streaming, renderImage }: { text: string; compact?: boolean; streaming?: boolean; renderImage?: (image: MarkdownImage) => ReactNode }) {
  const onLink = useExternalLinks();
  const linked = useLinked(text);
  return (
    <GooMarkdown streaming={streaming} renderImage={renderImage} onClickCapture={onLink} className={compact ? "cc-md cc-md--compact" : "cc-md"}>
      {linked}
    </GooMarkdown>
  );
});

/** Writes text to the clipboard (lib/clipboard: native shell, Clipboard API, textarea fallback). */
export const copyText = (text: string): Promise<boolean> => writeClipboard(text);

/** Markdown without its syntax, for "Copy" (Copy as Markdown keeps it). */
export function plainText(src: string): string {
  return src
    .replace(/^\s*(```+|~~~+)[^\n]*\n?/gm, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+\[( |x)\]\s+/gim, "- ")
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, "$1$2")
    .replace(/(?<![\w*])\*([^*\s][^*]*?)\*(?!\w)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)")
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
