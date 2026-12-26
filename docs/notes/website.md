# The website (D120)

Plain HTML and one small stylesheet. The first view needs no script; React runs only where a page has
state (download, changelog, 404). Every page stands in one landscape, by day or by night: the visitor's
system decides, there is no switch.

## The place: how a page is made
1. **`src/site/place.ts` is the only file that says what the place is**: photographs, the hour of each page by day and on a dark
   system, veil, ink, glass, buttons, corners. Another place = other values there and other `hour-*` pictures.
2. A page: `<SiteFrame current="/features/">` (landscape, header, footer; the hour comes from `PLACE.pages`), in it `<PageHead>`
   (words in the sky) and `<Sheet>` (dense glass to read on) with `<Column>` parts. The start page names one hour per `data-screen`.
3. A part of the app on glass: `<Glass className="...">` with a `glass-*` picture (no ground); `--tint`, `--r`, `--rim` change the slab.
4. Pressed first: `.pill`; second: `.pill.pill--quiet`; both in `.actions` (or `<Actions />`); a word that leads on: `.more`.
5. Glass is prepared, never `backdrop-filter`: a small blurred copy (`hour-*-soft`) lies fixed under the photograph's place and is cut
   out by the slab. After every change of a photograph: `node scripts/site-place.mjs`.
6. So nothing around a `Glass` may become the containing block of fixed things: no transform, filter, `will-change`, `container-type`.
7. Hours change in time, not with the scroll position (`hours.ts`); between pages `@view-transition` keeps the place (`place.css`).
8. `/demo/`: place, header and glass come in the HTML (`render.tsx`), the rest is `src/demo/stage.tsx`; the app inside is untouched,
   only its ground is clear (`ground=clear`). Its appearance menu moves the hour as well.
9. Words on the sky need 4.5:1 at every width: measure again after a new photograph (veil in `place.ts`).

## Structure
- **Entries**: `apps/web/<page>/index.html` (head, stylesheets, `<!--page:NAME-->`) and a script:
  `src/landing.ts` (start page), `src/plain.ts` (features, security, imprint, privacy, terms), or
  `src/{download,changelog,simple}.tsx` (hydrated). `prerender.ts` (Vite plugin) puts the page's markup
  into the marker in dev and in the build; page name to component: `src/site/render.tsx`.
- `src/site/client.ts`: what every page does in the browser (visit count, download button for the
  visitor's system, version in the footer, copy buttons, old hashes).
- **Style**: `src/site/place.css` (landscape, glass, buttons, header, footer; only classes, the demo uses it too), `tokens.css`
  (fonts, shadows, the one left edge `--edge`), `site.css` (type), `frame/device.css` (the window and the iPhone).
- **Frame** `src/site/frame/`: `SiteFrame` (header, footer, `Actions`), `Place` (`Glass`, `Sheet`), `Device` (`Window`, `Phone`,
  `Picture`), `Copy`, `Mark`. Links: `FRAME_NAV` / `FRAME_FOOTER` in `site/content.ts`.
- **Start page** `src/site/landing/`: `Landing.tsx` (all words) and `landing.css`; its light moves with `hours.ts`. Other pages:
  `src/site/pages/<name>/`. Facts (agents, FAQ, spec, security) in `src/site/content/*`. The questions are
  on `/features/#faq`; after editing `faq.ts` run
  `node --experimental-strip-types apps/web/src/site/content/sync-static.ts`.
- **Download**: every download button leads to `/download/`; its first button is the build for the visitor's system
  (`/download/latest/<kind>`), also when the release server does not answer: then only version and date are missing.
- **Demo** `/demo/` (React, Fluid Goo): the window in glass or the phone around the running app; scenes in
  `src/demo/SCENES.md`.

## The small world
Everything shown plays in one project, "Jetty House", a wooden house for rent on a lake: Sam Keller has
three agents on its website (Fix the login, Add dark mode, Make it work on phones).
`src/demo/daemon/house.ts` holds the story and its words, `public/demo/house/` the website they work on
(photos: Poly Haven `bell_park_pier` and `lakeside_night`, CC0, regraded).

## The start page: one picture
One lake, photographed from the same spot at four hours; it stands still behind the page and its light goes over to the next hour
when the next screen comes (noon, golden, blue, night; on a dark system golden, blue, night, dawn). Without a script it stays noon.
- **Landscape**: `hour-{noon,golden,blue,night,dawn}{,-small,-tall}.webp`, made by `scripts/site-landscape.py` from four panoramas of
  Poly Haven (https://polyhaven.com, CC0; photographs Greg Zaal, processing Jarod Guest): `qwantani_noon`, `qwantani_sunset`,
  `qwantani_dusk_2`, `qwantani_moonrise`.
- **Glass**: `glass-*` are the app without a background (`pnpm site:pictures glass-window glass-ask glass-agents glass-done`); on a
  phone the four agents of the window stand as a list (`glass-agents`).

## Pictures, film and share cards
```
pnpm site:pictures                      # everything, 10 to 25 minutes; needs ffmpeg and cwebp
pnpm site:pictures stills cards         # only these; or film, or one name: film-window-light, grid, letter, next, house, og
```
`scripts/site-pictures.mjs` opens the real app in the demo's frame, moves its clock by hand and takes it
picture by picture: nothing is drawn or edited. Run it after every visible change of the app, best on a
Mac (system font), then look at the start page at 1440 and 390 px, light and dark. It writes
`src/site/media/` and `public/og*.png`. The film is one story for three cameras (window, a narrower
window for tablets, phone) on one timeline (`STORY`); keep a film under 2.5 MB. The very large question (`letter`) is drawn
sharp at 7 times its size, without its own hairline: the page draws the edge. A full run ends with the names of files in
`src/site/media/` that it did not write: no page uses them, delete them.

## Rules
- Scrolling only scrolls. Movement plays in time, once, and rests; the first picture is there from the
  first paint. Reduced motion and data saver get the last picture.
- One time everywhere: 12:05 (`NOON_TIME` in the script, the status bar in `frame/Device.tsx`). Two phones on the page at most.
- What the page says about code: NeuralAgent keeps it on the computer. Not more: the agents talk to their own providers.
- Only the real product; a word in a picture is at least 13 px on the page (a close-up instead of small
  print). The iPhone is 393 x 852 pt in a 432.2 x 891.2 pt body and is never cropped.
- The app's coloured light stays off on the site (`edge=off`). No em dash, no invented numbers.
- The app (`/app/`) and the kit are not loaded by a public page; only `/demo/` starts the app.

## Add a page
`apps/web/<name>/index.html` (copy `features/index.html`), a component in `src/site/pages/<name>/`, a line
in `render.tsx`, the entry in the `input` list of `vite.config.ts`, the link in `content.ts`, the address in
`public/sitemap.xml`. Trailing-slash links only (`static.test.ts` checks).

## View and check
- `cd apps/web && npx vite --port <p> --strictPort`; `/admin/?mock` shows the admin with mock data (dev only,
  `src/admin/dev/mock.ts`; flags `&slow &fail &empty &signedout`; screens `#overview #users #reports ...`).
  `/api/*` answers 502 in dev: that is the offline state, not a bug.
- Look at 320, 393, 768, 1024, 1440 and 2560 px, light and dark. Then
  `pnpm --filter @neuralagent/web typecheck|build|test` and `pnpm lint:tokens`.
