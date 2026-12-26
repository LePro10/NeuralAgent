/**
 * Button and IconButton: Fluid Goo's `Button`, same props as ours.
 *
 *  ours      Fluid Goo
 *  primary → primary   accent → primary   tint → tinted   glass → glass
 *  ghost   → soft      quiet  → plain     danger → danger
 *
 * Sizes: xs/sm → sm (30), md → md (38), lg → lg (48). A link (`href`) keeps Fluid Goo's button
 * classes on an <a>, since the package's Button is always a <button>.
 */
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { Button as GooButton, type ButtonProps as GooButtonProps } from 'fluid-goo';

export type ButtonVariant = 'primary' | 'accent' | 'tint' | 'glass' | 'ghost' | 'quiet' | 'danger';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps {
  children?: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  Icon?: LucideIcon;
  /** Icon after the label (arrows, chevrons). */
  IconEnd?: LucideIcon;
  /** Gloss band sweeps across on hover (pointer devices). Use on one hero CTA at most. */
  sheen?: boolean;
  block?: boolean;
  busy?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
  /** Renders an <a>. */
  href?: string;
  className?: string;
  'aria-label'?: string;
}

export type IconButtonVariant = 'fill' | 'glass' | 'ghost' | 'solid' | 'tint' | 'danger';

type GooVariant = NonNullable<GooButtonProps['variant']>;
type GooSize = NonNullable<GooButtonProps['size']>;

const VARIANT: Record<ButtonVariant, GooVariant> = { primary: 'primary', accent: 'primary', tint: 'tinted', glass: 'glass', ghost: 'soft', quiet: 'plain', danger: 'danger' };
const SIZE: Record<ButtonSize, GooSize> = { xs: 'sm', sm: 'sm', md: 'md', lg: 'lg' };
const ICON: Record<ButtonSize, number> = { xs: 13, sm: 14, md: 16, lg: 18 };

export function Button({ children, onClick, variant = 'primary', size = 'md', Icon, IconEnd, block, busy, disabled, type = 'button', href, className, sheen: _sheen, ...rest }: ButtonProps) {
  const v = VARIANT[variant];
  const s = SIZE[size];
  const lead = Icon && <Icon size={ICON[size]} strokeWidth={1.75} />;
  const trail = IconEnd && <IconEnd size={ICON[size]} strokeWidth={1.75} />;
  if (href) {
    return (
      <a href={href} aria-disabled={disabled || undefined} className={cn('fg-button', `fg-button--${v}`, `fg-button--${s}`, v === 'glass' && 'fg-material', block && 'fg-button--full', className)} {...rest}>
        {lead}
        {children}
        {trail}
      </a>
    );
  }
  return (
    <GooButton type={type} onClick={onClick} variant={v} size={s} leadingIcon={lead} trailingIcon={trail} fullWidth={block} loading={busy} disabled={disabled} className={cn(!block && 'shrink-0', className)} {...rest}>
      {children}
    </GooButton>
  );
}

const ICON_VARIANT: Record<IconButtonVariant, GooVariant> = { fill: 'soft', glass: 'glass', ghost: 'plain', solid: 'primary', tint: 'tinted', danger: 'danger' };

export function IconButton({ label, children, onClick, variant = 'fill', size = 'md', active, className, type = 'button' }: {
  label: string; children: React.ReactNode; onClick?: () => void; variant?: IconButtonVariant; size?: 'sm' | 'md' | 'lg'; active?: boolean; className?: string; type?: 'button' | 'submit';
}) {
  return (
    <GooButton type={type} aria-label={label} title={label} aria-pressed={active} onClick={onClick} variant={active ? 'primary' : ICON_VARIANT[variant]} size={size} leadingIcon={children} className={cn('shrink-0', className)} />
  );
}
