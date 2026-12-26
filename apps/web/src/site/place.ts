// THE PLACE. The whole website stands in one landscape, photographed from one spot at several hours. Everything about it is said here
// and nowhere else: which photographs, which hour a page has by day and on a dark system, how deep the sky is drawn for white words,
// the ink on it, the glass on it, the buttons, corners and widths. Another place is another version of this one file (and its
// pictures, scripts/site-place.mjs). prerender.ts writes it into the head of every public page as custom properties (`placeCss`),
// place.css uses them, frame/Place.tsx draws them. Manual: docs/notes/website.md.

export type Hour = "noon" | "golden" | "blue" | "night" | "dawn";
export type Look = "light" | "dark";

/** The upper sky is a little deeper than photographed, as through a graduated filter: white words need 4.5:1 on it. */
const veil = (top: number, middle: number, land: number) => `linear-gradient(rgb(4 14 40 / ${top}), rgb(4 14 40 / ${middle}) 48%, rgb(4 14 40 / ${land}) 74%)`; // token-ok
/** The same upright, where words reach further down the sky: even down to `end`, clear at `clear`. */
const tallVeil = (deep: number, end: string, clear: string, land = 0.06) => `linear-gradient(rgb(4 14 40 / ${deep}), rgb(4 14 40 / ${deep}) ${end}, rgb(4 14 40 / ${land}) ${clear})`; // token-ok

export const PLACE = {
  /** Files in media/: `hour-<name>.webp` (2880 x 1800), `-small` (1600), `-tall` (984 x 2000, a phone held upright), `-soft` and `-soft-tall` (behind glass). */
  file: "hour",
  /** What stays in view when the window has another shape than the picture (object-position). */
  at: "50% 72%",
  /** Every photograph: its veil, wide and upright, and its colours from top to bottom, there before the picture is. */
  hours: {
    noon: { veil: veil(0.46, 0.41, 0.08), tall: tallVeil(0.52, "max(54%, 460px)", "max(78%, 600px)", 0.12), wash: ["#223a6a", "#48719a", "#7f9fb4", "#8a9aa6", "#6d6a5a", "#5a4a30"] }, // token-ok
    golden: { veil: veil(0.46, 0.41, 0.08), tall: tallVeil(0.48, "max(48%, 450px)", "max(62%, 560px)"), wash: ["#30385a", "#5c6b89", "#a08d78", "#a88655", "#46352a", "#201208"] }, // token-ok
    blue: { veil: veil(0.46, 0.41, 0.08), tall: tallVeil(0.48, "max(48%, 450px)", "max(62%, 560px)"), wash: ["#2b3364", "#494b7b", "#725b80", "#5c4869", "#28203a", "#0e0b0f"] }, // token-ok
    night: { veil: veil(0.46, 0.41, 0.08), tall: tallVeil(0.48, "max(48%, 450px)", "max(62%, 560px)"), wash: ["#000c22", "#021b3e", "#0c3460", "#233f5c", "#1c1f1c", "#1b160f"] }, // token-ok
    dawn: { veil: veil(0.46, 0.41, 0.08), tall: tallVeil(0.48, "max(48%, 450px)", "max(62%, 560px)"), wash: ["#231836", "#4c2f50", "#7a5a62", "#613c40", "#201624", "#0b0403"] }, // token-ok
  } satisfies Record<Hour, { veil: string; tall: string; wash: string[] }>,
  /** On a dark system every hour is a later one. */
  dark: { noon: "golden", golden: "blue", blue: "night", night: "dawn", dawn: "dawn" } satisfies Record<Hour, Hour>,
  /** The hour of each page. The start page names one for each of its screens. `/` and what its two buttons lead to are the same light. */
  pages: {
    "/": ["noon", "golden", "blue", "night"],
    "/download/": ["noon"], "/demo/": ["noon"],
    "/features/": ["golden"], "/changelog/": ["golden"], "/security/": ["blue"],
    "/imprint/": ["blue"], "/privacy/": ["blue"], "/terms/": ["blue"],
    "/404": ["night"],
  } satisfies Record<string, Hour[]> as Record<string, Hour[]>,
};

