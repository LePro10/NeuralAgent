// THE PLACE. The whole website is one calm room, paper by day and ink by night, and in it one window: a pane of glass with one landscape
// behind it, photographed from one spot at several hours. Everything about it is said here and nowhere else: which photographs, which
// hour a page has by day and on a dark system, the colours of the room, the glass, the buttons, corners and widths. prerender.ts writes
// it into the head of every public page as custom properties (`placeCss`), place.css uses them, frame/Place.tsx draws them.
// Manual: docs/notes/website.md.

export type Hour = "noon" | "golden" | "blue" | "late" | "moon" | "night";
export type Look = "light" | "dark";

export const PLACE = {
  /** Files in media/: `hour-<name>.webp` (2880 x 1800), `-small` (1600), `-tall` (984 x 2000, for a pane as narrow as a phone), `-soft` (behind frosted glass). */
  file: "hour",
  /** The picture in a pane (place.css, .sky): its skyline stands at `hz` of the pane's height, the lonely hill at `bx` of its width. Every pane may
      say others (--hz, --bx): the app's words stand in the sky, the shore stays open under them. */
  hz: 0.66, bx: 0.52,
  /** Every photograph: its colours from top to bottom, there before the picture is, and the light it throws into the room. */
  hours: {
    noon: { wash: ["#2c5fa3", "#5b9dd0", "#b5d9ec", "#8a8f9c", "#2f8290", "#8f6c37"], glow: "38 92 158" }, // token-ok
    golden: { wash: ["#5d5b6d", "#a98f73", "#d39a4e", "#c8924c", "#5c4a42", "#2a160b"], glow: "168 96 28" }, // token-ok
    blue: { wash: ["#48386b", "#7c5479", "#b56a78", "#4c3a68", "#5f4a86", "#1b1322"], glow: "112 58 120" }, // token-ok
    late: { wash: ["#171d4a", "#2c2f66", "#6b4a63", "#141a44", "#2c2f66", "#07070d"], glow: "58 56 128" }, // token-ok
    moon: { wash: ["#133361", "#22568c", "#4f86a6", "#33496c", "#14243f", "#22365c"], glow: "34 84 142" }, // token-ok
    night: { wash: ["#01040f", "#07224d", "#24506f", "#15254a", "#0a1730", "#0c1a38"], glow: "20 62 128" }, // token-ok
  } satisfies Record<Hour, { wash: string[]; glow: string }>,
  /** On a dark system every hour is a later one, up to the night. (From the blue hour on, the glass is dark and the ink on it light.) */
  dark: { noon: "blue", golden: "late", blue: "moon", late: "moon", moon: "night", night: "night" } satisfies Record<Hour, Hour>,
  /** The hour of each page. The start page names one for each of its screens. `/` and what its two buttons lead to are the same light. */
  pages: {
    "/": ["noon", "golden", "blue", "night"],
    "/download/": ["noon"], "/demo/": ["noon"],
    "/features/": ["blue"], "/security/": ["golden"], "/changelog/": ["noon"],
    "/imprint/": ["noon"], "/privacy/": ["noon"], "/terms/": ["noon"],
    "/404": ["night"],
  } satisfies Record<string, Hour[]> as Record<string, Hour[]>,
};

