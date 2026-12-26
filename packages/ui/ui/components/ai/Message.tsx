/**
 * Messages: Fluid Goo's `ChatMessage`, `ChatAction` and `Divider`.
 *
 *  ours                     Fluid Goo
 *  UserBubble            →  ChatMessage role="user" (Messages bubble with tail); `time` → the receipt
 *                           under it; long messages still fold to `clip` with "Show all"
 *  AssistantMessage      →  ChatMessage role="assistant" variant="plain" (set text, no bubble),
 *                           without the sparkles mark (our assistant's face is the orb in the header)
 *  MessageActions        →  a row of ChatAction (copy morphs to a check, retry, feedback thumbs)
 *  ChatDivider           →  Divider with a label
 *
 * Spacing between messages stays with the screen (its gap), so the message's own top margin is
 * dropped. `animate` is moot: Fluid Goo animates sent bubbles only inside its ChatThread.
 */
import { Volume2, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { ArrowClockwiseIcon, ChatAction, ChatMessage, CheckmarkIcon, ChevronDownIcon, CopyIcon, Divider, HandThumbsDownFillIcon, HandThumbsDownIcon, HandThumbsUpFillIcon, HandThumbsUpIcon } from 'fluid-goo';

/** The user's message. `clip` = max height before it folds (px). */
export interface UserBubbleProps {
  children: ReactNode; attachments?: ReactNode; time?: string; clip?: number; animate?: boolean; className?: string;
}

/** The assistant's answer: no bubble. Optional header (trace), body, footer (sources, actions). */
export interface AssistantMessageProps { header?: ReactNode; children: ReactNode; footer?: ReactNode; className?: string }

export type Feedback = 'up' | 'down' | null;

/**
 * Quiet action row: copy (morphs to a check), retry, read aloud, feedback.
 * The icons draw at 30px but keep a 44px touch target. `meta` is a faint
 * line at the end (model, tokens, time) — trust signals, not decoration.
 */
export interface MessageActionsProps {
  text?: string; onRetry?: () => void; onSpeak?: () => void; feedback?: Feedback; onFeedback?: (f: Feedback) => void; meta?: ReactNode;
  extra?: { label: string; Icon: LucideIcon; onClick: () => void }[];
  className?: string;
}

const HIT = "relative after:absolute after:-inset-[7px] after:content-['']";

export function UserBubble({ children, attachments, time, clip = 176, className }: UserBubbleProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(0);
  useLayoutEffect(() => { const el = ref.current; if (el) { setFull(el.scrollHeight); setLong(el.scrollHeight > clip + 24); } }, [children, clip]);
  return (
    <div className={cn('flex flex-col items-end gap-1.5', className)}>
      {attachments && <div className="flex flex-wrap justify-end gap-1.5">{attachments}</div>}
      <ChatMessage role="user" meta={time} className="selectable !mt-0 w-full">
        <div ref={ref} className={cn('overflow-hidden transition-[max-height] duration-500', long && !open && '[mask-image:linear-gradient(180deg,#000_55%,transparent)]')}
          style={{ maxHeight: long ? (open ? full : clip) : undefined }}>
          {children}
        </div>
        {long && (
          <button type="button" onClick={() => setOpen(!open)} className="-mb-1 flex h-7 items-center gap-1 opacity-80 hover:opacity-100" style={{ fontSize: 'var(--fg-text-footnote)' }}>
            {open ? 'Show less' : 'Show all'}
            <ChevronDownIcon size={11} weight="semibold" style={{ transition: 'rotate .3s', rotate: open ? '180deg' : '0deg' }} />
          </button>
        )}
      </ChatMessage>
    </div>
  );
}

export function AssistantMessage({ header, children, footer, className }: AssistantMessageProps) {
  return (
    <ChatMessage role="assistant" variant="plain" avatar={false} className={cn('selectable !mt-0 max-w-[660px]', className)}>
      {header}
      {children}
      {footer && <div className="mt-3 space-y-2.5">{footer}</div>}
    </ChatMessage>
  );
}

export function MessageActions({ text, onRetry, onSpeak, feedback, onFeedback, meta, extra, className }: MessageActionsProps) {
  const [copied, setCopied] = useState(false);
  const act = (fn: () => void) => () => { haptic('select'); fn(); };
  return (
    <div className={cn('-ml-1.5 flex items-center gap-0.5', className)}>
      {text !== undefined && (
        <ChatAction label={copied ? 'Copied' : 'Copy'} className={cn(HIT, copied && 'is-done')}
          onClick={async () => { try { await navigator.clipboard.writeText(text); } catch { /* insecure context */ } haptic('success'); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }}>
          {copied ? <CheckmarkIcon key="ok" size={16} weight="semibold" /> : <CopyIcon key="copy" size={16} />}
        </ChatAction>
      )}
      {onRetry && <ChatAction label="Retry" className={HIT} onClick={act(onRetry)}><ArrowClockwiseIcon size={16} /></ChatAction>}
      {onSpeak && <ChatAction label="Read aloud" className={HIT} onClick={act(onSpeak)}><Volume2 size={16} strokeWidth={1.75} /></ChatAction>}
      {onFeedback && (
        <>
          <ChatAction label="Good answer" pressed={feedback === 'up'} className={HIT} onClick={act(() => onFeedback(feedback === 'up' ? null : 'up'))}>
            {feedback === 'up' ? <HandThumbsUpFillIcon size={16} /> : <HandThumbsUpIcon size={16} />}
          </ChatAction>
          <ChatAction label="Bad answer" pressed={feedback === 'down'} className={HIT} onClick={act(() => onFeedback(feedback === 'down' ? null : 'down'))}>
            {feedback === 'down' ? <HandThumbsDownFillIcon size={16} /> : <HandThumbsDownIcon size={16} />}
          </ChatAction>
        </>
      )}
      {extra?.map((x) => <ChatAction key={x.label} label={x.label} className={HIT} onClick={act(x.onClick)}><x.Icon size={16} strokeWidth={1.75} /></ChatAction>)}
      {meta && <span className="ml-1.5 truncate" style={{ color: 'var(--fg-label-tertiary)', fontSize: 'var(--fg-text-caption2)' }}>{meta}</span>}
    </div>
  );
}

export function ChatDivider({ children }: { children: ReactNode }) {
  return <Divider label={children} spacing={5} />;
}
