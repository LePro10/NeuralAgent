/**
 * One line of text to type, such as a new name. fluid-goo gap: its own PromptDialog has a fixed order of the
 * buttons and no prop for it (`YES_FIRST`, lib/yesFirst.ts). The rest is as there.
 */
import { Dialog, TextField } from 'fluid-goo';
import { useLayoutEffect, useRef, useState } from 'react';
import { inOrder } from '../../lib/yesFirst';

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
  /** Nothing typed yet: all of it stays selected. */
  const fresh = useRef(false);
  const sent = useRef(false);
  const mark = () => void (fresh.current && document.activeElement === field.current && field.current?.select());
  useLayoutEffect(mark, [open, text]);
  useLayoutEffect(() => {
    if (!open) return;
    setText(defaultValue);
    setFailed(undefined);
    sent.current = false;
    fresh.current = true;
    mark();
    // Only on opening: a value that changes meanwhile must not replace what was typed.
  }, [open]);
  const submit = async () => {
    if (sent.current) return;
    sent.current = true;
    setFailed(undefined);
    try {
      await onSubmit(text.trim());
    } catch (e) {
      sent.current = false;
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
      actions={inOrder({ label: confirmLabel, variant: 'preferred' as const, disabled: !text.trim(), onClick: submit }, { label: 'Cancel' })}
    >
      <TextField
        ref={field}
        label={label}
        value={text}
        autoFocus
        spellCheck={false}
        autoComplete="off"
        error={failed}
        onFocus={mark}
        onChange={(e) => {
          fresh.current = false;
          setText(e.target.value);
          setFailed(undefined);
        }}
      />
    </Dialog>
  );
}
