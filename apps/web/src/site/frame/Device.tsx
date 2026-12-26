// The two objects of the site: the app's window and an iPhone, drawn around pictures of the real app. Only the metal, the
// glass and the system's own status bar are drawn; every size is a share of the object, so both are exact at any width.
//   window: `ratio` of the picture; corners concentric with the app's own panels.
//   phone:  a 393 x 852 pt screen in a 432.2 x 891.2 pt body (iPhone 15 and 16: 71.6 x 147.6 mm around 65.1 x 141.1 mm).
import type { CSSProperties, ReactNode } from "react";

/** One picture in the visitor's light. `at`: which file for which page width, narrowest first (`null`: nothing is loaded). */
export interface Pic {
  name: string;
  w: number;
  h: number;
  alt?: string;
  /** The same in light and dark. */
  one?: boolean;
  /** Below `max` px page width, this file instead; `null` shows nothing there. */
  at?: { max: number; name: string | null; w?: number; h?: number }[];
  /** What somebody sees who asked for less movement: the end of the film. */
  still?: { name: string; at?: { max: number; name: string | null }[] };
  eager?: boolean;
  className?: string;
}
const NOTHING = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const url = (name: string) => `/src/site/media/${name}.webp`;

export function Picture({ name, w, h, alt = "", one, at = [], still, eager, className }: Pic) {
  const dark = "(prefers-color-scheme: dark)";
  const calm = "(prefers-reduced-motion: reduce)";
  const set = (n: string | null, media: string[], size?: { w?: number; h?: number }) => {
    const src = (look: string) => (n === null ? NOTHING : url(one ? n : `${n}-${look}`));
    const q = (more: string[]) => [...media, ...more].join(" and ");
    return [
      ...(one || n === null ? [] : [<source key={`${n}${media}d`} media={q([dark])} srcSet={src("dark")} width={size?.w} height={size?.h} />]),
      ...(media.length ? [<source key={`${n}${media}l`} media={q([])} srcSet={src("light")} width={size?.w} height={size?.h} />] : []),
    ];
  };
  return (
    <picture className={className}>
      {still && [...(still.at ?? []).flatMap((a) => set(a.name, [`(max-width: ${a.max - 0.02}px)`, calm])), ...set(still.name, [calm])]}
      {at.flatMap((a) => set(a.name, [`(max-width: ${a.max - 0.02}px)`], a))}
      {set(name, [])}
      <img src={url(one ? name : `${name}-light`)} alt={alt} width={w} height={h} decoding="async" loading={eager ? undefined : "lazy"} fetchPriority={eager ? "high" : undefined} draggable={false} />
    </picture>
  );
}

export function Window({ children, className, lights = true, style }: { children: ReactNode; className?: string; lights?: boolean; style?: CSSProperties }) {
  return (
    <div className={`win${className ? ` ${className}` : ""}`} style={style}>
      <div className="win__face">{children}</div>
      {lights && <span className="win__lights" aria-hidden="true"><i /><i /><i /></span>}
    </div>
  );
}

/** The top of an iPhone's screen: time, signal, battery. */
export const PhoneStatus = ({ time = "12:05" }: { time?: string }) => (
  <svg className="phone__status" viewBox="0 0 393 59" aria-hidden="true">
    <text x="66.500" y="37.500" textAnchor="middle">{time}</text>
    <rect x="280" y="33" width="3.200" height="4.500" rx="1" /><rect x="285" y="30.800" width="3.200" height="6.700" rx="1" /><rect x="290" y="28.300" width="3.200" height="9.200" rx="1" /><rect x="295" y="25.500" width="3.200" height="12" rx="1" />
    <path d="M313.500 28.200c2.600 0 5 1 6.800 2.700l1.300-1.400a11.800 11.800 0 0 0-16.200 0l1.300 1.400a9.800 9.800 0 0 1 6.800-2.700Zm0 3.900c1.600 0 3 .6 4.100 1.600l1.300-1.400a7.900 7.900 0 0 0-10.800 0l1.300 1.400c1.100-1 2.500-1.600 4.100-1.600Zm0 3.300c-.7 0-1.400.3-1.900.7l1.900 2 1.900-2c-.5-.4-1.200-.7-1.900-.7Z" />
    <rect className="phone__cell" x="329.500" y="25.500" width="24" height="12" rx="3.800" /><rect x="331" y="27" width="21" height="9" rx="2.400" /><path d="M355 29.500v4c.8-.3 1.400-1.100 1.400-2s-.6-1.700-1.400-2Z" opacity=".45" />
    <rect className="phone__island" x="134" y="11" width="125" height="37" rx="18.500" />
  </svg>
);

/** `ink`: the colour of the status bar over a picture that is the same in light and dark. */
export function Phone({ children, className, ink }: { children: ReactNode; className?: string; ink?: "black" | "white" }) {
  return (
    <div className={`phone${className ? ` ${className}` : ""}`} data-ink={ink}>
      <div className="phone__band"><i /><i /><i /><i /></div>
      <div className="phone__glass" />
      <div className="phone__screen">
        {children}
        <PhoneStatus />
        <i className="phone__home" />
      </div>
    </div>
  );
}
