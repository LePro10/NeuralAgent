/**
 * Avatar and AvatarStack in the fluid design (D94): Fluid Goo's `Avatar` and `AvatarGroup`.
 *
 * Our numeric `size` is kept exactly (Fluid Goo sizes everything from `--fg-avatar-size`).
 * Colour: a caller colour means "a coloured disc" → Fluid Goo's `auto` monogram gradient (a
 * stable hue per name); no colour means the quiet tile → `gray` (the Contacts look).
 * `ring` (a cut-out edge for stacks) is what AvatarGroup draws itself. The stack snaps `size` to
 * Fluid Goo's nearest step (22/28/36/48/64/80), since each avatar in it sets its own size.
 */
import { Avatar as GooAvatar, AvatarGroup as GooAvatarGroup, type AvatarProps as GooAvatarProps } from 'fluid-goo';
import type { CSSProperties } from 'react';
import { cn } from '../../lib/cn';

type GooSize = NonNullable<GooAvatarProps['size']>;
const nearest = (px: number): GooSize => (px <= 24 ? 'xs' : px <= 31 ? 'sm' : px <= 42 ? 'md' : px <= 56 ? 'lg' : px <= 72 ? 'xl' : '2xl');

export function FluidAvatar({ name, src, size = 32, color, ring: _ring, className }: { name: string; src?: string; size?: number; color?: string; ring?: boolean; className?: string }) {
  return (
    <GooAvatar name={name} src={src} size={nearest(size)} color={color ? 'auto' : 'gray'}
      className={cn('shrink-0', className)} style={{ ['--fg-avatar-size' as string]: `${size}px` } as CSSProperties} />
  );
}

export function FluidAvatarStack({ people, max = 4, size = 28 }: { people: { name: string; src?: string; color?: string }[]; max?: number; size?: number }) {
  return (
    <GooAvatarGroup max={max} size={nearest(size)} people={people.map((p) => ({ name: p.name, src: p.src, color: p.color ? 'auto' : undefined }))} />
  );
}
