/** Where a picture lies in the viewer (pure; tested in `lib/viewerPlace.test.ts`): zoom `z`, moved by `x`/`y` from the middle. */
export interface Place {
  z: number;
  x: number;
  y: number;
}
interface Size {
  w: number;
  h: number;
}

export const MAX_ZOOM = 6;
export const WHOLE: Place = { z: 1, x: 0, y: 0 };
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** The picture's edge never comes further in than the stage's; one that is smaller stays in the middle. */
export function kept(t: Place, pic: Size, stage: Size): Place {
  if (t.z <= 1) return WHOLE;
  const far = (p: number, s: number) => Math.max(0, (p * t.z - s) / 2);
  const x = far(pic.w, stage.w);
  const y = far(pic.h, stage.h);
  return { z: t.z, x: clamp(t.x, 0 - x, x), y: clamp(t.y, 0 - y, y) };
}

/** Zoom to `z`: the point of the picture under `p` (from the stage's middle) stays there. */
export function zoomed(from: Place, z: number, p: { x: number; y: number }): Place {
  const to = clamp(z, 1, MAX_ZOOM);
  if (to === 1) return WHOLE;
  return { z: to, x: p.x - (to * (p.x - from.x)) / from.z, y: p.y - (to * (p.y - from.y)) / from.z };
}
