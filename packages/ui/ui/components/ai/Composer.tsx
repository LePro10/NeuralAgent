/**
 * Composer, SendButton and ComposerDock.
 *
 * Fluid Goo's `ChatComposer` does not fit our contract (no attachments, send needs text, no
 * handle with `setText`/`addFiles`, Enter always sends, the dictate button cannot swap the field
 * for a live waveform), so this renders the same markup and classes (`fg-composer*`) and keeps
 * our behaviour:
 *
 *  ours                         Fluid Goo
 *  + attach pull-down        →  round glass "+" (`fg-composer__round`) opening a `Menu` (top-start)
 *  attachment tiles          →  `fg-agent-composer__attachment` chips above the field
 *  glass pill, grows 5 rows  →  `fg-composer__field` capsule, height on the goo spring
 *  send / stop + ring        →  `fg-composer__send` (+ `is-stop`), rim light while `busy`
 *  mic (dictation)           →  `fg-composer__dictate` (mic symbol; stop square while recording)
 *  voice-mode orb            →  a round glass button after the field holding our AssistantOrb
 *
 * `progress` has no Fluid Goo counterpart in the composer (its busy rim light is indeterminate);
 * the standalone SendButton still draws the ring.
 */
import { Camera } from 'lucide-react';
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { cn } from '../../lib/cn';
import { haptic } from '../../lib/haptics';
import { useFinePointer, useKeyboardOpen } from '../../lib/hooks';
import { AssistantOrb } from './AssistantOrb';
import { Waveform } from './Waveform';
import { MicIcon, Menu, PlusIcon, PhotoIcon, DocIcon, ArrowUpIcon, StopFillIcon, XmarkIcon, DocTextIcon, fileSymbolFor, formatBytes, springs, useSpring } from 'fluid-goo';

export type Attachment =
  | { id: number; kind: 'file'; file: File; url?: string }
  | { id: number; kind: 'text'; name: string; text: string };

export interface ComposerHandle {
  focus: () => void;
  setText: (t: string) => void;
  addFiles: (files: File[]) => void;
}

export interface ComposerProps {
  /** Return false to refuse (text and attachments stay). */
  onSend: (text: string, attachments: Attachment[]) => void | boolean;
  placeholder?: string;
  /** A reply is streaming: shows Stop (with a running ring) while the field is empty. */
  busy?: boolean;
  /** 0–1 progress of the reply, if known — draws the ring instead of the spinning arc. */
  progress?: number;
  onStop?: () => void;
  /** Shows the voice-mode orb. */
  onVoice?: () => void;
  /** Hero variant: no attach button, darker and lighter-weight. */
  compact?: boolean;
  /** Allow attachments (default true unless compact). */
  attachments?: boolean;
  /** Browser dictation, where available (default true). */
  dictation?: boolean;
  maxRows?: number;
  disabled?: boolean;
  defaultValue?: string;
  onTextChange?: (t: string) => void;
  autoFocus?: boolean;
  ref?: Ref<ComposerHandle>;
  className?: string;
}

/** From here on, pasted text becomes a card. */
const LONG_CHARS = 2500;
const LONG_LINES = 40;
/** Enlarges a small round target to 44px without moving it. */
const HIT = "relative after:absolute after:-inset-[7px] after:content-['']";

let nextId = 1;

