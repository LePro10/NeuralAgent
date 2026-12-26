// The frame for release notes and the update offer: a `Dialog` on the desktop (it stacks above the
// Settings dialog), a bottom `Drawer` with detents on
// the phone. One list of actions for both: the Dialog's alert-style capsules, the Drawer's footer.
import { useLayoutMode } from "@neuralagent/ui";
import { Button, Drawer, useActionsOrder } from "fluid-goo";
import { Dialog } from "../Dialog";
import { useState, type ReactNode } from "react";

export interface NotesAction {
  label: string;
  /** May return a promise: the button then shows activity and the sheet waits for it. */
  onClick?: () => unknown;
  /** The one accent-filled action (Return runs it on the desktop). */
  preferred?: boolean;
  /** Keep the sheet open after `onClick` (installing). */
  keepOpen?: boolean;
  disabled?: boolean;
}

export function NotesSheet({
  open,
  onOpenChange,
  title,
  description,
  actions,
  state,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  /** One, or a pair from `inOrder`. */
  actions: NotesAction[];
  /** Stands above the notes and does not scroll with them (progress, an error). */
  state?: ReactNode;
  children: ReactNode;
}) {
  const phone = useLayoutMode() === "phone";
  // Phone: the action whose promise runs (the Dialog shows that by itself).
  const [busy, setBusy] = useState<string | null>(null);
  // (The Dialog turns a pair round by itself.)
  const yesFirst = useActionsOrder() === "action-first";
  if (phone) {
    return (
      <Drawer
        open={open}
        onOpenChange={onOpenChange}
        side="bottom"
        detents={["medium", "large"]}
        title={title}
        description={description}
        footer={
          <div className="na-notes__footer">
            {(yesFirst ? [...actions].reverse() : actions).map((a) => (
              <Button
                key={a.label}
                size="lg"
                variant={a.preferred ? "primary" : "soft"}
                disabled={a.disabled || (busy !== null && busy !== a.label)}
                loading={busy === a.label}
                onClick={() => {
                  const r = a.onClick?.();
                  if (r instanceof Promise) setBusy(a.label);
                  void Promise.resolve(r)
                    .catch(() => {})
                    .then(() => {
                      setBusy(null);
                      if (!a.keepOpen) onOpenChange(false);
                    });
                }}
              >
                {a.label}
              </Button>
            ))}
          </div>
        }
      >
        <div className="na-notes">
          {state}
          {children}
        </div>
      </Drawer>
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      className="na-notes-dialog"
      title={title}
      description={description}
      actions={actions.map((a) => ({ label: a.label, onClick: a.onClick, variant: a.preferred ? "preferred" : "default", keepOpen: a.keepOpen, disabled: a.disabled }))}
    >
      {state && <div className="na-notes__state">{state}</div>}
      <div className="na-notes">{children}</div>
    </Dialog>
  );
}
