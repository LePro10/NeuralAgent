// The stills of the story and what is where in them. The stills are the real app, rendered by scripts/site-posters.mjs, which
// also measures the named things in them (targets.gen.json). Nothing here knows a position of the app's UI by itself.
import targets from "./targets.gen.json";

export type Scheme = "light" | "dark";
/** `desk`: the window at its real size. `slim`: the small window a phone looks along. `phone`: the phone app; `short`: the same on a low
 * screen, which is all a real phone has under the caption. */
export type View = "desk" | "slim" | "phone" | "short";
export type ShotName = "work" | "menu" | "ask" | "answered" | "review";

/** The app's size in each view, CSS px (VIEW in the script). */
export const SIZE: Record<View, { w: number; h: number }> = { desk: { w: 1080, h: 675 }, slim: { w: 900, h: 520 }, phone: { w: 360, h: 740 }, short: { w: 360, h: 540 } };

/** Everything the script renders: the story's moments and a few more views for the other pages. */
export type StillName = ShotName | "agents" | "list" | "files";
export const shotSrc = (view: View, name: StillName, scheme: Scheme) => `/demo/${view}-${name}-${scheme}.webp`;

/** x, y, width, height in fractions of the picture. */
export type Rect = readonly [number, number, number, number];
export function rect(view: View, name: StillName, target: string): Rect | null {
  const r = (targets as unknown as Record<string, Record<string, number[]> | undefined>)[`${view}-${name}`]?.[target];
  return r?.length === 4 ? (r as unknown as Rect) : null;
}

/** What changed when a still appears: the picture opens from there. */
const FROM: Partial<Record<ShotName, string>> = { menu: "new-agent", ask: "claude", answered: "claude", review: "sheet" };
export function origin(view: View, name: ShotName): Rect | null {
  return rect(view, name, FROM[name] ?? "") ?? rect(view, name, "claude");
}
