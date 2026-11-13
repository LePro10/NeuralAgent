/**
 * Ambient in the fluid design (D94): nothing. The place light at the top of a page is a neural
 * idea in neural palettes (AMBIENT); in Fluid Goo the backdrop behind the whole app
 * (`AuroraField` → `Aurora`) already is that light, so a second, differently coloured one on top
 * would look foreign. Same props, renders no element.
 */
import type { AmbientProps } from './Ambient';

export function FluidAmbient(_props: AmbientProps) {
  return <></>;
}
