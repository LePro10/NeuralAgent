/**
 * Shared pieces of the fluid overlays (D94). Not exported from the package.
 *
 * Fluid Goo's own overlays portal to `document.body` and run their own Escape/focus handling.
 * Ours must portal into the Surface target (AppShell, device preview), sit in our z-order and
 * close through the layer stack (Android back). So the fluid overlays render Fluid Goo's markup
 * and classes (`fg-drawer`, `fg-dialog`, `fg-popover`, `fg-list` …) inside our own portal, and
 * drive the package's CSS transitions with the same `data-state` open/closed it uses.
 */
import { useEffect, useState, type ReactNode, type ReactPortal } from 'react';
import { createPortal } from 'react-dom';
import { XmarkIcon } from 'fluid-goo';

/**
 * Mount/unmount around Fluid Goo's CSS transitions: `mounted` stays true for `exitMs` after
 * `open` turns false; `state` flips to "open" two frames after mount, so the enter transition runs.
 * Mounted in the same render that opens it (focus traps and layers see the node at once).
 */
export function usePresence(open: boolean, exitMs = 320) {
  const [shown, setShown] = useState(open);
  const [state, setState] = useState<'open' | 'closed'>('closed');
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open) {
      let r2 = 0;
      const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setState('open')); });
      return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
    }
    setState('closed');
    const t = window.setTimeout(() => setShown(false), exitMs);
    return () => window.clearTimeout(t);
  }, [open, exitMs]);
  return { mounted: open || shown, state: open ? state : ('closed' as const) };
}

/** Portal into our surface, wrapped like Fluid Goo's own portal (font, label colour). */
export function FgPortal({ target, children }: { target: HTMLElement; children: ReactNode }): ReactPortal {
  return createPortal(<div className="fg-portal">{children}</div>, target);
}

/**
 * Fluid Goo's round close button (the one on its dialogs and drawers), drawn 30px as in the
 * package inside a 44px hit area for fingers.
 */
export function FgClose({ onClose, label = 'Close' }: { onClose: () => void; label?: string }) {
  return (
    <button type="button" aria-label={label} onClick={onClose} onPointerDown={(e) => e.stopPropagation()}
      className="-m-[7px] grid size-11 shrink-0 place-items-center rounded-full outline-none [&:focus-visible>span]:shadow-[var(--fg-focus-ring)]">
      <span className="fg-dialog__close fg-drawer__close">
        <XmarkIcon size={13} weight="bold" />
      </span>
    </button>
  );
}
