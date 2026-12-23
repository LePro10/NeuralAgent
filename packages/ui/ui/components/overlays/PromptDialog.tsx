/**
 * One line of text to type, such as a new name. fluid-goo gap: its own PromptDialog has Cancel left and no
 * prop for the order, and what you want to do stands left everywhere (D108).
 */
import { Dialog, TextField } from 'fluid-goo';
import { useEffect, useRef, useState } from 'react';

export function PromptDialog({ open, onOpenChange, title, label, defaultValue = '', confirmLabel, onSubmit }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  label: string;
  /** Selected on opening, so typing replaces it. */
  defaultValue?: string;
  confirmLabel: string;
  /** Gets the trimmed text. While a promise runs the dialog stays, and on failure it says why. */
  onSubmit: (text: string) => unknown;
}) {
  const [text, setText] = useState(defaultValue);
  const [failed, setFailed] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setText(defaultValue);
    setFailed(undefined);
    // Once the dialog has put the focus into the field.
    const t = setTimeout(() => field.current?.select(), 40);
    return () => clearTimeout(t);
    // Only on opening: a value that changes meanwhile must not replace what was typed.
  }, [open]);
  const submit = async () => {
    setFailed(undefined);
    try {
      await onSubmit(text.trim());
    } catch (e) {
      setFailed((e as Error)?.message || 'Something went wrong. Try again.');
      throw e;
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={title}
      // Return in the field runs the preferred action.
      actions={[{ label: confirmLabel, variant: 'preferred', disabled: !text.trim(), onClick: submit }, { label: 'Cancel' }]}
    >
      <TextField ref={field} label={label} value={text} autoFocus spellCheck={false} autoComplete="off" error={failed} onChange={(e) => { setText(e.target.value); setFailed(undefined); }} />
    </Dialog>
  );
}
