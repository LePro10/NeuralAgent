/**
 * ConfirmSheet in the fluid design (D94): Fluid Goo's alert `Dialog`, same props as ours.
 *
 *  title / message      → title / description (centred alert)
 *  Icon                 → icon
 *  cancelLabel          → action "default"
 *  confirmLabel         → action "destructive" when `destructive`, else "preferred"
 *  onConfirm (promise)  → the action's onClick: Fluid Goo shows its spinner until it settles,
 *                          closes on success and stays open on failure (as ours)
 *
 * Phones get the same centred alert (Fluid Goo has no bottom confirm panel), buttons in a row.
 * Fluid Goo's Dialog portals to <body> and handles Escape itself; the Android back gesture closes
 * it through our layer stack.
 */
import { Dialog } from 'fluid-goo';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { haptic } from '../../lib/haptics';
import { useLayer } from '../../lib/layers';

export function FluidConfirmSheet({ open, onClose, onConfirm, title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', destructive, Icon }: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  Icon?: LucideIcon;
}) {
  useLayer(open, onClose, { escape: false });
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => { if (!v) onClose(); }}
      role="alertdialog"
      size="sm"
      align="center"
      title={title}
      description={message}
      icon={Icon && <Icon size={34} strokeWidth={1.6} />}
      actions={[
        { label: cancelLabel },
        {
          label: confirmLabel,
          variant: destructive ? 'destructive' : 'preferred',
          onClick: async () => { await onConfirm(); haptic(destructive ? 'heavy' : 'success'); },
        },
      ]}
    />
  );
}
