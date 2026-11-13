/**
 * Shared bits of the fluid twins in core/ and data/ (D94): how our tones and system colours map
 * onto Fluid Goo's, and the `--fg-*` colours the hand-built twins paint with.
 *
 * Fluid Goo's stylesheet is unlayered, so its `fg-*` rules beat every Tailwind utility. Twins
 * therefore pass anything that must win over an `fg-*` rule (display, width, font size) as an
 * inline style, and keep `className` for layout the `fg-*` rule does not set.
 */
import type { SystemColor, Tone as GooTone } from 'fluid-goo';
import type { Tone } from './Chips';
import type { SysColor } from './List';

/** Our tone → Fluid Goo's `tone` or `color` (Badge, Tag). `tab` follows the place's signal colour. */
export const FLUID_TONE: Record<Tone, { tone?: GooTone; color?: SystemColor; custom?: string }> = {
  neutral: { tone: 'neutral' },
  accent: { tone: 'accent' },
  tab: { custom: 'var(--color-tab)' },
  success: { tone: 'success' },
  warning: { tone: 'warning' },
  danger: { tone: 'danger' },
  live: { color: 'blue' },
  ember: { color: 'orange' },
};

/** Our tone as one Fluid Goo colour (dots, tints, fills). */
export const FLUID_TONE_COLOR: Record<Tone, string> = {
  neutral: 'var(--fg-system-gray)',
  accent: 'var(--fg-accent)',
  tab: 'var(--color-tab)',
  success: 'var(--fg-success)',
  warning: 'var(--fg-warning)',
  danger: 'var(--fg-danger)',
  live: 'var(--fg-system-blue)',
  ember: 'var(--fg-system-orange)',
};

/** Text colour of a tone on its own soft tint (Fluid Goo's `-text` variants read on fills). */
export const FLUID_TONE_TEXT: Record<Tone, string> = {
  neutral: 'var(--fg-label-secondary)',
  accent: 'var(--fg-accent)',
  tab: 'var(--color-tab)',
  success: 'var(--fg-success-text)',
  warning: 'var(--fg-warning-text)',
  danger: 'var(--fg-danger-text)',
  live: 'var(--fg-system-blue-text)',
  ember: 'var(--fg-system-orange-text)',
};

/** iOS system colours: Fluid Goo has no purple or indigo, so those take the nearest hue. */
export const FLUID_SYS: Record<SysColor, SystemColor> = {
  blue: 'blue', green: 'green', orange: 'orange', red: 'red', yellow: 'yellow',
  purple: 'pink', pink: 'pink', teal: 'teal', indigo: 'blue', gray: 'gray',
};

/** A soft tint of a colour, the way Fluid Goo tints badges (14 % light, 22 % dark). */
export const fgTint = (color: string, light = 14, dark = 22) =>
  `light-dark(color-mix(in srgb, ${color} ${light}%, transparent), color-mix(in srgb, ${color} ${dark}%, transparent))`;
