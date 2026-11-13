/**
 * Toasts in the fluid design (D94): Fluid Goo's `toast()` and `<Toaster>`, same API as ours.
 *
 *  ours                      Fluid Goo
 *  tone neutral/success/danger → tone neutral/success/danger (its status symbols)
 *  tone loading              → neutral with Fluid Goo's Spinner as the icon, stays until updated
 *  Icon                      → icon (the caller's lucide symbol)
 *  undo + actionLabel        → action { label: actionLabel ?? 'Undo', onClick: undo }
 *  duration                  → duration (our defaults: 3800ms, +1200 with Undo, 6000 for errors)
 *  handle.update()           → the old banner leaves, the new one takes its place
 *  handle.dismiss()          → toast.dismiss(id)
 *
 * Kept from ours: the same text without Undo shows once while it is up; `desktopOnly` toasts are
 * dropped while the main Toaster sits in a phone surface. Not mapped: `channel` (Fluid Goo has one
 * global stack; only the main Toaster renders it, others render nothing) and the "at most three"
 * rule (Fluid Goo stacks them as a deck, three visible).
 */
import { Spinner, Toaster as GooToaster, toast as gooToast, type ToastOptions as GooOptions } from 'fluid-goo';
import { useEffect } from 'react';
import { useLayoutMode } from '../../lib/surface';
import type { ToastHandle, ToastOptions, ToastTone } from './Toast';

/** Same as TOAST_MS in Toast.tsx (not imported: Toast.tsx imports this file). */
const MS = 3800;

const TONE: Record<ToastTone, GooOptions['tone']> = { neutral: 'neutral', success: 'success', danger: 'danger', loading: 'neutral' };

/** Toasts up right now (for "the same text shows once"). */
const live = new Map<number, { text: string; undo: boolean; channel: string; gooId: number }>();
let seq = 0;
/** The main Toaster is in a phone surface: `desktopOnly` toasts are not shown. */
let phoneMain = false;

function show(text: string, o: ToastOptions): number {
  const ms = o.duration ?? (o.tone === 'loading' ? Infinity : o.undo ? MS + 1200 : MS);
  const icon = o.tone === 'loading' ? <Spinner size="sm" /> : o.Icon ? <o.Icon size={18} strokeWidth={1.75} /> : undefined;
  return gooToast(text, {
    tone: TONE[o.tone ?? 'neutral'],
    icon,
    duration: ms,
    action: o.undo ? { label: o.actionLabel ?? 'Undo', onClick: o.undo } : undefined,
  });
}

function track(id: number, text: string, o: ToastOptions, gooId: number) {
  live.set(id, { text, undo: !!o.undo, channel: o.channel ?? 'main', gooId });
  const ms = o.duration ?? (o.tone === 'loading' ? Infinity : o.undo ? MS + 1200 : MS);
  if (Number.isFinite(ms)) window.setTimeout(() => { if (live.get(id)?.gooId === gooId) live.delete(id); }, ms + 500);
}

function fluidToastFn(text: string, opts: ToastOptions = {}): ToastHandle {
  if (opts.desktopOnly && phoneMain) return { dismiss: () => {}, update: () => {} };
  const channel = opts.channel ?? 'main';
  const same = !opts.undo && [...live.entries()].find(([, t]) => !t.undo && t.text === text && t.channel === channel);
  const id = same ? same[0] : ++seq;
  if (!same) track(id, text, opts, show(text, opts));
  return {
    dismiss: () => {
      const t = live.get(id);
      if (!t) return;
      gooToast.dismiss(t.gooId);
      live.delete(id);
    },
    update: (next, o = {}) => {
      const t = live.get(id);
      if (t) gooToast.dismiss(t.gooId);
      const merged: ToastOptions = { ...o, tone: o.tone ?? 'neutral', channel };
      track(id, next, merged, show(next, merged));
    },
  };
}

export const fluidToast = Object.assign(fluidToastFn, {
  success: (text: string, opts: ToastOptions = {}) => fluidToastFn(text, { ...opts, tone: 'success' }),
  error: (text: string, opts: ToastOptions = {}) => fluidToastFn(text, { ...opts, tone: 'danger', duration: opts.duration ?? 6000 }),
  loading: (text: string, opts: ToastOptions = {}) => fluidToastFn(text, { ...opts, tone: 'loading' }),
});

/**
 * Fluid Goo's Toaster (it portals to <body>). Phones: at the top, under the Island; desktop:
 * at the bottom unless `position="top"`, clear of the safe areas.
 */
export function FluidToaster({ channel = 'main', position = 'bottom' }: { channel?: string; position?: 'bottom' | 'top' }) {
  const phone = useLayoutMode() === 'phone';
  const main = channel === 'main';
  useEffect(() => {
    if (!main) return;
    phoneMain = phone;
    return () => { phoneMain = false; };
  }, [main, phone]);
  if (!main) return <></>;
  const top = phone ? 'calc(var(--safe-top, 0px) + var(--spacing-island, 44px) + 16px)' : 'calc(var(--safe-top, 0px) + 12px)';
  return (
    <>
      <style>{`.fg-toaster.fg-toaster--top{top:${top}}.fg-toaster.fg-toaster--bottom{bottom:calc(var(--safe-bottom, 0px) + 12px)}`}</style>
      <GooToaster position={phone || position === 'top' ? 'top' : 'bottom'} />
    </>
  );
}
