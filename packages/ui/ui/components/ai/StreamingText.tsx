/**
 * StreamingText: Fluid Goo's `Markdown` (full chat markdown, dangling
 * `**`/`` ` `` closed while streaming) with Fluid Goo's breathing caret at the end of the last
 * line. The network bursts are still smoothed word by word (`useSmoothText`, shared).
 *
 * `[n]` citations: Fluid Goo's Markdown has no citation chip; when the source has a link the
 * marker becomes a markdown link, else it stays as text. Words arrive with Markdown's fade, not
 * our per-word colour sweep.
 */
import { cn } from '../../lib/cn';
import type { Source } from './Sources';
import { useSmoothText } from './stream';
import { Markdown } from 'fluid-goo';

export interface StreamingTextProps {
  text: string;
  /** Still streaming: smooth, animate new words, show the caret. */
  live?: boolean;
  smooth?: boolean;
  caret?: boolean;
  sources?: Source[];
  className?: string;
}

export function StreamingText({ text, live = false, smooth = true, caret = true, sources, className }: StreamingTextProps) {
  const smoothed = useSmoothText(text, live);
  let shown = smooth ? smoothed : text;
  if (sources?.length) shown = shown.replace(/\[(\d+)\](?![(:])/g, (m, n: string) => { const href = sources[Number(n) - 1]?.href; return href ? `[${n}](${href})` : m; });
  const showCaret = live && caret;
  return (
    // Fluid Goo draws the caret for `.fg-chat-msg.is-streaming .fg-chat-msg__body > .fg-md`.
    <div className={cn('selectable', showCaret && 'fg-chat-msg is-streaming !m-0 !block', className)} aria-live={live ? 'polite' : undefined} aria-busy={live || undefined}>
      <div className="fg-chat-msg__body">
        {shown ? <Markdown streaming={live}>{shown}</Markdown> : showCaret && <span className="fg-chat-msg__caret" aria-hidden="true" />}
      </div>
    </div>
  );
}