/** Custom properties by look: the room (`paper`, `ink` and what is pressed), and the glass in it. */
const TOKENS: Record<Look, Record<string, string>> = {
  light: {
    // The room, and the page's words in it.
    paper: "#f8f9fb", ground: "#f8f9fb", "room-ink": "#12151c", "room-soft": "#4b515e", "room-faint": "#626978", // token-ok
    "room-line": "rgb(16 24 48 / 0.13)", "room-fill": "rgb(16 28 60 / 0.055)", "room-link": "#0a53b0", // token-ok
    // Pressed first, pressed second.
    "room-btn": "#12151c", "room-btn-over": "#2c3240", "room-btn-ink": "#fff", "room-quiet-over": "rgb(16 28 60 / 0.1)", // token-ok
    // Frosted glass with a part of the app on it; the strip under the window's title bar; ink on the glass.
    frost: "rgb(248 251 255 / 0.42)", "frost-top": "rgb(244 249 255 / 0.36)", // token-ok
    // The polished edge of the pane, and how it stands in the room.
    "pane-line": "rgb(255 255 255 / 0.75)", "pane-out": "rgb(10 24 54 / 0.16)", "pane-glow": "0.26", // token-ok
  },
  dark: {
    paper: "#0a0b10", ground: "#0a0b10", "room-ink": "#f3f5fa", "room-soft": "#b3b9c7", "room-faint": "#979eae", // token-ok
    "room-line": "rgb(255 255 255 / 0.14)", "room-fill": "rgb(255 255 255 / 0.08)", "room-link": "#93c2ff", // token-ok
    "room-btn": "#fff", "room-btn-over": "#dfe5f0", "room-btn-ink": "#12151c", "room-quiet-over": "rgb(255 255 255 / 0.14)", // token-ok
    frost: "rgb(12 14 24 / 0.44)", "frost-top": "rgb(12 14 24 / 0.38)", // token-ok
    "pane-line": "rgb(255 255 255 / 0.34)", "pane-out": "rgb(255 255 255 / 0.06)", "pane-glow": "0.3", // token-ok
  },
};
/** The same everywhere: the pane's corner, the corner of a part of the app in it, the width of the polished edge, the widest text. */
const SHAPE = { "r-pane": "34px", "r-card": "24px", rim: "5px", "sheet-width": "1720px" };

const HOURS = Object.keys(PLACE.hours) as Hour[];
/** The hour a page shows on this look. */
export const hourOf = (h: Hour, look: Look): Hour => (look === "dark" ? PLACE.dark[h] : h);

/** Where the start page is one pane that changes, instead of a pane for each screen: with a script, and room for words beside it (landing.css). */
export const ONE = "(min-width: 1000px) and (min-height: 600px) and (scripting: enabled) and (prefers-reduced-motion: no-preference)";

/** What the one pane moves by. Registered, so that they run in time; everything else about it (its place, corner, edge, and where the landscape
    stands in it) is worked out from these in the same frame: one clock, nothing can come apart. */
const MOVES = [["pw", "length", "0px"], ["ph", "length", "0px"], ["px", "length", "0px"], ["pr", "length", "0px"], ["bx", "number", "0.52"], ["hz", "number", "0.66"]]
  .map(([n, syntax, first]) => `@property --${n}{syntax:"<${syntax}>";inherits:true;initial-value:${first}}`).join("");

/** All of the above as custom properties. A page follows the system; `data-appearance` on <html> (the demo's menu) goes before it. */
export function placeCss(): string {
  const list = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `--${k}:${v};`).join("");
  const sky = (look: Look) =>
    HOURS.map((h) => {
      const p = PLACE.hours[hourOf(h, look)];
      return `--wash-${h}:linear-gradient(${p.wash.join(",")});--glow-${h}:${p.glow};`;
    }).join("");
  const all = (at: string, look: Look) => `${at}{${list(TOKENS[look])}${sky(look)}}`;
  // Early in the head, so a browser knows in time that this page takes part in the passage from the last one.
  const passage = "@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}";
  // On the start page the last screen is night: the light goes out in the room as well; where every screen has a pane of its own, in the page's end.
  const night = `.home .dim,.home .foot{${list(TOKENS.dark)}}@media ${ONE}{.home :is(.dim,.foot){${Object.keys(TOKENS.dark).map((k) => `--${k}:inherit;`).join("")}}.home[data-now="3"]{${list(TOKENS.dark)}}}`;
  return `${passage}${MOVES}:root{--hz:${PLACE.hz};--bx:${PLACE.bx};${list(SHAPE)}}${all(":root", "light")}@media (prefers-color-scheme: dark){${all(":root", "dark")}}${all(':root[data-appearance="light"]', "light")}${all(':root[data-appearance="dark"]', "dark")}${night}`;
}
