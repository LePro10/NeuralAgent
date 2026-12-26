// The place (../place.ts) as markup: the landscape behind a page, and the glass that stands in it. Styles: ../place.css.
//   <SiteFrame current="/features/">    the page takes its hour from PLACE.pages; the landscape stands still behind it
//   <Glass className="window">          a slab of glass, for a part of the app (or `glass-*` pictures, which have no ground)
//   <Sheet>                             dense glass for text to be read
// Glass is prepared in the picture: behind every slab lies a small blurred copy of the same landscape at exactly the same place of the
// window (position: fixed, cut out by the slab). Nothing is blurred while somebody scrolls, and it looks the same in every browser.
import { createContext, useContext, type ReactNode } from "react";
import { hourOf, PLACE, type Hour } from "../place";

export const Hours = createContext<Hour[]>(["noon"]);

const photo = (name: string) => `/src/site/media/${PLACE.file}-${name}.webp`;
const DARK = "(prefers-color-scheme: dark)";
const UPRIGHT = "(max-width: 699.98px) and (orientation: portrait)";

/** One hour of the landscape. `soft`: as it looks through frosted glass. The first of a page is loaded first. */
function Sky({ of, soft, first }: { of: Hour; soft?: boolean; first?: boolean }) {
  const dark = hourOf(of, "dark");
  const wide = (h: Hour) => (soft ? photo(`${h}-soft`) : `${photo(`${h}-small`)} 1600w, ${photo(h)} 2880w`);
  const tall = (h: Hour) => photo(`${h}-${soft ? "soft-" : ""}tall`);
  const sizes = soft ? undefined : "max(100vw, 160vh)"; // the picture is 16:10 and covers the window
  return (
    <picture className="sky" data-hour={of}>
      <source media={`${DARK} and ${UPRIGHT}`} srcSet={tall(dark)} />
      <source media={UPRIGHT} srcSet={tall(of)} />
      <source media={DARK} srcSet={wide(dark)} sizes={sizes} />
      <img src={photo(`${of}-${soft ? "soft" : "small"}`)} srcSet={wide(of)} sizes={sizes} alt="" decoding={first ? "sync" : "async"} fetchPriority={first ? "high" : "low"} draggable={false} />
    </picture>
  );
}

/** The landscape: it stands still behind the page. With several hours, ../hours.ts says which screen is being read. */
export function Place() {
  const hours = useContext(Hours);
  return <div className="place" aria-hidden="true">{hours.map((h, i) => <Sky key={h} of={h} first={i === 0} />)}</div>;
}

/** What lies in a slab: the landscape as it looks through frosted glass, at its own place in the window. */
export function GlassBack() {
  const hours = useContext(Hours);
  return (
    <div className="slab__back" aria-hidden="true">
      <div className="place">{hours.map((h) => <Sky key={h} of={h} soft />)}</div>
    </div>
  );
}

/** A slab of glass: a polished edge with light in it and, inside, the frosted face. */
export const Glass = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={`slab${className ? ` ${className}` : ""}`}>
    <GlassBack />
    {children}
  </div>
);

/** Dense glass with a page's text on it. What stands inside takes the ink of the glass, and `cqi` is a share of the sheet. */
export const Sheet = ({ children, className }: { children: ReactNode; className?: string }) => (
  <Glass className={`sheet${className ? ` ${className}` : ""}`}><div className="sheet__in">{children}</div></Glass>
);
