# The website (D102)

Built from the Fluid Goo site kit (fluid-goo 0.20). Public pages and `/admin/`; the web remote `/app/`
(`src/remote/`) is separate.

## Structure
- **Entries** (`apps/web/src/*.tsx` + a `<page>/index.html`): `landing`, `features`, `security`, `download`,
  `changelog`, `legal` (imprint/privacy/terms), `simple` (404), `admin/main.tsx`, `demo/main.tsx`. Each starts with
  `import "./site/frame/boot"` (CSS order, theme, cookieless visit count) and renders its page in `<SiteFrame>`.
- **Frame** `site/frame/SiteFrame.tsx` (+ `frame.css`): FluidApp, SitePage, header bar, footer, system-blue accent.
  Its header comment is the contract (entry HTML needs the theme snippet as the first script in `<head>`).
  Links and footer columns: `FRAME_NAV` / `FRAME_FOOTER` in `site/content.ts`.
- **Pages** `site/pages/<name>/` (features, security, download, changelog, legal, notfound; `shared/` has
  `PageHead` and the closing block). **Landing** `site/landing/` (Hero, Facts, Calm, Live, Remote, Get,
  Questions). Facts (agents, platforms, FAQ, spec) in `site/content/*`, checked by `static.test.ts`.
- Live demo frame on the landing: `site/stage/LiveFrame.tsx` and `world.ts`, driven through the control API in
  `demo/api.ts` (`demo/**` is not edited for the site).

## Add a page
1. `apps/web/<name>/index.html` (copy `features/index.html`: root div, color-scheme meta, theme snippet).
2. `apps/web/src/<name>.tsx` (boot, `SiteFrame`, your page), `site/pages/<name>/`.
3. Add the entry to the `input` list in `apps/web/vite.config.ts` and the link to `FRAME_NAV` or `FRAME_FOOTER`.
4. Trailing-slash links only (`/features/`); `static.test.ts` enforces it.

## Scroll-scene rules
One motion per section, scrubbed by scroll (no timers, no scroll-jacking); nothing moves while the visitor
is meant to read; pinned stretches at most about two screens; the resting state is the finished state, and
reduced motion shows that end state. Show facts the app really does (no shelved features, D98); the
signature scene uses the app's real default light (D100). Phones: a poster per chapter, not a live frame.

## Posters and share cards
- `node scripts/site-posters.mjs http://localhost:<vite port>` renders `apps/web/public/demo/{desk,phone}-<name>-{light,dark}.webp`
  from the live demo (seeded, fixed clock; needs playwright-core with Chromium). Re-run after any demo or light change.
- `node scripts/site-og.mjs` regenerates `og.png` and `og/*.png` (share cards).

## View and check
- `cd apps/web && npx vite --port <p> --strictPort`; `/admin/?mock` shows the admin with mock data (dev only,
  `src/admin/dev/mock.ts`; flags `&slow &fail &empty &signedout`; screens `#overview #users #reports ...`).
  `/api/*` answers 502 in dev: that is the error state, not a bug.
- Check routine: shots at 1440x900 and 360x780, light and dark, evenly spaced scroll positions; no sideways
  scroll at 360, no console errors, reduced motion. Then `pnpm --filter @neuralagent/web typecheck|build|test`
  and `pnpm lint:tokens`.
