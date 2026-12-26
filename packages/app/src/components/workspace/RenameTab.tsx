// "Rename tab…": one field. (The library's PromptDialog takes the tab's own words off the page while it
// is open: it has no `originRef`, library-asks.md.)
import type { Tab } from "@neuralagent/protocol";
import { TextField } from "fluid-goo";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "../Dialog";

export function RenameTabDialog({ open, tab, onClose, onRename }: { open: boolean; tab: Tab | null; onClose: () => void; onRename: (title: string) => void }) {
  const [name, setName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open || !tab) return;
    setName(tab.title);
    const raf = requestAnimationFrame(() => (input.current?.focus({ preventScroll: true }), input.current?.select()));
    return () => cancelAnimationFrame(raf);
    // As it was called when the dialog opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const next = name.trim();
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      size="sm"
      title="Rename the tab"
      actions={[{ label: "Cancel" }, { label: "Rename", variant: "preferred", disabled: !next, onClick: () => next !== tab?.title && onRename(next) }]}
    >
      <TextField ref={input} label="Name" value={name} autoFocus spellCheck={false} autoComplete="off" onChange={(e) => setName(e.target.value)} />
    </Dialog>
  );
}
