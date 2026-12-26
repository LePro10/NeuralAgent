// Container queries at another interface size (desktop). WebKit compares a container whose width comes from its
// layout by its zoomed width: at 140 % a sheet 339 px wide counts as 475 px for `(max-width: 440px)`, so every narrow
// layout (ours and Fluid Goo's) came too late, and at 80 % too early. Lengths in rem are compared rightly, there and in
// WebView2. The desktop's Vite config runs this over all CSS; browsers keep the sources as they are.
// (scripts/dev/eyes/checks/settings.mjs looks at the result at 140 %.)

/** The root's font size: `.fg-root` on <html>, `--fg-text-md`. */
export const ROOT_PX = 15;

/** `(max-width: 440px)` → `(max-width: 29.3334rem)`. An upper limit is rounded up and a lower one down: a box that is exactly on it still counts. */
export const pxToRem = (query: string): string =>
  query.replace(/(max-(?:\w|-)+:\s*|<=?\s*)?(?<![\w.-])(\d*\.?\d+)px\b/g, (_, upper: string | undefined, n: string) => {
    const rem = (Number(n) / ROOT_PX) * 1e4;
    return `${upper ?? ""}${(upper ? Math.ceil(rem - 1e-6) : Math.floor(rem + 1e-6)) / 1e4}rem`;
  });

/** As a PostCSS plugin (`css.postcss.plugins`). */
export const containerUnits = () => ({
  postcssPlugin: "na-container-units",
  AtRule: {
    container(rule: { params: string }) {
      const params = pxToRem(rule.params);
      if (params !== rule.params) rule.params = params;
    },
  },
});
