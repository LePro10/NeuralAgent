// The frame for release notes and the update offer: Fluid Goo's `Dialog` on the desktop (it grows
// out of what opened it and stacks above the Settings dialog), a bottom `Drawer` with detents on
// the phone. One list of actions for both: the Dialog's alert-style capsules, the Drawer's footer.
import { useLayoutMode } from "@neuralagent/ui";
import { Button, Dialog, Drawer } from "fluid-goo";
import type { ReactNode } from "react";

export interface NotesAction {
  label: string;
  /** May return a promise: the button then shows activity (desktop) and the sheet waits. */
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
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  actions: NotesAction[];
  children: ReactNode;
}) {
  const phone = useLayoutMode() === "phone";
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
            {actions.map((a) => (
              <Button
                key={a.label}
                size="lg"
                variant={a.preferred ? "primary" : "soft"}
                disabled={a.disabled}
                onClick={() => {
                  const r = a.onClick?.();
                  if (!a.keepOpen) void Promise.resolve(r).then(() => onOpenChange(false));
                }}
              >
                {a.label}
              </Button>
            ))}
          </div>
        }
      >
        <div className="na-notes">{children}</div>
      </Drawer>
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={title}
      description={description}
      actions={actions.map((a) => ({ label: a.label, onClick: a.onClick, variant: a.preferred ? "preferred" : "default", keepOpen: a.keepOpen, disabled: a.disabled }))}
    >
      <div className="na-notes">{children}</div>
    </Dialog>
  );
}
