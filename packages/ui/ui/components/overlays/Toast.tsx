/**
 * Toasts (D96): the app's way to raise one, on Fluid Goo's one toast stack. `FluidApp` (DesignRoot)
 * mounts the one Toaster; where it sits on the desktop and the phone is the app's toasts.css.
 *
 *   toast('Saved', { tone: 'success' });
 *   toast('Story deleted', { undo: () => restore(id) });
 *   const t = toast.loading('Uploading 3 files…'); … t.update('Uploaded', { tone: 'success' });
 *
 * Kept from before: the same text without an action shows once while it is up; `desktopOnly`
 * toasts (an agent "finished": the phone has its inbox for that) are not shown in the phone shell.
 * `update()` with the same tone and action changes the words in place (an upload's progress never
 * flickers); a new tone or action replaces the banner once.
 */
import { Spinner, toast as gooToast } from 'fluid-goo';
import { useSyncExternalStore } from 'react';

export type ToastTone = 'neutral' | 'success' | 'danger' | 'loading';

export interface ToastOptions {
  /** One trailing action ("Undo" unless `actionLabel` says otherwise). */
  undo?: () => void;
  actionLabel?: string;
  tone?: ToastTone;
  /** Milliseconds; `loading` stays until updated. */
  duration?: number;
  /** Not shown in the phone shell. */
  desktopOnly?: boolean;
}

export interface ToastHandle {
  dismiss: () => void;
  /** New words (and tone) for the same toast. */
  update: (text: string, opts?: ToastOptions) => void;
}

/** How long a toast stays: longer with an action, longest for an error. */
const MS = 3800;
const durationOf = (o: ToastOptions) => o.duration ?? (o.tone === 'loading' ? Infinity : o.tone === 'danger' ? 6000 : o.undo ? MS + 1200 : MS);

interface Live {
  text: string;
  tone: ToastTone;
  undo?: () => void;
  actionLabel?: string;
  ms: number;
  goo: number;
  timer?: number;
}

/** Toasts up right now, by our id. Their words are read live by the banner (`Words`). */
const live = new Map<number, Live>();
const subs = new Set<() => void>();
let seq = 0;

function Words({ id }: { id: number }) {
  return useSyncExternalStore(
    (s) => (subs.add(s), () => subs.delete(s)),
    () => live.get(id)?.text ?? '',
    () => live.get(id)?.text ?? '',
  );
}

const inPhoneShell = () => typeof document !== 'undefined' && !!document.querySelector('[data-mode="phone"]');

function forget(id: number) {
  const t = live.get(id);
  if (!t) return;
  window.clearTimeout(t.timer);
  live.delete(id);
}

function show(id: number, text: string, o: ToastOptions) {
  const tone = o.tone ?? 'neutral';
  const ms = durationOf(o);
  const goo = gooToast(<Words id={id} />, {
    tone: tone === 'loading' ? 'neutral' : tone,
    icon: tone === 'loading' ? <Spinner size="sm" /> : undefined,
    duration: ms,
    action: o.undo ? { label: o.actionLabel ?? 'Undo', onClick: o.undo } : undefined,
  });
  const t: Live = { text, tone, undo: o.undo, actionLabel: o.actionLabel, ms, goo };
  if (Number.isFinite(ms)) t.timer = window.setTimeout(() => live.get(id)?.goo === goo && live.delete(id), ms + 600);
  live.set(id, t);
  subs.forEach((s) => s());
}

function raise(text: string, opts: ToastOptions = {}): ToastHandle {
  if (opts.desktopOnly && inPhoneShell()) return { dismiss: () => {}, update: () => {} };
  const same = !opts.undo && [...live.entries()].find(([, t]) => !t.undo && t.text === text);
  const id = same ? same[0] : ++seq;
  if (!same) show(id, text, opts);
  return {
    dismiss: () => {
      const t = live.get(id);
      if (t) gooToast.dismiss(t.goo);
      forget(id);
    },
    update: (next, o = {}) => {
      const t = live.get(id);
      const tone = o.tone ?? 'neutral';
      if (t && t.tone === tone && t.undo === o.undo && t.actionLabel === o.actionLabel && t.ms === durationOf(o)) {
        t.text = next;
        subs.forEach((s) => s());
        return;
      }
      if (t) gooToast.dismiss(t.goo);
      forget(id);
      show(id, next, o);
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
