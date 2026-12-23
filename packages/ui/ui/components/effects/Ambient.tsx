/**
 * Ambient: nothing. The place light at the top of a page came
 * from the design before (D96); in Fluid Goo the backdrop behind the whole app
 * (`AuroraField` → `Aurora`) already is that light, so a second, differently coloured one on top
 * would look foreign. Same props, renders no element.
 */
import type { MotionValue } from 'motion/react';
import type { AmbientName } from '../../lib/tokens';

export type AmbientMotion = 'still' | 'breathe' | 'drift';

export interface AmbientProps {
  name?: AmbientName;
  /** Five stops, dark → mid → dark. Overrides `name`. */
  colors?: readonly string[];
  /** Scroll position of the page; the light fades out over 360px. */
  scrollY?: MotionValue<number>;
  height?: string;
  /** 0–1, scales the strength of the coloured lights. */
  intensity?: number;
  /** A slow, cheap motion of the whole light. */
  motion?: AmbientMotion;
  className?: string;
}

export function Ambient(_props: AmbientProps) {
  return <></>;
}
