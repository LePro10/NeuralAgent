// "Rename tab…": one field.
import { PromptDialog } from "@neuralagent/ui";
import type { Tab } from "@neuralagent/protocol";
import { useKeysAfter } from "../../lib/keyboard";

export function RenameTabDialog({ open, tab, onClose, onRename }: { open: boolean; tab: Tab | null; onClose: () => void; onRename: (title: string) => void }) {
  useKeysAfter(open);
  return (
    <PromptDialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Rename the tab"
      label="Name"
      defaultValue={tab?.title ?? ""}
      confirmLabel="Rename"
      onSubmit={(name) => {
        if (name !== tab?.title) onRename(name);
      }}
    />
  );
}