type Recognition = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void };
const RecognitionClass = (): (new () => Recognition) | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export function Composer({ onSend, placeholder = 'Ask anything', busy, onStop, onVoice, compact, attachments: allowFiles = !compact, dictation = true, maxRows = 5, disabled, defaultValue = '', onTextChange, autoFocus, ref, className }: ComposerProps) {
  const [text, setText] = useState(defaultValue);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [recording, setRecording] = useState(false);
  const [drag, setDrag] = useState(false);
  const [multiline, setMultiline] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const placed = useRef(false);
  const recognition = useRef<Recognition | null>(null);
  const fine = useFinePointer();
  const canDictate = dictation && !!RecognitionClass();
  const state = useRef({ text, files });
  state.current = { text, files };

  useEffect(() => { onTextChange?.(text); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const f of state.current.files) if (f.kind === 'file' && f.url) URL.revokeObjectURL(f.url); recognition.current?.stop(); }, []);

  // Grows on Fluid Goo's goo spring, like its ChatComposer.
  const height = useSpring(0, springs.goo, (v) => { if (area.current) area.current.style.height = `${v}px`; });
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) { placed.current = false; return; }
    const cs = getComputedStyle(el);
    const line = parseFloat(cs.lineHeight) || 22;
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const prev = el.style.height;
    el.style.height = '0px';
    const natural = el.scrollHeight;
    el.style.height = prev;
    const max = line * maxRows + pad;
    const target = Math.min(natural, max);
    el.style.overflowY = natural > max + 1 ? 'auto' : 'hidden';
    setMultiline(natural > line + pad + 2);
    if (!placed.current) { placed.current = true; height.jump(target); el.style.height = `${target}px`; }
    else if (Math.abs(height.getTarget() - target) > 0.5) height.set(target);
  }, [text, maxRows, recording]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (list: Attachment[]) => { if (list.length) { haptic('select'); setFiles((f) => [...f, ...list]); } };
  const addFiles = (fs: File[]) => add(fs.map((file) => ({ id: nextId++, kind: 'file' as const, file, url: file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined })));
  const remove = (id: number) => setFiles((f) => { const x = f.find((a) => a.id === id); if (x?.kind === 'file' && x.url) URL.revokeObjectURL(x.url); return f.filter((a) => a.id !== id); });

  useImperativeHandle(ref, () => ({ focus: () => area.current?.focus(), setText, addFiles }), []); // eslint-disable-line react-hooks/exhaustive-deps

  const canSend = !!text.trim() || files.length > 0;
  const send = () => {
    const { text: t, files: f } = state.current;
    if (!t.trim() && !f.length) return;
    if (onSend(t.trim(), f) === false) return;
    haptic('heavy');
    setText('');
    setFiles([]);
  };

  const startRec = () => {
    const K = RecognitionClass();
    if (!K) return;
    const r = new K();
    r.lang = navigator.language || 'en-US';
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let heard = '';
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) heard += e.results[i][0].transcript;
      if (heard.trim()) setText((t) => (t ? `${t.trimEnd()} ` : '') + heard.trim());
    };
    r.onend = r.onerror = () => { setRecording(false); recognition.current = null; };
    recognition.current = r;
    try { r.start(); setRecording(true); } catch { recognition.current = null; }
  };
  const stopRec = () => { recognition.current?.stop(); setRecording(false); requestAnimationFrame(() => area.current?.focus()); };

  const pick = (kind: 'image' | 'doc' | 'camera') => {
    const input = document.createElement('input');
    input.type = 'file';
    if (kind === 'camera') { input.accept = 'image/*'; input.setAttribute('capture', 'environment'); } else input.multiple = true;
    if (kind === 'image') input.accept = 'image/*';
    input.onchange = () => addFiles(Array.from(input.files ?? []));
    input.click();
  };

  const onPaste = (e: React.ClipboardEvent) => {
    if (!allowFiles) return;
    let fs = Array.from(e.clipboardData.files ?? []);
    if (!fs.length) fs = Array.from(e.clipboardData.items ?? []).filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter((f): f is File => !!f);
    if (fs.length) { e.preventDefault(); addFiles(fs); return; }
    const raw = e.clipboardData.getData('text/plain');
    if (raw.length > LONG_CHARS || raw.split('\n').length > LONG_LINES) { e.preventDefault(); add([{ id: nextId++, kind: 'text', name: 'Pasted text', text: raw }]); }
  };

  const showStop = !!busy && !canSend && !!onStop;
  const showSend = (canSend || showStop) && !recording;
  const attachItems = [
    ...(!fine ? [{ label: 'Take photo', icon: <Camera size={16} strokeWidth={1.75} />, onSelect: () => pick('camera') }] : []),
    { label: 'Photo', icon: <PhotoIcon />, onSelect: () => pick('image') },
    { label: 'File', icon: <DocIcon />, onSelect: () => pick('doc') },
  ];

  return (
    <div className={cn('relative flex min-w-0 flex-col', className)}
      onDragOver={(e) => { if (allowFiles && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
      onDrop={(e) => { if (!allowFiles) return; e.preventDefault(); setDrag(false); addFiles(Array.from(e.dataTransfer.files)); }}>
      {files.length > 0 && (
        <ul data-no-swipe className={cn('fg-agent-composer__attachments', allowFiles && 'pl-12')} aria-label="Attachments">
          {files.map((a) => {
            const name = a.kind === 'file' ? a.file.name || 'File' : a.name;
            const Sym = a.kind === 'text' ? DocTextIcon : fileSymbolFor(name);
            return (
              <li key={a.id} className="fg-agent-composer__attachment">
                <span className="fg-agent-composer__attachment-thumb" aria-hidden="true">{a.kind === 'file' && a.url ? <img src={a.url} alt="" /> : <Sym />}</span>
                <span className="fg-agent-composer__attachment-text">
                  <span className="fg-agent-composer__attachment-name" title={name}>{name}</span>
                  <span className="fg-agent-composer__attachment-size">{a.kind === 'file' ? formatBytes(a.file.size) : `${a.text.split('\n').length.toLocaleString('en')} lines`}</span>
                </span>
                <button type="button" className={cn('fg-agent-composer__unattach', "after:absolute after:-inset-3 after:content-['']")} aria-label={`Remove ${name}`} onClick={() => remove(a.id)}>
                  <XmarkIcon size={10} weight="bold" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <form className={cn('fg-composer', busy && 'is-busy', canSend && 'has-text', multiline && 'is-multiline', disabled && 'is-disabled')}
        onSubmit={(e) => { e.preventDefault(); if (showStop) { haptic('select'); onStop!(); } else send(); }}>
        <div className="fg-composer__bar">
          {allowFiles && (
            <Menu aria-label="Attach" placement="top-start" items={attachItems}
              trigger={
                <button type="button" aria-label="Attach" title="Attach" disabled={disabled} onClick={() => haptic('select')} className={cn('fg-composer__round fg-material', "relative after:absolute after:-inset-0.5 after:content-['']")}>
                  <PlusIcon size={19} weight="medium" />
                </button>
              } />
          )}
          <div className={cn('fg-composer__field fg-material', drag && 'shadow-[inset_0_0_0_1px_var(--fg-accent),0_0_0_3px_color-mix(in_oklab,var(--fg-accent)_18%,transparent)]')}>
            <span className="fg-composer__glow" aria-hidden="true"><i /></span>
            <span className="fg-composer__ring" aria-hidden="true" />
            {recording ? (
              <div className="flex h-10 min-w-0 flex-1 items-center gap-2.5 pr-[46px] pl-4">
                <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full" style={{ background: 'var(--fg-system-red)' }} />
                <Waveform className="flex-1" bars={36} height={18} color="var(--fg-label)" />
                <RecTimer />
              </div>
            ) : (
              <textarea ref={area} rows={1} value={text} disabled={disabled} autoFocus={autoFocus}
                className="fg-composer__input"
                placeholder={placeholder} aria-label={placeholder}
                onChange={(e) => setText(e.target.value)}
                onPaste={onPaste}
                // Enter sends only with a real keyboard; on phones it is a new line and the button sends.
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229 && fine) { e.preventDefault(); send(); } }} />
            )}
            <div className="fg-composer__trailing">
              {canDictate && (
                <button type="button" className={cn('fg-composer__dictate', HIT, !showSend && 'is-visible')}
                  aria-label={recording ? 'Stop dictation' : 'Dictate'} title={recording ? 'Stop dictation' : 'Dictate'}
                  tabIndex={showSend ? -1 : 0} aria-hidden={showSend || undefined} disabled={disabled}
                  style={recording ? { color: 'var(--fg-system-red)', background: 'color-mix(in oklab, var(--fg-system-red) 15%, transparent)' } : undefined}
                  onClick={() => { haptic('select'); if (recording) stopRec(); else startRec(); }}>
                  {recording ? <StopFillIcon size={12} /> : <MicIcon size={18} weight="semibold" />}
                </button>
              )}
              <button type="submit" className={cn('fg-composer__send', HIT, showSend && 'is-visible', showStop && 'is-stop')}
                aria-label={showStop ? 'Stop reply' : 'Send'} title={showStop ? 'Stop reply' : 'Send'}
                disabled={!showSend} aria-hidden={!showSend || undefined} tabIndex={showSend ? undefined : -1}>
                <span key={showStop ? 'stop' : 'send'} className="fg-composer__glyph">{showStop ? <StopFillIcon size={14} /> : <ArrowUpIcon size={17} weight="bold" />}</span>
              </button>
            </div>
          </div>
          {onVoice && !recording && !canSend && (
            <button type="button" aria-label="Voice mode" title="Talk" disabled={disabled} onClick={() => { haptic('select'); onVoice(); }}
              className={cn('fg-composer__round fg-material orb-trigger', "relative after:absolute after:-inset-0.5 after:content-['']")}>
              <AssistantOrb size={24} state="rest" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/**
 * Send ⇄ stop on its own: Fluid Goo's send button (`fg-composer__send`, stop square while a reply
 * runs) with a thin ring in the accent while `busy` (real `progress` 0–1 if given).
 */
export function SendButton({ mode, busy, progress, onClick, className }: {
  mode: 'send' | 'stop'; busy?: boolean; progress?: number; onClick: () => void; className?: string;
}) {
  const ring = busy || mode === 'stop';
  const p = progress === undefined ? undefined : Math.max(0, Math.min(1, progress));
  return (
    <span className={cn('relative grid h-9 w-9 shrink-0 place-items-center', className)}>
      <button type="button" aria-label={mode === 'stop' ? 'Stop reply' : 'Send'} title={mode === 'stop' ? 'Stop reply' : 'Send'} onClick={onClick}
        className={cn('fg-composer__send is-visible', HIT, mode === 'stop' && 'is-stop')}>
        <span key={mode} className="fg-composer__glyph">{mode === 'stop' ? <StopFillIcon size={14} /> : <ArrowUpIcon size={17} weight="bold" />}</span>
      </button>
      {ring && (
        <svg viewBox="0 0 36 36" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full -rotate-90">
          <circle cx="18" cy="18" r="17" fill="none" stroke="var(--fg-separator)" strokeWidth="1.25" />
          {p === undefined
            ? <circle cx="18" cy="18" r="17" fill="none" stroke="var(--fg-accent)" strokeWidth="1.25" strokeLinecap="round" pathLength={1} strokeDasharray="0.22 0.78" className="origin-center animate-[spin_1.2s_linear_infinite] [transform-box:fill-box]" />
            : <circle cx="18" cy="18" r="17" fill="none" stroke="var(--fg-accent)" strokeWidth="1.25" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - p} style={{ transition: 'stroke-dashoffset .3s linear' }} />}
        </svg>
      )}
    </span>
  );
}

function RecTimer() {
  const [s, setS] = useState(0);
  useEffect(() => { const t = window.setInterval(() => setS((v) => v + 1), 1000); return () => window.clearInterval(t); }, []);
  return <span className="shrink-0 tabular-nums" style={{ color: 'var(--fg-label-secondary)', fontSize: 'var(--fg-text-caption1)' }}>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

/**
 * Bottom dock for a chat, as Fluid Goo's ChatThread docks its composer: the glass composer floats
 * over the conversation (no fade to a solid colour, which would hide the backdrop), above the tab
 * bar, or 8px above the on-screen keyboard.
 */
export function ComposerDock({ children, className }: { children: ReactNode; className?: string }) {
  const keyboard = useKeyboardOpen();
  return (
    <div className={cn('pointer-events-none absolute inset-x-0 bottom-0 z-20', className)}
      style={{ paddingBottom: keyboard ? 8 : 'calc(var(--tabbar-space) + 6px)' }}>
      <div className="pointer-events-auto relative mx-auto w-full max-w-[760px] px-3">{children}</div>
    </div>
  );
}
