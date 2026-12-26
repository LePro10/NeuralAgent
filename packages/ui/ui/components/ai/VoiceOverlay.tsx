/**
 * Voice mode (the call screen): the assistant's orb in the middle, a status word under it, and
 * while the assistant speaks its words run like karaoke: the current phrase lit (a soft accent
 * wash), what was said dims, what comes is faint. 52px controls at the bottom (64px in calls);
 * hang-up is the only red. Fluid Goo has no voice screen, so it is built from its tokens and
 * glass material; the orb stays ours (it is the assistant's face).
 *
 * Render it inside a positioned container (it is `absolute inset-0`) and wrap it in
 * <AnimatePresence> to fade in/out. The orb swells with `level`.
 */
import { motion, useMotionValue, type MotionValue } from 'motion/react';
import { Mic, MicOff, PhoneOff, RotateCw, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { SPRING } from '../../lib/motion';
import { Shimmer } from '../effects/Shimmer';
import { AssistantOrb } from './AssistantOrb';

export type VoiceState = 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface VoiceOverlayProps {
  state: VoiceState;
  /** What the assistant says (full text of the current answer). */
  transcript?: string;
  /** How many words of `transcript` have been spoken — drives the highlight. */
  spokenWords?: number;
  /** What the mic heard from the user (interim). */
  heard?: string;
  muted?: boolean;
  onMute?: () => void;
  onEnd: () => void;
  /** Tap the orb while it speaks/thinks. */
  onInterrupt?: () => void;
  onRetry?: () => void;
  level?: MotionValue<number>;
  label?: string;
  /** Under the label, e.g. the call's running time. */
  subtitle?: ReactNode;
  /** Extra round controls between mute and end (`VoiceControl`, e.g. speaker). */
  controls?: ReactNode;
  /** A phone call: hang-up glyph and captions under the controls. */
  call?: boolean;
  className?: string;
}

const STATUS: Record<VoiceState, string> = { connecting: 'Connecting', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', error: 'Connection lost' };
const GLASS_EDGE = 'inset 0 0 0 1px var(--fg-glass-edge), inset 0 0 10px 0 var(--fg-glass-glow), var(--fg-shadow-md)';
const EYEBROW: CSSProperties = { fontSize: 'var(--fg-text-footnote)', fontWeight: 600, letterSpacing: 'var(--fg-tracking-footnote)', color: 'var(--fg-label-secondary)' };

function phrases(text: string) {
  const parts = text.match(/[^.!?,;:—]+[.!?,;:—]*\s*/g) ?? [text];
  let w = 0;
  return parts.map((p) => { const n = p.trim().split(/\s+/).filter(Boolean).length; const start = w; w += n; return { text: p, start, end: w }; });
}

export function VoiceOverlay({ state, transcript = '', spokenWords = 0, heard, muted, onMute, onEnd, onInterrupt, onRetry, level, label = 'Voice', subtitle, controls, call, className }: VoiceOverlayProps) {
  const fallback = useMotionValue(0);
  const list = useMemo(() => phrases(transcript), [transcript]);
  const current = list.findIndex((p) => spokenWords < p.end);
  const box = useRef<HTMLDivElement>(null);
  const lit = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const b = box.current, l = lit.current;
    if (b && l) b.scrollTo({ top: l.offsetTop - b.clientHeight / 2 + l.offsetHeight / 2, behavior: 'smooth' });
  }, [current]);
  const speaking = state === 'speaking' && !!transcript;
  // It covers the window: the keyboard is in the call, not in what is behind it, and goes back afterwards. On none of its
  // buttons: it can open while somebody types, and the next space would hang up.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const behind = document.getElementById('root');
    if (behind?.contains(root.current)) return root.current?.focus({ preventScroll: true });
    behind?.setAttribute('inert', '');
    root.current?.focus({ preventScroll: true });
    return () => {
      behind?.removeAttribute('inert');
      before?.focus({ preventScroll: true });
    };
  }, []);
  const big = { fontSize: 'var(--fg-text-title2)', lineHeight: 1.4, color: 'var(--fg-label)' } as const;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }} transition={{ duration: 0.2 }}
      ref={root} tabIndex={-1} data-na-covers role="dialog" aria-modal="true" aria-label={call ? `Call with ${label}` : label}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        onEnd();
      }}
      className={cn('absolute inset-0 z-30 flex flex-col items-center overflow-hidden outline-none', className)}
      style={{ background: 'var(--fg-bg)', paddingTop: 'calc(var(--safe-top) + 14px)', paddingBottom: 'calc(var(--safe-bottom) + 24px)' }}>

      {call ? (
        <div className="relative flex w-full max-w-[760px] flex-col items-center gap-0.5 px-5 pt-6 text-center">
          <span style={{ fontSize: 'var(--fg-text-title2)', fontWeight: 700, color: 'var(--fg-label)' }}>{label}</span>
          <span className="tabular-nums" style={{ fontSize: 'var(--fg-text-subhead)', color: 'var(--fg-label-secondary)' }}>{subtitle}</span>
        </div>
      ) : (
        <div className="relative flex w-full max-w-[760px] items-center justify-between px-5">
          <span style={EYEBROW}>{label}</span>
          {state !== 'connecting' && state !== 'error' && <span style={{ fontSize: 'var(--fg-text-caption1)', color: 'var(--fg-label-tertiary)' }}>{speaking ? 'Talk or tap to interrupt' : 'Just talk'}</span>}
        </div>
      )}

      <div className="relative flex min-h-0 w-full max-w-[640px] flex-1 flex-col items-center justify-center px-6">
        <motion.button type="button" aria-label={speaking || state === 'thinking' ? 'Interrupt' : 'Assistant'}
          onClick={() => { if (speaking || state === 'thinking') { haptic('select'); onInterrupt?.(); } }}
          className="rounded-full outline-offset-8" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: state === 'error' ? 0.5 : 1 }} transition={SPRING.soft} whileTap={{ scale: 0.95 }}>
          <AssistantOrb size={184} state={state === 'thinking' || state === 'connecting' ? 'busy' : 'idle'} level={level ?? fallback} className="!h-[min(48vw,184px)] !w-[min(48vw,184px)]" />
        </motion.button>

        <div className="mt-9 flex h-[140px] w-full flex-col items-center text-center">
          {/* A call that connects says so under its name. */}
          {call && state === 'connecting' ? null : state === 'thinking' || state === 'connecting'
            ? <Shimmer className="text-[length:var(--fg-text-footnote)] font-semibold">{STATUS[state]}</Shimmer>
            : <span style={{ ...EYEBROW, ...(state === 'error' ? { color: 'var(--fg-system-red)' } : {}) }}>{muted && state === 'listening' ? 'Muted' : STATUS[state]}</span>}
          {speaking ? (
            <div ref={box} className="fade-y scroller relative mt-2.5 w-full flex-1 font-light" style={big}>
              <p className="py-[1.2em]">
                {list.map((p, i) => (
                  <span key={i} ref={i === current ? lit : undefined} className="px-0.5 transition-colors duration-300 [box-decoration-break:clone] [-webkit-box-decoration-break:clone]"
                    style={i < current ? { color: 'var(--fg-label-secondary)' } : i === current ? { color: 'var(--fg-label)', borderRadius: 'var(--fg-radius-xs)', background: 'color-mix(in oklab, var(--fg-accent) 14%, transparent)' } : { color: 'var(--fg-label-tertiary)' }}>
                    {p.text}
                  </span>
                ))}
              </p>
            </div>
          ) : (
            <p className="mt-2.5 line-clamp-3 font-light" style={big}>
              {state === 'error' ? <span style={{ fontSize: 'var(--fg-text-body)', color: 'var(--fg-label-secondary)' }}>Can’t reach the voice service. Check your connection and try again.</span>
                : muted ? <span style={{ color: 'var(--fg-label-tertiary)' }}>Microphone is off.</span>
                : heard ? <span style={{ color: 'var(--fg-label-secondary)' }}>{heard}</span>
                : state === 'listening' ? <span style={{ color: 'var(--fg-label-tertiary)' }}>Go ahead, I’m listening.</span> : null}
            </p>
          )}
        </div>
      </div>

      <div className={cn('relative flex items-start', call ? 'gap-6' : 'gap-3.5')}>
        {state === 'error'
          ? <VoiceControl label="Try again" caption={call ? 'Retry' : undefined} onClick={() => onRetry?.()}><RotateCw size={21} strokeWidth={1.75} /></VoiceControl>
          : onMute && <VoiceControl label={muted ? 'Unmute' : 'Mute'} caption={call ? 'Mute' : undefined} active={muted} disabled={state === 'connecting'} onClick={onMute}>{muted ? <MicOff size={21} strokeWidth={1.75} /> : <Mic size={21} strokeWidth={1.75} />}</VoiceControl>}
        {controls}
        <span className="flex flex-col items-center gap-1.5">
          <button type="button" aria-label={call ? 'End call' : 'End voice mode'} onClick={() => { haptic('heavy'); onEnd(); }}
            className={cn('grid place-items-center rounded-full transition-[scale,filter] duration-200 hover:brightness-110 active:scale-90', call ? 'h-[64px] w-[64px]' : 'h-[52px] w-[52px]')}
            style={{ background: 'var(--fg-system-red)', color: 'var(--fg-on-solid)', boxShadow: '0 6px 20px -6px var(--fg-system-red)' }}>
            {call ? <PhoneOff size={24} strokeWidth={1.8} /> : <X size={21} strokeWidth={1.75} />}
          </button>
          {call && <span style={{ fontSize: 'var(--fg-text-caption1)', color: 'var(--fg-label-secondary)' }}>End</span>}
        </span>
      </div>
      {call && state !== 'connecting' && state !== 'error' && <span className="relative mt-4" style={{ fontSize: 'var(--fg-text-caption1)', color: 'var(--fg-label-tertiary)' }}>{speaking ? 'Talk or tap the orb to interrupt' : 'Just talk'}</span>}
    </motion.div>
  );
}

/** A round call control (52px, 64px in calls) with an optional caption under it. */
export interface VoiceControlProps { label: string; caption?: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }

/** A round call control as a Fluid Goo glass circle (52px, 64px with a caption). */
export function VoiceControl({ label, caption, active, disabled, onClick, children }: VoiceControlProps) {
  return (
    <span className="flex flex-col items-center gap-1.5">
      <button type="button" aria-label={label} aria-pressed={active} disabled={disabled} onClick={() => { haptic('select'); onClick(); }}
        className={cn('grid place-items-center rounded-full transition-[scale,background-color,color] duration-200 active:scale-90 disabled:opacity-40', !active && 'fg-material', caption ? 'h-[64px] w-[64px]' : 'h-[52px] w-[52px]')}
        style={active ? { background: 'var(--fg-label)', color: 'var(--fg-bg)' } : { color: 'var(--fg-label)', boxShadow: GLASS_EDGE, ['--fg-translucency' as string]: 0.3 }}>
        {children}
      </button>
      {caption && <span style={{ fontSize: 'var(--fg-text-caption1)', color: 'var(--fg-label-secondary)' }}>{caption}</span>}
    </span>
  );
}
