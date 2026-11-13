/**
 * Inputs in the fluid design (D94).
 *
 *  Field       → Fluid Goo's field frame (`fg-field`, `fg-field__label`, `fg-field__hint`, the
 *                alert symbol on errors) around whatever control the caller puts in.
 *  Input       → Fluid Goo `TextField`. `invalid` → its `is-invalid` look + aria-invalid.
 *  TextArea    → Fluid Goo `TextArea` (grows with the text, minRows 3, our `maxRows`).
 *  SearchField → Fluid Goo `SearchField` (capsule, magnifyingglass, clear button, Escape clears);
 *                the shortcut `hint` is a Fluid Goo `Kbd` at the end while empty (desktop).
 *  inputClass  → the filled-field look as utilities on a bare <input>: Fluid Goo's fill, hover
 *                and focus fill, the soft accent focus ring, `--fg-radius-sm` corners. Height and
 *                type size stay on our control tokens (44 px / 16 px on phones), so phones keep
 *                their touch target and never zoom.
 *
 * Sizes: md (38 px, 15 px type) on desktop; lg (48 px, 17 px type) on phones, so iOS does not
 * zoom into a focused field and the target stays ≥ 44 px. The search field stays md on phones
 * (an iOS search bar is short) with 16 px type.
 *
 * `className` is layout (flex-1, w-24, font-mono): it goes on Fluid Goo's wrapper, and the input
 * inherits the font from there.
 */
import {
  ExclamationmarkCircleFillIcon, Kbd as GooKbd, SearchField as GooSearchField, TextArea as GooTextArea, TextField as GooTextField,
} from 'fluid-goo';
import type { InputHTMLAttributes, ReactNode, Ref, TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/cn';
import { useLayoutMode } from '../../lib/surface';

export const fluidInputClass = [
  'h-control w-full px-3 text-input outline-none',
  'rounded-[var(--fg-radius-sm)] bg-[var(--fg-fill-tertiary)] text-[color:var(--fg-label)] caret-[var(--fg-accent)]',
  'placeholder:text-[color:var(--fg-label-quaternary)] transition-[background-color,box-shadow] duration-150',
  'hover:bg-[var(--fg-fill-secondary)] focus:bg-[light-dark(#fff,rgb(118_118_128/.3))]',
  'focus:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--fg-accent)_70%,transparent),0_0_0_3.5px_color-mix(in_oklab,var(--fg-accent)_26%,transparent)]',
  'aria-invalid:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--fg-danger)_75%,transparent)]',
].join(' ');

export function FluidField({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('fg-field', className)}>
      <span className="fg-field__label">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="fg-field__hint fg-field__hint--error"><ExclamationmarkCircleFillIcon className="fg-field__hint-icon" />{error}</span>
      ) : hint ? (
        <span className="fg-field__hint">{hint}</span>
      ) : null}
    </label>
  );
}

export function FluidInput({ className, invalid, ref, size: _size, style, ...props }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; ref?: Ref<HTMLInputElement> }) {
  const phone = useLayoutMode() === 'phone';
  return (
    <GooTextField ref={ref} size={phone ? 'lg' : 'md'} wrapperClassName={cn(invalid && 'is-invalid', className)} aria-invalid={invalid || undefined} style={style} {...props} />
  );
}

export function FluidTextArea({ className, maxRows = 8, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { maxRows?: number }) {
  const phone = useLayoutMode() === 'phone';
  return <GooTextArea size={phone ? 'lg' : 'md'} minRows={3} maxRows={maxRows} wrapperClassName={className} {...props} />;
}

export function FluidSearchField({ value, onChange, placeholder = 'Search', autoFocus, inputRef, hint, className }: {
  value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; inputRef?: Ref<HTMLInputElement>; hint?: string; className?: string;
}) {
  const phone = useLayoutMode() === 'phone';
  return (
    <GooSearchField
      ref={inputRef}
      value={value}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      onClear={() => onChange('')}
      placeholder={placeholder}
      enterKeyHint="search"
      size="md"
      style={phone ? { fontSize: 16 } : undefined}
      trailing={!value && hint && !phone ? <GooKbd size="sm">{hint}</GooKbd> : undefined}
      wrapperClassName={className}
    />
  );
}
