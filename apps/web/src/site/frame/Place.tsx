// The window in the room (../place.ts) as markup: a pane of glass, the landscape behind it, and frosted glass on it. Styles: ../place.css.
//   <Pane>…</Pane>            a pane with the view of this page's hour (PLACE.pages); what stands in it stands on the view
//   <Pane hour="blue">        the view at another hour
//   <Frost />                 in a pane: frosted glass for a part of the app (`glass-*` pictures, which have no ground); the parts: Things.tsx
//   <Sheet>                   the page's text, on the paper of the room
// Frosted glass is prepared in the picture: a small blurred copy of the same landscape lies over the pane at exactly the same place and is
// cut out where the glass is frosted. Nothing is blurred while somebody scrolls, and it looks the same in every browser.
import { createContext, useContext, type CSSProperties, type ReactNode } from "react";
import { hourOf, PLACE, type Hour } from "../place";

export const Hours = createContext<Hour[]>(["noon"]);

const photo = (name: string) => `/src/site/media/${PLACE.file}-${name}.webp`;
const DARK = "(prefers-color-scheme: dark)";

export interface ViewProps {
  /** Which hours: several lie over each other and `data-now` on the page says how far the day has come (../hours.ts). */
  hours?: Hour[];
  /** As it looks through frosted glass. */
  soft?: boolean;
  /** A pane as narrow as a phone. */
  tall?: boolean;
  /** Near and far move a little against each other (../depth.ts). */
  near?: boolean;
  /** The first picture of the page. */
  first?: boolean;
  /** How wide the picture gets (`sizes`). */
  sizes?: string;
}

/** The landscape. */
export function View({ hours, soft, tall, near, first, sizes = "(min-width: 1000px) 60vw, 180vw" }: ViewProps) {
  const own = useContext(Hours);
  const photos = (h: Hour) => (soft ? photo(`${h}-soft`) : tall ? photo(`${h}-tall`) : `${photo(`${h}-small`)} 1600w, ${photo(h)} 2880w`);
  const one = (h: Hour, i: number, className: string) => (
    <picture className={className}>
      <source media={DARK} srcSet={photos(hourOf(h, "dark"))} sizes={soft || tall ? undefined : sizes} />
      <img src={photo(`${h}-${soft ? "soft" : "small"}`)} srcSet={photos(h)} sizes={soft || tall ? undefined : sizes} alt="" draggable={false}
        decoding={first && !i ? "sync" : "async"} fetchPriority={first && !i ? "high" : "low"} loading={first && !i ? "eager" : "lazy"} />
    </picture>
  );
  return (
    <div className={tall ? "view view--tall" : "view"} aria-hidden="true">
      {(hours ?? own).map((h, i) => (
        <div className="sky" data-hour={h} key={h}>
          {one(h, i, "sky__far")}
          {near && one(h, i, "sky__near")}
        </div>
      ))}
    </div>
  );
}

/** Frosted glass in a pane. `at`: where, as `clip-path: inset()` in shares of the box it stands in; without it, all of that box. */
export const Frost = ({ hours, at }: { hours?: Hour[]; at?: string }) => (
  <div className="frost" aria-hidden="true" style={at ? ({ "--cut": at } as CSSProperties) : undefined}><View hours={hours} soft /></div>
);

/** A pane of glass with the view in it. */
export const Pane = ({ children, className, ...view }: { children?: ReactNode; className?: string } & ViewProps) => (
  <div className={`pane${className ? ` ${className}` : ""}`}>
    <div className="pane__in"><View {...view} />{children}</div>
  </div>
);

/** The page's text. What stands inside takes its sizes from its width (`cqi`). */
export const Sheet = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={`sheet${className ? ` ${className}` : ""}`}><div className="sheet__in">{children}</div></div>
);
