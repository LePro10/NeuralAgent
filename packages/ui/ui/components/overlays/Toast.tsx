/**
 * Toasts (D96): the app's way to raise one, on Fluid Goo's one toast stack. `FluidApp` (DesignRoot)
 * mounts the one Toaster; where it sits on the desktop and the phone is the app's toasts.css.
 *
 *   toast('Saved', { tone: 'success' });
 *   toast('Story deleted', { undo: () => restore(id) });
 *   const t = toast.loading('Uploading 3 files…', { glyph: 'upload' }); … t.update('Uploaded', { tone: 'success' });
 *
 * On a phone a toast comes loose from the control that was just used, or from what `from` names (an
 * agent's row), and falls back into it. In the window it comes up at its own place: the way there
 * crossed the whole sidebar. What the app adds: the same text without an action, and what is `about`
 * the same thing, shows once while it is up; `desktopOnly` toasts (an agent "finished": the phone has its inbox for that) are not
 * shown in the phone shell; errors and toasts with an action stay longer.
 */
import { toast as gooToast, type StatusGlyphKind } from 'fluid-goo';

export type ToastTone = 'neutral' | 'success' | 'danger' | 'loading';

export interface ToastOptions {
  /** A second, quieter line under the words. */
  detail?: string;
  /** One trailing action ("Undo" unless `actionLabel` says otherwise). */
  undo?: () => void;
  actionLabel?: string;
  tone?: ToastTone;
  /** What is being done, as a small symbol that moves while it runs and ends in a check. */
  glyph?: StatusGlyphKind;
  /** 0 to 1 while loading: how far the work has come. */
  progress?: number;
  /** What the message is about (default: the control used just now); on a phone it comes loose from there. */
  from?: Element | (() => Element | null) | null;
  /** Who or what it is about: a newer one about the same takes the place of the one that is up. */
  about?: string;
  /** Milliseconds; `loading` stays until updated. */
  duration?: number;
  /** Not shown in the phone shell. */
  desktopOnly?: boolean;
}

export interface ToastHandle {
  dismiss: () => void;
  /** New words (and tone) for the same toast, in the same place. */
  update: (text: string, opts?: Omit<ToastOptions, 'from' | 'desktopOnly'>) => void;
}

/** How long a toast stays: longer with an action, longest for an error. */
const MS = 3800;
const durationOf = (o: ToastOptions) => o.duration ?? (o.tone === 'loading' ? Infinity : o.tone === 'danger' ? 6000 : o.undo ? MS + 1200 : MS);

/** Toasts up right now, by what they are about, plain ones by their words: the same shows once. */
const up = new Map<string, number>();
const wordsOf = (text: string, o: ToastOptions) => (o.about ? `about ${o.about}` : o.undo ? '' : `${text}\n${o.detail ?? ''}`);

const inPhoneShell = () => typeof document !== 'undefined' && !!document.querySelector('[data-mode="phone"]');

const looks = (o: ToastOptions) => ({
  description: o.detail,
  tone: !o.tone || o.tone === 'loading' ? ('neutral' as const) : o.tone,
  loading: o.tone === 'loading',
  glyph: o.glyph,
  progress: o.progress,
  duration: durationOf(o),
  action: o.undo ? { label: o.actionLabel ?? 'Undo', onClick: o.undo } : undefined,
});

function raise(text: string, opts: ToastOptions = {}): ToastHandle {
  if (opts.desktopOnly && inPhoneShell()) return { dismiss: () => {}, update: () => {} };
  let words = wordsOf(text, opts);
  const forget = () => {
    if (up.get(words) === id) up.delete(words);
  };
  const there = up.get(words);
  if (there && opts.about) gooToast.update(there, { title: text, ...looks(opts) });
  const id: number =
    there ?? gooToast(text, { ...looks(opts), from: inPhoneShell() ? opts.from : null, onDismiss: () => forget() });
  if (words) up.set(words, id);
  return {
    dismiss: () => gooToast.dismiss(id),
    update: (next, o = {}) => {
      // It is gone (swiped away while the work went on): the end of the work is still worth a word.
      if (!gooToast.update(id, { title: next, ...looks(o) })) return void (o.tone !== 'loading' && raise(next, o));
      forget();
      words = wordsOf(next, o);
      if (words) up.set(words, id);
    },
  };
}

export const toast = Object.assign(raise, {
  success: (text: string, opts: ToastOptions = {}) => raise(text, { ...opts, tone: 'success' }),
  error: (text: string, opts: ToastOptions = {}) => raise(text, { ...opts, tone: 'danger' }),
  loading: (text: string, opts: ToastOptions = {}) => raise(text, { ...opts, tone: 'loading' }),
});

/**
 * @deprecated `FluidApp` (DesignRoot) mounts the one Toaster; this renders nothing. Remove the
 * remaining `<Toaster />` mounts (App.tsx, admin/main.tsx).
 */
export function Toaster(_props: { channel?: string; position?: 'top' | 'bottom' }): null {
  return null;
}
