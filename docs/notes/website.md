# The website (D102, landing D108)

Built from the Fluid Goo site kit (fluid-goo 0.22.1). Public pages and `/admin/`; the web remote `/app/`
(`src/remote/`) is separate.

## Structure
- **Entries** (`apps/web/src/*.tsx` + a `<page>/index.html`): `landing`, `features`, `security`, `download`,
  `changelog`, `legal` (imprint/privacy/terms), `simple` (404), `admin/main.tsx`, `demo/main.tsx`. Each starts with
  `import "./site/frame/boot"` (CSS order, theme, cookieless visit count) and renders its page in `<SiteFrame>`.
- **Frame** `site/frame/SiteFrame.tsx` (+ `frame.css`): FluidApp, SitePage, header bar, footer, system-blue accent.
  Its header comment is the contract (entry HTML needs the theme snippet as the first script in `<head>`).
  Links and footer columns: `FRAME_NAV` / `FRAME_FOOTER` in `site/content.ts`.
- **Pages** `site/pages/<name>/` (features, security, download, changelog, legal, notfound; `shared/PageHead`:
  every page has the same lake head, bar and left edge). Facts (agents, platforms, FAQ, spec) in
  `site/content/*`, checked by `static.test.ts`.
- **Landing** `site/landing/` (Hero, Get, Agents, Safe, Questions) and the story `site/story/`: `Story`,
  `Screen` (the stills), `LiveApp` (the running app), `useLive` (which one shows), `shots.ts` (list of
  stills), `targets.gen.json` (where Allow and others are in a still). `site/frame/`: `SiteFrame`, `Mark`,
  `Still` (a whole still or a named part), `lake.css`, `frame.css`.
- **Demo** (`demo/`): the same window on the same lake; scenes in `demo/SCENES.md`, named presses in
  `demo/acts.ts`.
- `vite.config.ts` `kitForPages()`: the public pages import the kit as `?pages`, a copy without what they
  do not use.
- In the built CSS the kit's `styles.css` comes after the site's: overriding a kit class needs higher
  specificity. The minifier empties `border-image: none` (use the longhand). Check the built site.
- Headless Playwright WebKit paints no backdrop blur: judge glass in Chromium or Safari.

## Add a page
1. `apps/web/<name>/index.html` (copy `features/index.html`: root div, color-scheme meta, theme snippet).
2. `apps/web/src/<name>.tsx` (boot, `SiteFrame`, your page), `site/pages/<name>/`.
3. Add the entry to the `input` list in `apps/web/vite.config.ts` and the link to `FRAME_NAV` or `FRAME_FOOTER`.
4. Trailing-slash links only (`/features/`); `static.test.ts` enforces it.

## Story rules
The scroll position picks a chapter; nothing moves on timers and there is no scroll-jacking. Show only
what the app really does (no shelved features, D98). No CSS imitation of the app: stills or the running
demo. Phones and data saver get stills only. Reduced motion shows the finished state.

## Posters and share cards
After every visible change of the app:
1. `cd apps/web && npx vite --port 5291 --strictPort`
2. `node scripts/site-posters.mjs http://localhost:5291` (stills in `apps/web/public/demo/` and
   `site/story/targets.gen.json`; seeded, needs playwright-core with Chromium). It stops with a name when it
   cannot find something: fix `demo/acts.ts` or `TARGETS` in the script, nowhere else.
3. `node scripts/site-og.mjs` (share cards use the stills).
4. Look at `desk-{work,ask,review}-{light,dark}.webp`, `slim-ask`, `phone-ask`, then the landing at
   1440x900 and 390x844; then web tests, `pnpm lint:tokens`, web build.

The photographs under `apps/web/public/lake/` are Poly Haven `lakeside_dawn` / `lakeside_night` (CC0),
regraded and cropped.

## View and check
- `cd apps/web && npx vite --port <p> --strictPort`; `/admin/?mock` shows the admin with mock data (dev only,
  `src/admin/dev/mock.ts`; flags `&slow &fail &empty &signedout`; screens `#overview #users #reports ...`).
  `/api/*` answers 502 in dev: that is the error state, not a bug.
- Check routine: shots at 1440x900 and 360x780, light and dark, evenly spaced scroll positions; no sideways
  scroll at 360, no console errors, reduced motion. Then `pnpm --filter @neuralagent/web typecheck|build|test`
  and `pnpm lint:tokens`.
