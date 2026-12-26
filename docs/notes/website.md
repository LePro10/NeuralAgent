# The website (D120)

Plain HTML and one small stylesheet. The first view needs no script; React runs only where a page has
state (download, changelog, 404). Every page is one calm room, paper by day and ink by night (the visitor's system decides, there is
no switch), and in it one window: a pane of glass with one landscape behind it. The app stands on that glass.

## The place: how a page is made
1. **`src/site/place.ts` is the only file that says what the place is**: photographs, the hour of each page by day and on a dark
   system, the room's colours, glass, buttons, corners. Another place = other values there and other `hour-*` pictures.
2. A page: `<SiteFrame current="/features/">` (room, header, footer; the hour comes from `PLACE.pages`), in it `<PageHead>` (words on
   the left, the window on the right with `thing="ask"`: what the page is about; `small` for pages that are only read; neither: the bare
   view, only on 404) and `<Sheet>` (text on the paper) with `<Column>` parts.
3. `<Pane>` is the window: the view sharp, a polished edge, and the light of its hour on the wall around it (`--glow`). Where the landscape
   stands in it follows from the pane's size alone: skyline at `--hz` of its height, the lonely hill at `--bx` of its width.
   What can stand in it is in `frame/Things.tsx` (window, half window, question, agents, chat, two phones): the same glass on every page.
4. Pressed first: `.pill`; second: `.pill.pill--quiet`; both in `.actions` (or `<Actions />`); a word that leads on: `.more`.
5. Frosted glass is prepared, never `backdrop-filter`: a small blurred copy (`hour-*-soft`, brighter by day, dimmer from the blue hour on)
   lies over the pane at exactly the same place and is cut out (`clip-path`) where the glass is frosted. After every change of a photograph: `node scripts/site-place.mjs`.
6. Depth (`depth.ts`): far, near and glass move a few pixels against each other with the mouse, never with the scroll.
7. Between pages `@view-transition` keeps the window: it takes its new place and light (`place.css`, `.pane--first`).
8. `/demo/`: the header and the view come in the HTML (`render.tsx`), the rest is `src/demo/stage.tsx`; the app inside is untouched,
   only its ground is clear (`ground=clear`). Its appearance menu changes the room and the hour as well.

## Structure
- **Entries**: `apps/web/<page>/index.html` (head, stylesheets, `<!--page:NAME-->`) and a script:
  `src/landing.ts` (start page), `src/plain.ts` (features, security, imprint, privacy, terms), or
  `src/{download,changelog,simple}.tsx` (hydrated). `prerender.ts` (Vite plugin) puts the page's markup
  into the marker in dev and in the build; page name to component: `src/site/render.tsx`.
- `src/site/client.ts`: what every page does in the browser (visit count, download button for the
  visitor's system, version in the footer, copy buttons, old hashes).
- **Style**: `src/site/place.css` (room, window, buttons, header, footer; only classes, the demo uses it too), `tokens.css`
  (fonts, shadows, the one left edge `--edge`), `site.css` (type), `frame/device.css` (the window and the iPhone).
- **Frame** `src/site/frame/`: `SiteFrame` (header, footer, `Actions`), `Place` (`Pane`, `Frost`, `Sheet`), `Things` (what stands in the window), `Device` (`Window`, `Phone`,
  `Picture`), `Copy`, `Mark`. Links: `FRAME_NAV` / `FRAME_FOOTER` in `site/content.ts`.
- **Start page** `src/site/landing/`: `Landing.tsx` (all words) and `landing.css`; its window changes with `hours.ts`. Other pages:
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

## The start page: one window that changes
The window is the app; then it becomes the question, the list of the thirteen agents and the phone. The day passes behind it (noon,
golden, blue, night; on a dark system blue, late, moon, night), and with the night the light goes out in the room.
- **Two layouts, one markup** (`landing/`): from 1000 x 600 px with a script and without reduced motion (`ONE` in `place.ts`, the same
  condition in `landing.css`) there is one pane. The words rest beside it, and when the next ones come (`hours.ts` sets `data-now`) it clears
  to the view, changes its shape, place and hour in its own time, and the next part appears. Else every screen has a pane of its own; that
  needs no script, and there the end of the page is night in plain markup (`.dim`).
- **One clock**: only six registered properties move (`--pw --ph --px --pr --bx --hz`, `MOVES` in `place.ts`); place, edge, shadow and view
  are worked out from them in the same frame. Never give one of these parts a transition of its own, or they part when the computer is busy.
- **Words and window never share a place**: old words go first (0.14 s), new ones come when the pane has left their side (0.62 s).
  The later pictures are decoded while the first screen is read (`hours.ts`, `ready`).
- **Landscape**: `hour-{noon,golden,blue,late,moon,night}{,-small,-tall}.webp`, made by `scripts/site-landscape.py` from four panoramas of
  Poly Haven (https://polyhaven.com, CC0; photographs Greg Zaal, processing Jarod Guest): `qwantani_noon`, `qwantani_sunset`,
  `qwantani_dusk_2` (blue, late), `qwantani_moonrise` (moon, night; the land in moonlight and the glimmer on the lake are graded). A lens of 58 degrees, so the far shore stands large in the window.
- **Glass**: `glass-*` are the app without a background (`pnpm site:pictures glass-window glass-ask glass-next glass-phone glass-question glass-chat glass-agents`);
  `glass-window` has thin paper, the page frosts the view behind it where the papers lie (`PAPERS` in `Things.tsx`; `RECTS=1` prints
  them). On a phone the four agents of the window stand as a list (`glass-agents`).
  Pale words of the app are made darker (by day) or lighter (at night) in these pictures until they reach 4.5:1 on the glass (`readable`).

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
- One time everywhere: 12:05 (`NOON_TIME` in the script, the status bar in `frame/Device.tsx`); only the phone of "Good night" says 22:40. Two phones on the page at most.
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