/** Custom properties by look. `sky-*` on the photograph, `on-*` on the dense glass of a sheet, the rest is the glass itself. */
const TOKENS: Record<Look, Record<string, string>> = {
  light: {
    "sky-ink": "#fff", "sky-soft": "rgb(255 255 255 / 0.94)", "sky-shade": "0 0 0.8em rgb(8 20 44 / 0.42)", // token-ok
    /** The dark the page ends in, under the footer, and what is seen when a page is pulled too far. */
    ground: "#050912", // token-ok
    // Pressed first, pressed second (on the sky; on a sheet place.css turns them over).
    "sky-btn": "#fff", "sky-btn-over": "#e6ecf6", "sky-btn-ink": "#10203c", // token-ok
    "sky-quiet": "rgb(9 24 56 / 0.24)", "sky-quiet-over": "rgb(9 24 56 / 0.4)", "sky-quiet-line": "rgb(255 255 255 / 0.5)", // token-ok
    // Glass with a part of the app on it, dense glass with text on it, glass as wide as a line of marks.
    "slab-app": "rgb(240 244 252 / 0.62)", "slab-card": "rgb(240 244 252 / 0.76)", "slab-sheet": "rgb(247 249 253 / 0.88)", "slab-row": "rgb(20 24 58 / 0.44)", // token-ok
    // The polished edge: how much light is in it, and its two lit lines.
    "slab-rim": "linear-gradient(155deg, rgb(255 255 255 / 0.62), rgb(255 255 255 / 0.2) 28%, rgb(255 255 255 / 0.12) 66%, rgb(255 255 255 / 0.46))", // token-ok
    "slab-line": "rgb(255 255 255 / 0.7)", "slab-inner": "rgb(255 255 255 / 0.6)", // token-ok
    "slab-shadow": "0 2px 6px rgb(4 10 26 / 0.16), 0 28px 60px -18px rgb(4 10 26 / 0.46), 0 70px 120px -50px rgb(4 10 26 / 0.55)", // token-ok
    "on-ink": "#15181f", "on-soft": "#434956", "on-faint": "#596070", "on-line": "rgb(16 24 48 / 0.14)", "on-fill": "rgb(16 28 60 / 0.07)", "on-link": "#0a53b0", // token-ok
    "on-btn": "#10203c", "on-btn-over": "#22365c", "on-btn-ink": "#fff", // token-ok
  },
  dark: {
    "slab-app": "rgb(10 14 28 / 0.6)", "slab-card": "rgb(10 14 28 / 0.56)", "slab-sheet": "rgb(11 15 28 / 0.82)", // token-ok
    "slab-rim": "linear-gradient(155deg, rgb(255 255 255 / 0.34), rgb(255 255 255 / 0.1) 28%, rgb(255 255 255 / 0.05) 66%, rgb(255 255 255 / 0.24))", // token-ok
    "slab-line": "rgb(255 255 255 / 0.42)", "slab-inner": "rgb(255 255 255 / 0.26)", // token-ok
    "on-ink": "#f4f6fb", "on-soft": "#bcc3d2", "on-faint": "#a0a8b8", "on-line": "rgb(255 255 255 / 0.15)", "on-fill": "rgb(255 255 255 / 0.09)", "on-link": "#93c2ff", // token-ok
    "on-btn": "#fff", "on-btn-over": "#dfe5f0", "on-btn-ink": "#10203c", // token-ok
  },
};
/** The same everywhere: corners (large for a window or sheet, for a card), the width of the polished edge, the widest sheet. */
const SHAPE = { "r-sheet": "30px", "r-card": "28px", rim: "7px", "sheet-width": "1080px" };

const HOURS = Object.keys(PLACE.hours) as Hour[];
/** The hour a page shows on this look. */
export const hourOf = (h: Hour, look: Look): Hour => (look === "dark" ? PLACE.dark[h] : h);

/** All of the above as custom properties. A page follows the system; `data-appearance` on <html> (the demo's menu) goes before it. */
export function placeCss(): string {
  const list = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `--${k}:${v};`).join("");
  const sky = (look: Look, tall: boolean) =>
    HOURS.map((h) => {
      const p = PLACE.hours[hourOf(h, look)];
      return `--veil-${h}:${tall ? p.tall : p.veil};${tall ? "" : `--wash-${h}:linear-gradient(${p.wash.join(",")});`}`;
    }).join("");
  const upright = "(max-width: 699.98px) and (orientation: portrait)";
  const day = `:root{--at:${PLACE.at};${list(SHAPE)}}`;
  const both = (at: string, look: Look) => `${at}{${list(TOKENS[look])}${sky(look, false)}}@media ${upright}{${at}{${sky(look, true)}}}`;
  // Early in the head, so a browser knows in time that this page takes part in the passage from the last one.
  const passage = "@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}";
  return `${passage}${day}${both(":root", "light")}@media (prefers-color-scheme: dark){${both(":root", "dark")}}${both(':root[data-appearance="light"]', "light")}${both(':root[data-appearance="dark"]', "dark")}`;
}
