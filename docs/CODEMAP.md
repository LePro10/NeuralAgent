# CODEMAP – NeuralAgent

Generated 2026-12-11 by `node scripts/codemap.mjs` (939 files). Do not edit by hand; regenerate after adding,
renaming or deleting files. Per file: (lines) — purpose (first doc comment) · main types/functions/exports.
Look here first, then read only the files you need (Grep this file instead of reading it whole).

Generated, not listed: `packages/protocol/src/gen/` (146 files, from `crates/na-protocol` via `cargo test`).

## apps/android/
- **capacitor.config.ts** (20) — The app is the web remote served by the relay (`/app`), wrapped with native push, sign-in

## apps/android/android/app/src/debug/java/dev/neuralhub/neuralagent/
- **WidgetDebugReceiver.java** (44) — `class WidgetDebugReceiver, onReceive()`

## apps/android/android/app/src/main/java/dev/neuralhub/neuralagent/
- **AgentTile.java** (25) — `class AgentTile, onStartListening(), onClick()`
- **AgentWidget.java** (25) — `class AgentWidget`
- **CallAudio.java** (263) — `class CallAudio, onAudioDevicesAdded(), onAudioDevicesRemoved()`
- **CallService.java** (126) — `class CallService, onStartCommand(), onTaskRemoved(), onDestroy(), onBind()`
- **CallTile.java** (29) — `class CallTile, onStartListening(), onClick()`
- **MainActivity.java** (167) — `class MainActivity, onCreate(), onPageStarted(), onPageCommitVisible(), onNewIntent(), onDestroy(), onResume()`
- **NativePlugin.java** (359) — `class NativePlugin, load(), callResume(), callActive(), readClipboardImage(), shareFile(), copyText(), callRoute(), pushState(), pushToken(), screenCorner(), dropToken(), setStatus(), setSnapshot()` +3
- **NeedsYouWidget.java** (19) — `class NeedsYouWidget`
- **PushService.java** (120) — `class PushService, onMessageReceived(), onNewToken()`
- **Status.java** (92) — `class Status`
- **StripWidget.java** (19) — `class StripWidget`
- **UsageWidget.java** (19) — `class UsageWidget`
- **WidgetData.java** (239) — `class WidgetData, class Agent, class Limit`
- **Widgets.java** (303) — `class Widgets, class Provider, onUpdate(), onAppWidgetOptionsChanged()`

## apps/browser-extension/
- **background.js** (322) — NeuralAgent Browser: the service worker. Keeps one WebSocket to the app on this computer
- **pagescripts.js** (92) — Functions injected into pages with chrome.scripting.executeScript. Each one must be fully · `readPage(), listLinks(), clickElement(), typeInto(), scrollPage()`
- **popup.js** (53)
- **protocol.js** (52) — Pure helpers shared by the service worker and the tests (no chrome.* here). · `parsePairCode(), MAX_TEXT, COMMAND_TIMEOUT_MS, clipText(), backoff(), browserLabel(), class KeyedQueue, withTimeout()`
- **protocol.test.mjs** (47)

## apps/desktop/
- **vite.config.ts** (21) — Tauri expects a fixed port and must see Rust-side errors in the terminal.

## apps/desktop/src/
- **dev-browser.tsx** (117) — Dev only: the desktop UI in a plain browser (UI tests, debugging). Not part of the build.
- **hud.tsx** (54)
- **main.tsx** (236)

## apps/desktop/src-tauri/
- **build.rs** (4)

## apps/desktop/src-tauri/src/
- **autostart.rs** (890) — Starting NeuralAgent without anyone at the computer (D60): Settings → System → "Start · `const LOGIN_LABEL, const BOOT_LABEL, const WINDOW_LABEL, enum ServiceStart, struct Autostart, enum Os, struct Ctx, enum Step, status(), plan(), refresh(), installable(), set(), login_host_installed()` +1
- **daemon.rs** (291) — Finds or starts `neuralagentd`. · `const APP_ID, const PROTOCOL, struct DaemonInfo, data_dir(), running_daemon(), ensure(), install_binary(), lean(), detach(), wait_gone(), stop(), keep_service_on_exit(), on_app_exit(), restart_newest()`
- **dictations.rs** (140) — The last dictations, kept on this computer so a text is not lost when the app it was typed · `const KEEP, struct Dictation, struct Dictations`
- **duck.rs** (987) — Lowers other audio while the user talks to the computer (D73, `docs/notes/ducking.md`): while · `const DEFAULT_LEVEL, enum Reason, enum Route, struct Target, trait Backend, impl Backend for Box, struct Duck, struct Ducking, voice(), configure(), duck_call(), struct DuckApp, duck_apps(), duck_allow_apps()`
- **hud.rs** (87) — A small pill at the bottom of the screen while dictating or after "Hey Neural", so the user · `create(), update(), hud_call()`
- **lib.rs** (302) — `run_service(), run()`
- **main.rs** (11) — Prevents an extra console window on Windows in release builds.
- **mic.rs** (198) — Microphone capture: the default input device as 16 kHz mono f32 chunks. · `take_level(), meter(), struct Mic, probe(), impl Drop for Mic`
- **models.rs** (3) — Voice models moved to `na_voice::download` so the daemon can manage them for remote clients.
- **permissions.rs** (353) — Settings → System → Permissions (D58): what macOS lets NeuralAgent do, checked live without · `enum State, struct Permission, list(), pane(), request(), open(), repair(), lost_since_last_run()`
- **service.rs** (581) — `neuralagent --service [--mode app|login|boot]`: the host that keeps `neuralagentd` running · `const LOCK, const STOP, const RESTART, const HANDOVER, enum Mode, parse_mode(), installed_app(), running(), active_mode(), app_program(), start_from_app(), main()`
- **system.rs** (89) — Tauri commands for Settings → System (permissions, autostart) and the check after start that · `struct SystemStatus, system_status(), system_request(), system_open(), system_repair(), system_autostart(), self_check()`
- **test_instance.rs** (245) — A test app: a second NeuralAgent next to the installed one, to try a build with real agents · `const MARKER, decide(), init(), active(), name(), installed_data_dir(), check_home(), home(), check_start(), refuse(), write_marker(), may_signal(), may_stop()`
- **tray.rs** (156) — Menu bar / tray icon: shows how many agents need you, opens the window, and quits either just · `create(), update(), show_main()`
- **update.rs** (212) — App updates from agent.neuralhub.dev (Tauri updater, signed with the release key). Installing · `struct UpdateInfo, update_server(), update_check(), update_install()`
- **voice.rs** (555) — Voice on the desktop: hold a hotkey to dictate into any app, and the "Hey Neural" wake word. · `struct VoiceConfig, impl Default for VoiceConfig, enum Activity, struct VoiceStatus, struct Voice, impl Drop for WakeLoop, on_shortcut()`

## apps/desktop/src-tauri/src/duck/
- **linux.rs** (165) — Linux: each playing stream's own volume through `pactl` (PulseAudio, or PipeWire with · `struct Streams, impl Backend for Streams`
- **mac.rs** (355) — macOS: the system output volume (Core Audio, no permission needed) and the own volume of · `struct System, impl Backend for System, apps(), struct Players, impl Backend for Players`
- **win.rs** (148) — Windows: the own volume of every other app's audio session on the default output (WASAPI · `struct Sessions, impl Backend for Sessions`

## apps/web/
- **vite.config.ts** (68) — One version for everything: the Cargo workspace's (scripts/set-version.mjs).

## apps/web/public/
- **install.sh** (31) — Installs or updates NeuralAgent on macOS:

## apps/web/public/app/
- **sw.js** (86) — Web remote service worker: shows "an agent needs you" pushes and opens that agent on tap.

## apps/web/src/
- **brand.tsx** (45) — The NeuralAgent mark: an N built from terminal panes (same shape as BrandMark in the app). · `BrandMark(), Brand(), Footer()`
- **changelog.tsx** (12) — /changelog entry on the Fluid Goo frame. Page: src/site/pages/changelog/. Data: virtual:changelog (CHANGELOG.…
- **download.tsx** (12) — /download entry on the Fluid Goo frame. Page: src/site/pages/download/.
- **features.tsx** (12) — /features entry: the spec sheet on the Fluid Goo frame (src/site/frame/SiteFrame.tsx). Page: src/site/pages/f…
- **landing.tsx** (12) — Landing page entry (`/`) on the Fluid Goo frame (site/frame). The page itself: site/landing/Landing.tsx.
- **legal.tsx** (12) — /imprint, /privacy, /terms entry (one bundle, picked by <body data-page>) on the Fluid Goo frame. Page: src/s…
- **security.tsx** (12) — /security entry: the sealed-in-transit walkthrough on the Fluid Goo frame. Page: src/site/pages/security/.
- **simple.tsx** (12) — 404 entry (404.html), on the Fluid Goo frame (src/site/frame/SiteFrame.tsx). Page: src/site/pages/notfound/.

## apps/web/src/admin/
- **Activity.tsx** (53) — `Activity()`
- **ApiKeys.tsx** (128) — `ApiKeys()`
- **App.tsx** (112) — `Screen(), App()`
- **Dashboard.tsx** (158) — `type Tab, type Period, type Go, Dashboard()`
- **Diagnostics.tsx** (93) — `Diagnostics()`
- **Downloads.tsx** (49) — `Downloads()`
- **Overview.tsx** (81) — `Overview()`
- **Reports.tsx** (273) — `Reports()`
- **Requests.tsx** (42) — `Requests(), statusTag`
- **SignIn.tsx** (61) — `SignIn()`
- **Usage.tsx** (68) — `Usage()`
- **Users.tsx** (262) — `Devices(), Users()`
- **api.ts** (358) — Typed client for the relay's JSON API (same origin). The access token lives in memory only; · `interface User, interface Device, type DayStats, interface Count, interface Installs, interface Stats, type ReportStatus, interface Report, interface ReportAnswer, interface ReportDetail, type KeyScope, interface ApiKey, interface AuditEntry, interface Session` +12
- **charts.tsx** (51) — Counter views on Fluid Goo's Charts and Settings rows. · `DayChart(), DayKeyChart(), CountList()`
- **countries.ts** (39) — Country helpers: flag emoji from a 2-letter code and a display name. · `flag(), countryName(), countryTag, countryLabel`
- **format.ts** (23) — `bytes(), ago(), date`
- **hooks.ts** (38) — `interface Polled, usePolled()`
- **main.tsx** (18) — Dev only (stripped from the build): `?mock` fills the screens with sample data, no relay needed.
- **ui.tsx** (119) — Small shared pieces of the admin screens, all built from Fluid Goo parts. · `fail, useAction(), useConfirm(), useNarrow(), ErrorBanner(), ListSkeleton(), StatSkeletons(), NoData, prefixed()`

## apps/web/src/admin/dev/
- **mock.ts** (122) — DEV ONLY: `/admin/?mock` answers the relay's JSON API with sample data so every screen can be looked at

## apps/web/src/demo/
- **api.ts** (272) — The control API of the live demo: what the landing page (and anything else on the site) can say · `type DemoScene, SCENES, DEMO_VERSION, type DemoView, type DemoActor, type DemoSignal, interface DemoSummary, interface DemoWorld, interface WorldOptions, loadWorld, type SettingsSection, type DemoRoute, type DemoAppearance, type DemoScheme` +10
- **frame.tsx** (221) — A demo frame: the real NeuralAgent app (desktop layout at >= 900 px, phone layout below) running · `bootFrame()`
- **isolate.ts** (220) — Imported first by every demo entry. The demo runs the real app on a page of the real site, so this · `interface Isolation, memoryStorage(), seedFor(), isolate()`
- **main.tsx** (12) — Entry of /demo/. The isolation comes first: the demo shares the site's origin with the real web
- **stage.tsx** (496) — The full-screen /demo/ page: a slim toolbar, one line saying what this is, and one frame (desktop · `bootStage()`

## apps/web/src/demo/daemon/
- **ansi.ts** (121) — ANSI helpers for the fake terminals: colours, boxes and wrapping. The scripted output only uses · `RESET, BOLD, DIM, ITALIC, UNDERLINE, INVERSE, ERASE_LINE, HIDE_CURSOR, SHOW_CURSOR, SNAPSHOT_HEAD, fg, bg, rgb, bgRgb` +15
- **autopilot.ts** (67) — A small, static Autopilot for the demo (D87): one pilot on web-shop, two connectors, a few inbox items. · `autopilotSeed()`
- **clock.ts** (253) — The world's clock: a priority queue of timers on a virtual timeline that can be paused, sped up · `interface ClockOptions, type Cancel, class Cancelled, interface Scope, makeScope(), interface Clock, makeClock()`
- **content.ts** (513) — The files on the simulated disk: three small, believable projects plus a few ordinary folders. · `type Files, HOME, CODE, BILLING, BILLING_WORKING, BILLING_UNTRACKED, SHOP, SHOP_WORKING, DOCS, DOCS_WORKING, HOME_FILES, interface ProjectSeed, PROJECTS`
- **diff.ts** (98) — Line diffs for the fake git: a classic LCS table (files in the demo are small), unified output · `interface DiffLine, interface Hunk, diffLines(), hunks(), counts(), unified()`
- **harness.ts** (54) — Test helper (not shipped: only the tests import it): a protocol client on a world's transport. · `interface Probe, settle, open(), snapshotOf`
- **index.ts** (135) — The fake computer as the landing page and the demo frames see it: `createWorld()` builds the world · `createWorld()`
- **neural-brain.ts** (94) — What a visitor means when they write to Neural. Pure (text and the project names in, an intent · `type Mode, type NeuralIntent, engineOf(), projectOf(), taskOf(), matchNeural()`
- **neural.test.ts** (163) — What a visitor means when they write to Neural (pure), and Neural answering, starting and stopping agents,
- **neural.ts** (473) — Neural, the orchestrator: the conversation (streamed word by word), what it noticed, its notes, · `class Neural`
- **rng.ts** (49) — A small seeded random generator (mulberry32). Everything the fake daemon invents comes from here, · `interface Rng, hash(), makeRng()`
- **scenes.ts** (337) — Building a world: the disk and the projects, a believable past (an agent that finished in · `advanceUntil(), buildScene(), startDirector()`
- **seed.ts** (199) — The starting point of the world: the disk, workspaces, profiles, the CLI catalog, settings, · `catalog, profiles, settings, limits, seedDisk(), workspaces(), neuralHistory(), freshState()`
- **server.ts** (212) — One connection of the protocol, as the daemon sees it: handshake, subscription (snapshot + events), · `class ApiErr, interface CvAttach, class Conn`
- **shell.ts** (621) — A small zsh-like shell on the fake disk: line editing, history, tab completion, pipes and enough · `class Shell`
- **sim.ts** (299) — The simulated computer: one object that holds the protocol state, the virtual clock, the disk and · `HOST, DAEMON_VERSION, FEATURES, type Listener, class Sim`
- **term.ts** (94) — A terminal of the fake computer: what it has printed (bounded), what is attached to it, and who · `type Flow, class Term`
- **units.test.ts** (196) — The small parts: random numbers, the clock, the disk, the shell and the terminal stream.
- **vfs.ts** (231) — The simulated computer's disk: a flat map of absolute paths to text files (and a few binary ones), · `interface VFile, type GitStatus, interface Repo, dirname, basename, join, normalize(), class Vfs, mimeOf()`
- **world.test.ts** (211) — The fake daemon, end to end through its Transport: node --test --experimental-strip-types

## apps/web/src/demo/daemon/agents/
- **run.ts** (1082) — A scripted agent working: beats (say, read, edit, run …) are played with realistic pacing into the · `type Beat, interface SubAgent, interface Question, class Run, class Declined`
- **scripts.ts** (292) — What the simulated agents do: short, believable tasks on the three projects, written as beats. · `type TaskFn, testOutput(), RETRY_PROMPT, webhookRetries, runbookNote, idempotencyKeys, refundEdges, clampQuantity, cartTotals, docsNext, replyTo(), type TaskEntry, TASKS, registerTask()` +1
- **spawn.ts** (171) — Creating, restarting and closing sessions: the one place that knows how a session is made of a · `interface SpawnOpts, taskFor(), promptSession(), createSession(), stopSession(), closeSession(), restartSession()`
- **style.ts** (177) — How each agent CLI looks in the terminal: bullets, result gutters, diffs, permission boxes, the · `type EngineId, interface Style, styleOf, num, sayText(), sayLines(), toolHeader(), resultLines(), diffLines(), plural, banner(), askBox(), inputBox(), statusLine` +3

## apps/web/src/demo/daemon/claude/
- **claude.test.ts** (186) — The intent matcher (pure) and a Claude session answering what a visitor types, through the protocol.
- **cv.ts** (192) — The Claude view of one session: a transcript the app renders as chat (messages, blocks), the · `CLAUDE_MODEL, ATTACH, MODELS, COMMANDS, interface SubTranscript, class CvSession`
- **intent.ts** (97) — What a visitor means when they type into a demo agent. Pure: text in, an intent out, so it can be · `type Topic, type Recipe, type TestRecipe, type Intent, topicOf(), matchIntent()`
- **skills.ts** (714) — What a demo Claude does for what the visitor typed: each intent (intent.ts) becomes a short, · `claudeReply()`

## apps/web/src/demo/daemon/handlers/
- **files.ts** (241) — Folders, files and git as the app asks for them: the folder picker, the file browser, the changes · `fsRoots(), fsList(), fsMkdir(), fileList(), fileRead(), fileSave(), fileUpload(), fileSearch(), gitChanges(), gitDiff(), worktreeMerge(), worktreeDiscard(), workspaceAdd()`
- **index.ts** (378) — The request table of the fake daemon: every `Request` kind gets an answer. Reads are answered in · `handle()`
- **misc.ts** (359) — Everything that is not a terminal, a file or a conversation: settings, profiles, tool servers, · `settingsSet(), profileSave(), profileDelete(), catalogRefresh(), mcpSave(), mcpDelete(), mcpImport(), usageReport(), discordPreview(), remoteSignIn(), remoteSignOut(), remoteEnable(), remotePair(), remoteRevoke()` +12

## apps/web/src/remote/
- **Remote.tsx** (603) — `Remote()`
- **main.tsx** (11)
- **native.ts** (172) — Inside the Android app, which loads this page from the relay: FCM push, sign-in in a Custom · `plugin, REDIRECT, signIn, apkVersion, openOutside, onActive, clipboardImage, copyText, shareFile()`
- **push.ts** (184) — Web Push for the web remote: the service worker, the subscription the relay pushes to, and · `startWorker(), pushState(), enablePush(), disablePush(), syncPush(), takeLaunchRequest(), onOpenRequest(), doneOpening(), rememberNames(), setPushSilent(), getNotifyScope(), setNotifyScope()`
- **session.ts** (61) — The web remote's account and relay link, shared by every screen. One per tab. · `ios, native, deviceName, account, link, useLink(), lastHost, REDIRECT`
- **webUpdate.ts** (23) — The web remote (and the Android shell, which loads it from the relay) runs the build that was · `webUpdate`
- **widgets.test.ts** (74)
- **widgets.ts** (111) — Home-screen widgets (Android app): a compact snapshot of the agents, handed to the native side · `interface WidgetAgent, interface WidgetLimit, interface WidgetSnapshot, widgetSnapshot(), widgetCounts(), widgetSync()`

## apps/web/src/site/
- **content.ts** (153) — Shared facts and links for the marketing pages. Only things the product really does · `SITE, MAIL, GITHUB, INSTALL_CMD, AGENTS, SECTIONS, interface NavLink, NAV_LINKS, interface FooterColumn, FOOTER_COLUMNS, FRAME_NAV, FRAME_FOOTER, FRAME_PLATFORMS`

## apps/web/src/site/content/
- **agents.ts** (42) — The 13 agent CLIs exactly as crates/na-daemon/src/catalog.rs names them (order, names, vendors, commands, ins… · `interface AgentInfo, AGENT_INFO, BYO`
- **faq.ts** (63) — FAQ data. The accordion AND the FAQPage JSON-LD (static, in index.html) come from this one array. After editi… · `interface Faq, FAQ, plain`
- **icons.ts** (12) — Extra lucide icons for the landing sections Spec, Security, Agents, Platforms, Faq, Final.
- **platforms.ts** (62) — Platforms and download. Download kinds are the keys of /api/releases/latest -> downloads (never re-parse file… · `interface PlatformLink, interface Platform, PLATFORMS`
- **security.ts** (54) — Security section copy and facts (site-audit.md Part B7, DECISIONS D28). Exact algorithms, honest limits. · `PLAIN, CIPHER_HEX, NONCE_HEX, group4, SEAL_STEPS, FACTS, LIMITS, LEAVES`
- **spec.ts** (109) — The spec sheet: everything the product does, grouped. Facts only. Neural, Autopilot and History are shelved (… · `interface SpecItem, interface SpecGroup, SPEC`
- **static.test.ts** (72) — Run: node --experimental-strip-types --test apps/web/src/site/content/static.test.ts
- **sync-static.ts** (81) — Keeps the static parts of apps/web/index.html in step with content/faq.ts: the FAQPage JSON-LD and the no-JS … · `INDEX, richHtml(), faqJsonLd(), noscriptBlock(), synced()`

## apps/web/src/site/frame/
- **SiteFrame.tsx** (141) — SiteFrame: the one frame every page of the NeuralAgent website stands in (Fluid Goo 0.20). · `FRAME_ACCENT, THEME_SNIPPET, FrameMark(), interface SiteFrameProps, SiteFrame()`
- **boot.ts** (29) — First import of every entry on the Fluid Goo frame (see SiteFrame.tsx for the contract).

## apps/web/src/site/landing/
- **Calm.tsx** (108) — The signature scene: "one look, you know who needs you". Nine agents at work, each pane's edge wearing the AI… · `Calm()`
- **Facts.tsx** (55) — A few real facts, as tiles (not identical cards): the big one counts the agents, the solid one is the colour. · `Facts()`
- **Get.tsx** (62) — Download: free on every computer, the visitor's own system first. No motion: this is the part that is read an… · `Get()`
- **Hero.tsx** (53) — The first screen: the promise, one action for the visitor's own system, one quiet second, one line of small p… · `Hero()`
- **Landing.tsx** (60) — The landing page, one calm story: hero → the app arrives → a few facts → calm until it is about you → the rea… · `Landing()`
- **Live.tsx** (147) — The real app, told in four chapters (kit LiveDemo). Desktop: one live frame joins the shared demo world and e… · `Live()`
- **Questions.tsx** (38) — The questions, from the one source (content/faq.ts) that also feeds the static JSON-LD in index.html. · `Questions()`
- **Remote.tsx** (81) — The phone remote and why it is private. The page turns to ink (ScrollTone); inside, the push is taken apart b… · `Remote()`
- **lib.tsx** (46) — Small shared pieces of the landing: a media query hook, the agent glyphs, the orange of "needs you". · `useScheme(), useMedia(), useNarrow, Glyph()`

## apps/web/src/site/pages/changelog/
- **Changelog.tsx** (86) — /changelog/: every release in plain words, from CHANGELOG.md (virtual:changelog). The kit's Changelog on its … · `Changelog()`
- **Inline.tsx** (18) — `**bold**`, `` `code` `` and `[text](https://…)` inside an entry; everything else is plain text (never HTML). · `Inline()`
- **model.ts** (56) — The changelog as the page needs it: ids, anchors, titles. Data: `virtual:changelog` (CHANGELOG.md parsed at b… · `type Release, hasItems, released, next, list, latest, idOf, ids, count, fromHash(), interface GroupMeta, GROUP, groupMeta, autoTitle()`

## apps/web/src/site/pages/download/
- **Download.tsx** (268) — /download/: the visitor's own build first (version and date from /api/releases/latest), every other build, th… · `Download()`
- **SendToComputer.tsx** (49) — "Send to my computer" for phone visitors (they cannot install the desktop app): the share sheet with the down… · `SendToComputer()`
- **platforms.ts** (75) — The builds the release manifest can contain (`/api/releases/latest` → `downloads`, keys from · `interface Kind, KINDS, listKinds(), type MacArch, useMacArch(), primaryKind(), fileName(), WEB_REMOTE`

## apps/web/src/site/pages/features/
- **AgentGlyph.tsx** (16) — Mirror of packages/app/src/components/AgentGlyph.tsx (not importable: the app barrel is heavy). Same glyph pe… · `AgentGlyph()`
- **Features.tsx** (89) — /features/: the spec sheet. A calm head, then everything the product does in groups on hairlines, then the 13… · `Features()`

## apps/web/src/site/pages/legal/
- **Legal.tsx** (84) — /imprint/, /privacy/, /terms/: a calm, well-set document. The wording is in content.tsx and stays as it is. · `Legal()`
- **content.tsx** (128) — The legal texts. The wording is the legal text of the site: change it only when the owner asks. · `UPDATED, interface Section, interface Doc, DOCS, ORDER, slugOf`

## apps/web/src/site/pages/notfound/
- **NotFound.tsx** (105) — 404 on the Fluid Goo frame: a quiet "command not found" moment. The path you asked for is echoed as a command… · `NotFound()`

## apps/web/src/site/pages/security/
- **Security.tsx** (173) — /security/: the sealed-in-transit walkthrough with every exact fact, the honest limits, what leaves your comp… · `Security()`

## apps/web/src/site/pages/shared/
- **PageHead.tsx** (23) — The head every sub-page starts with: a large title, a lead, optional actions. Calm, left-aligned, generous ai… · `PageHead(), Column()`
- **close.tsx** (23) — The close above the footer, shared by the sub-pages: the visitor's own download and the live demo. · `useClose()`

## apps/web/src/site/sections/
- **Agents.tsx** (179) — Agents: the 13 CLIs as a roster beside a live terminal line. Hover, focus or tap a row: the pane shows the co… · `Agents()`
- **Faq.tsx** (85) — FAQ: an accessible accordion (buttons with aria-expanded, regions), two columns on desktop. The same array re… · `Faq()`
- **Final.tsx** (66) — Final call to action: the brand mark assembles from five panes as the section scrolls into view (BRIEF 2.5d),… · `Final()`
- **Hero.tsx** (110) — Hero: the first half of the signature sequence. One centred promise over a soft aura, the OS-aware actions, t… · `Hero()`
- **Highlights.tsx** (117) — Highlights: five things that set NeuralAgent apart, as a bento of small living panes (the full list moved to … · `Highlights()`
- **Platforms.tsx** (69) — Download, compact: one tile per system, the visitor's own lit and first in line for the click. Links come from · `Platforms()`
- **Security.tsx** (272) — Security: "sealed in transit". One real prompt (Allow npm test?) is sealed on the computer, crosses the relay… · `Security()`
- **Spec.tsx** (132) — /features/ page head and the spec sheet: everything the product does, grouped. Desktop: a category switch (ve… · `Spec()`
- **Stage.tsx** (26) — Signature sequence, second half: the live window docks and becomes a sticky stage; six chapters scroll beside… · `Stage()`
- **StageChapter.tsx** (56) — The copy of one chapter, shared by the sticky stage (beside the live window) and the stacked layout (above a … · `ChapterBody()`
- **StageStack.tsx** (80) — Phones and tablets: no sticky stage and no inline iframe (it would fight the page for the touch). Each chapte… · `StageStack()`
- **StageSticky.tsx** (243) — The sticky stage (>= 900 px, mouse): one live desktop window and the phone stay pinned while six chapters scr… · `StageSticky()`

## apps/web/src/site/stage/
- **Devices.tsx** (177) — The devices of the stage: the desktop window (the site's own chrome around the live app), the phone, and the · `DESK, PHONE, LiveWindow, PhoneDevice, PosterDevice(), PosterLoop()`
- **LiveFrame.tsx** (237) — One live frame of the demo: a poster that shows instantly, an iframe that joins the shared world behind it, a… · `interface LiveFrameHandle, LiveFrame`
- **chapters.ts** (112) — The six chapters of the story. Copy uses only facts from research-local/site-overhaul/site-audit.md Part B. · `interface Chapter, CHAPTERS`
- **mode.ts** (5) — One definition of "the page may run the sticky live stage": room (a 1280 px window cannot be worked with a th… · `STICKY`
- **signals.ts** (90) — World signals turned into short readout lines for the active chapter ("● Claude Code in billing-api needs you… · `interface Line, clip, statusKind, type Label, agentLabels(), describe(), WATCH`
- **useStageScroll.ts** (255) — The stage's one scroll loop. It caches where every chapter sits (on resize only), so a scroll frame reads not… · `interface St, presence, TOOLS, interface Geo, arrange(), useStageScroll()`
- **world.ts** (74) — The landing hosts the shared demo world. The daemon chunk loads lazily (loadWorld is a dynamic import in · `hostWorld(), whenIdle(), saveData(), waitForFrame(), startRoute, frameSrc(), demoHref, pageScheme, posterSrc`

## apps/web/src/site/ui/
- **ActivityMark.tsx** (22) — `type ActivityKind, ACTIVITY_LABEL, ActivityMark()`
- **AgentGlyph.tsx** (16) — Mirror of packages/app/src/components/AgentGlyph.tsx (not importable: the app barrel is heavy). Same glyph pe… · `AgentGlyph()`
- **Button.tsx** (56) — `Button(), LinkButton()`
- **CopyCommand.tsx** (26) — A shell command with a copy button: `$ curl … | sh`. The text is selectable, the button announces "Copied". · `CopyCommand()`
- **Fold.tsx** (26) — A heading with its content. On phones the content folds into a closed <details> so long reference lists do no… · `Fold()`
- **Footer.tsx** (65) — Footer for every marketing page: columns (Product, Download, Resources, Legal), GitHub, mail, the licence · `Footer()`
- **Icon.tsx** (32) — Icon sizes on the site, in px. One stroke width (1.6) everywhere, like the app. · `ICON_SIZE, type IconSize, Icon(), GitHubIcon()`
- **Kbd.tsx** (7) — A keycap. `<Kbd>⌘</Kbd><Kbd>K</Kbd>`. · `Kbd()`
- **Nav.tsx** (156) — `Nav()`
- **PaneField.tsx** (270) — The hero background graphic (BRIEF 2.5b): a dim field of tiny panes, tiled like a window manager would · `PaneField()`
- **PaneTitle.tsx** (25) — Pane title bar: a status mark and a short path-like label in mono, e.g. `agents/side-by-side` · `PaneTitle()`
- **Reveal.tsx** (81) — `type RevealKind, Reveal(), SlotLines()`
- **Section.tsx** (59) — Faint column guides (hairlines at 25 / 50 / 75 %). Put inside a `.na-frame`. Desktop only. · `Guides(), Section()`
- **SendToComputer.tsx** (57) — The canonical download address (with the slash: the bare form costs the receiving computer a redirect). · `SendToComputer()`
- **hit.ts** (51) — Cookieless visit counting (docs/notes/insights.md): one anonymous beacon per page view to the · `downloadKind(), countVisits()`
- **hooks.ts** (235) — Small hooks for the marketing pages. No dependencies: IntersectionObserver, matchMedia and ONE shared · `prefersReducedMotion(), useMedia(), useReducedMotion, useIsPhone, useFinePointer, useInView(), usePageVisible(), startScrollLoop(), useScrollProgress(), useActiveSection(), useCopy(), useMoreToRight()`
- **icons.ts** (9) — The lucide icons the marketing pages use, in one place (one import line for every agent; tree-shaken by name).
- **index.ts** (21) — Barrel for the marketing foundation. Import from "../ui" (sections) or "./site/ui" (pages). · `ActivityMark, ACTIVITY_LABEL, AgentGlyph, Button, LinkButton, CopyCommand, Fold, Footer, GitHubIcon, Icon, ICON_SIZE, Kbd, Nav, PaneField` +13
- **page.ts** (54) — Call once, before React renders, from every marketing page entry: · `initPage(), scrollToHash()`
- **release.ts** (84) — OS detection and the latest release (shared by Nav, Hero, Footer, download page). One fetch per page load. · `interface Latest, type Os, detectOs(), OS_LABEL, isMobileOs, type ReleaseStatus, interface ReleaseState, interface Cta, useRelease(), shortDate()`

## connectors/
- **manifests.test.mjs** (52) — Every connector.json must fit the daemon's ConnectorManifest (crates/na-protocol/src/autopilot.rs).

## connectors/_lib/
- **connector.mjs** (270) — NeuralAgent connector helper: a zero-dependency MCP stdio server for Node 22+. · `EVENT_METHOD, config(), secret(), log(), class ConnectorError, getState(), setState(), fetchJson(), clip(), fixSchemaTypes(), createServer(), options`

## connectors/_template/
- **connector.test.mjs** (52) — Run with: node --test (no network: fetch is mocked)
- **index.mjs** (47) — Starting point for a NeuralAgent connector. Replace the example tools below; keep the shape. · `build()`

## connectors/_template/lib/
- **connector.mjs** (270) — NeuralAgent connector helper: a zero-dependency MCP stdio server for Node 22+. · `EVENT_METHOD, config(), secret(), log(), class ConnectorError, getState(), setState(), fetchJson(), clip(), fixSchemaTypes(), createServer(), options`

## connectors/discord/
- **connector.test.mjs** (265)
- **index.mjs** (397) — Discord connector: Gateway WebSocket (events) + REST (tools). No npm packages. · `INTENTS, INTENT_MEMBERS, INVITE_PERMISSIONS, EVENT_KINDS, build()`

## connectors/examples/neuralagent-admin/
- **connector.test.mjs** (48)
- **index.mjs** (93) — NeuralAgent admin example connector: problem reports through the relay admin API with a · `build()`

## connectors/examples/neuralagent-admin/lib/
- **connector.mjs** (270) — NeuralAgent connector helper: a zero-dependency MCP stdio server for Node 22+. · `EVENT_METHOD, config(), secret(), log(), class ConnectorError, getState(), setState(), fetchJson(), clip(), fixSchemaTypes(), createServer(), options`

## connectors/feed/
- **connector.test.mjs** (53)
- **index.mjs** (113) — Feed connector: RSS 2.0, Atom and JSON Feed, polled for new entries. No npm packages. · `parseFeed(), build()`

## connectors/github/
- **connector.test.mjs** (63)
- **index.mjs** (154) — GitHub connector: REST API with a personal access token, polling for new issues, · `build()`

## connectors/web-api/
- **connector.test.mjs** (39)
- **index.mjs** (76) — Web API connector: GET and write calls to one base URL with an optional auth header. · `resolveUnder(), build()`

## crates/na-crypto/src/
- **lib.rs** (170) — NeuralAgent E2E encryption v1. The TS twin lives in `packages/crypto`. · `enum Error, type Result, b64(), unb64(), fingerprint(), struct StaticKey, struct ClientHandshake, host_accept(), host_accept_with(), struct Session`

## crates/na-crypto/tests/
- **e2e.rs** (70)
- **vectors.rs** (60) — Cross-implementation vectors. Regenerate with NA_WRITE_VECTORS=1 (only when the spec changes).

## crates/na-daemon/src/
- **ask.rs** (112) — What an agent's permission question asks, in plain words: the `attention` line of a · `ask_text()`
- **audit.rs** (159) — Audit log: what phones, browsers and the orchestrator did on this computer. · `struct Audit`
- **awake.rs** (109) — Keeps the computer from sleeping while agents work (setting `keep_awake`). The display may · `struct Awake`
- **call.rs** (759) — Voice calls with Neural. The client streams echo-cancelled microphone audio; everything · `const OUT_RATE, struct Engines, struct Calls, struct CallHandle, impl Drop for CallHandle, lang_of()`
- **catalog.rs** (315) — Known agent CLIs: how to find, install, start and resume them, and how we get their status. · `enum PromptMode, enum Hooks, struct Agent, const AGENTS, agent(), detect(), parse_version()`
- **claude_view.rs** (2609) — Claude view: reads the transcript of a Claude Code session (JSONL in `~/.claude/projects`) · `struct ClaudeView, struct Parsed, const EFFORTS, effort_from_output(), advisor_from_output(), settings_advisor(), detect_effort(), settings_effort(), parse_line(), parse_line_in(), detect_prompt(), detect_activity(), detect_mode(), claude_dir()` +2
- **core.rs** (1684) — The daemon's state and everything that changes it. · `now_ms(), err(), struct Core, struct Subscription, apply()`
- **cv_action.rs** (618) — Claude view: actions the phone asks for (`Request::CvAction`), done by typing the CLI's own · `menu_now()`
- **cv_commands.rs** (369) — Claude view: the slash commands of Claude Code (table for CLI 2.1.316) plus the user's, · `builtin(), front_matter(), read_small(), collect_commands(), collect_skills(), collect_plugins()`
- **cv_image.rs** (290) — Images in a Claude transcript (a `Read` of a picture, pasted images, screenshots from MCP · `const MAX_SEND, images_in(), index_of(), image_ref(), image_url(), dims(), serve(), fit()`
- **cv_parse.rs** (485) — Claude view: the less common transcript shapes, kept out of `claude_view::parse_line`. · `between(), tool_meta(), agent_result_text(), task_kind(), task_notification(), enum ShellLine, shell_line(), split_pasted(), hook_attachment(), stop_hook_summary(), api_error(), refusal(), enum QueueOp, queue_op()` +4
- **cv_screen.rs** (335) — Claude view: more that is read off the CLI's screen. The busy spinner (Claude Code drops · `spinner(), busy_hint(), conversation_print(), checkbox(), wants_text(), detect_menu(), fingerprint(), classify()`
- **cv_tasks.rs** (987) — Claude view: the background tasks of a conversation (subagents, background shells, monitors). · `valid_agent_id(), subagent_dir(), subagent_path(), const WAKEUP, struct Tasks, struct Step, last_step(), step_label()`
- **discord.rs** (1043) — Discord Rich Presence (Settings → Discord, D72). `discord_presence` is a privacy preset (Off, · `struct Extra, gather(), resolve(), presence(), card(), compact(), duration(), model_label(), streak(), preview(), struct Discord, impl Ipc for DiscordIpcClient`
- **drivers.rs** (117) — Who drove each agent's current turn (R24): the remote device (phone, browser) that last · `enum Drive, drive_of(), struct Drivers`
- **env.rs** (225) — The environment agents run in. · `const STRIP, struct LoginEnv, default_shell()`
- **files.rs** (1188) — Files explorer (D67): list a folder, read a file in pieces, save a text file, upload into a · `const MAX_CHUNK, const DEFAULT_CHUNK, const MAX_SAVE, const MAX_UPLOAD, const MIN_FREE, struct Root, roots(), handle(), resolve(), list(), mime_of(), looks_text(), read(), save()` +8
- **fsbrowse.rs** (181) — Read-only folder browsing for picking workspaces (also from the phone). · `expand(), expand_lexical(), list(), roots(), mkdir()`
- **git.rs** (337) — Git through the `git` CLI: a summary per workspace, the changed files and their diff, and one · `const WORKTREE_DIR, is_repo(), summary(), parse_summary(), changes(), diff(), worktree_create(), worktree_dirty(), worktree_merge(), worktree_remove()`
- **glance.rs** (193) — Widget glance: a tiny summary of the agents for the phone's home-screen widgets while the app · `const MIN_GAP, const TICK, touches(), compose(), enum Poll, struct Throttle, poll()`
- **history.rs** (279) — Search over past agent conversations on this computer, so they can be resumed: Claude Code · `struct History`
- **hooks.rs** (130) — Agent hooks: `neuralagentd hook <event>` runs inside the agent's process tree and forwards · `client_main(), statusline_main(), subagent_statusline_main(), receive()`
- **host.rs** (284) — The host as seen from remote devices (D42): voice models and update checks live in the · `struct Host`
- **layout.rs** (229) — Split-tree helpers. Clients edit layouts freely (drag, resize, close); the daemon only needs · `const MAX_PANES, new_id(), new_tab(), default_layout(), count_panes(), place_session(), clear_session(), sessions_in()`
- **llm.rs** (366) — Chat with tool calls against the user's own model provider (BYOK): NeuralHub and other · `enum Msg, struct Call, struct Tool, struct Turn, struct Llm, impl Default for Llm, default_url(), needs_key(), struct Ask`
- **main.rs** (261) — neuralagentd — the NeuralAgent host daemon. · `tls_init()`
- **mcp.rs** (289) — MCP servers managed in one place and handed to every agent at launch. · `type Secrets, secrets_path(), load_secrets(), save_secrets(), valid_id(), struct Extra, for_engine(), import()`
- **orch.rs** (763) — Neural, the orchestrator: a conversation with the user's own model that starts, prompts, · `struct Orch, type Speech, enum Trigger, me(), last_part(), system_prompt(), trim()`
- **paths.rs** (79) — Where the daemon keeps its files. · `const APP_ID, struct Paths, struct DaemonInfo, write_private()`
- **permissions.rs** (433) — macOS privacy (TCC) from the service's side (D58). · `const NEEDS_FDA, struct Guards, guarded_root(), struct Gate, check(), full_disk_access()`
- **policy.rs** (130) — What a client may do without asking. · `check()`
- **preview.rs** (92) — Finds the address a dev server prints ("Local: http://localhost:5173/") in terminal output, · `find_url()`
- **profiles.rs** (168) — Built-in launch profiles and how a profile becomes a command line. · `const INSTALL_PREFIX, builtin(), install_profile(), struct Launch, launch(), const CLAUDE_EVENTS, claude_settings()`
- **pty.rs** (393) — One process in a pseudo terminal, mirrored by a headless VT emulator. · `struct Chunk, struct Spawn, enum PtyNote, struct Pty`
- **remote.rs** (889) — Remote access: sign-in with the relay, the connection to it, and phones/browsers of the same · `const DEFAULT_RELAY, struct Remote, start(), relay_url(), access_token(), http(), handle(), struct Callback, callback(), impl Drop for Sess`
- **secrets.rs** (108) — Keys the user typed in (LLM providers). Windows release builds keep them in the Credential
- **server.rs** (484) — Local WebSocket server (127.0.0.1 only, token + Origin check). · `random_token(), ct_eq(), struct App, router(), run_client(), run_channel(), struct Conn, not_understood_res(), not_understood()`
- **service.rs** (189) — The service's side of the host that keeps it running (D59). · `const RESTART, const HANDOVER, static SHUTDOWN, init(), host_mode(), booted_at(), before_login(), system(), restart(), watch_handover()`
- **speech.rs** (64) — Process-wide speech memory rules (D74, D75). · `const MALLOC_ENV, forget_malloc_env(), parakeet()`
- **ssh.rs** (379) — Workspaces on other computers over SSH (D87). The system `ssh` does everything, so · `quote(), validate(), list(), parse_listing(), roots(), mkdir(), resolve(), git_summary(), launch(), known_hosts(), parse_config()`
- **status_watch.rs** (613) — Keeps a Claude session's status honest against what its screen shows. · `const CALM, const SPIN, const SETTLE, const SUBAGENT_QUIET, struct Look, struct Shown, struct Watch, correct(), struct Ask, enum AskStep, ask_step(), is_ask_notification()`
- **telemetry.rs** (410) — Anonymous usage stats and problem reports (Settings → Privacy, docs/notes/insights.md). · `struct Telemetry, enabled(), os_version(), os_label(), ping_body(), start(), redact(), diagnostics(), send_report(), reports_mine()`
- **usage.rs** (642) — Token use and cost from the CLIs' own transcripts, so it covers every conversation on this · `struct Price, price(), struct Usage, claude_limits(), since_day(), today()`

## crates/na-daemon/src/autopilot/
- **mod.rs** (364) — Autopilot (D87, docs/notes/autopilot.md): one project agent per workspace. This module keeps · `mod ops, mod perm, mod prompt, mod run, mod sched, mod tools, mod turn, const KEEP, struct Extra, struct PRt, struct Runtime, impl Default for Runtime, load(), start()`
- **ops.rs** (312) — `Request::Autopilot { op }`: every operation of the pilots and the connectors. · `handle()`
- **perm.rs** (87) — What the pilot may do on its own: tool classes and the playbook's rules. · `builtin_class(), resolve(), explicit_auto()`
- **prompt.rs** (539) — What the model reads: the system prompt (rules + the user's playbook), the setup interview, · `system(), playbook_text(), schedule_text(), setup_system(), interview_notes(), kind_word(), item_line(), status_words(), world(), events_message(), struct Triage, const TRIAGE_SYSTEM, triage_message(), parse_triage()` +1
- **run.rs** (289) — The background loop: connector events into the inbox (with triage), polling, routines, · `run()`
- **sched.rs** (127) — Routine schedules: when is a routine next due, and does a run missed during sleep happen once. · `const MIN_MINUTES, parse_at(), validate(), next_after(), next_due(), due()`
- **tools.rs** (635) — The pilot's tools: its own (inbox, agents, notes, playbook proposals) and the tools of the · `enum Target, struct Offer, offer(), step_text(), item_status(), call(), run(), parse_playbook(), validate_playbook(), send_draft(), target_of()`
- **turn.rs** (326) — One turn of a pilot: build the prompt, let the model call tools until it answers, post the · `enum Trigger, run()`

## crates/na-daemon/src/connectors/
- **browser.rs** (393) — The bridge to the NeuralAgent browser extension (docs/notes/autopilot.md → Browser). · `const DEFAULT_PORT, const PAIR_VALID, struct Pairing, struct Bridge, start()`
- **builder.rs** (526) — Building connectors: "New connector" (template + a coding agent), "Change with an agent", and · `build_prompt(), create(), change(), retry(), restore(), reset(), mark_working(), struct Verdict, stopped_message(), struct ImportCmd, split_command(), parse_command(), mcp_manifest(), import()`
- **check.rs** (434) — Testing a connector: the user's "Test connection" (does it start, list tools, pass its own · `test(), looks_secret(), scan_secrets(), tool_gaps(), syntax_message(), conformance(), schema_problems(), failure_message()`
- **embedded.rs** (140) — The connectors that ship with NeuralAgent. The JS ones are embedded (`include_str!`, no build · `struct Builtin, const JS, const LIB, const TEMPLATE, const VIRTUAL, install(), write_template()`
- **log.rs** (78) — The last log lines of a connector (its stderr), with every known secret value masked. · `const LINES, struct Log`
- **manifest.rs** (138) — `connector.json`: parsing, validation and what is still missing to run a connector. · `parse(), validate(), class_of(), missing(), secret_var()`
- **mcp_client.rs** (278) — A minimal MCP client over newline-delimited JSON-RPC 2.0 (stdio). Generic over the byte · `const EVENT_METHOD, struct McpClient, struct ToolOutput, struct ToolInfo, mod tests`
- **mod.rs** (630) — Connectors (D87, docs/notes/autopilot.md): registry of built-in and user connectors, the · `mod browser, mod builder, mod check, mod embedded, mod log, mod manifest, mod mcp_client, mod recover, mod schema, mod store, mod supervisor, mod virt, struct ConnEvent, struct Rt` +4
- **recover.rs** (212) — Recovering a connector whose build did not finish (D92): the last working version is kept · `backup_dir(), discarded_dir(), has_backup(), copy_dir(), snapshot(), restore(), reset(), fingerprint()`
- **schema.rs** (272) — Tool input schemas of connectors. Connector authors (often a coding agent) write them by hand · `empty(), normalize()`
- **store.rs** (117) — What is saved about connectors: `<home>/connectors.json` (enabled, setup values, the agent · `struct Saved, type SavedMap, type Secrets, saved_path(), secrets_path(), load_saved(), save_saved(), load_secrets(), save_secrets(), valid_id(), slug()`
- **supervisor.rs** (311) — Starting connector processes and keeping them alive: restart with backoff (1 s up to 5 min), · `const FAILURES, const FAILURE_WINDOW, const MAX_BACKOFF, struct LaunchSpec, struct Launched, base_env(), environment(), command_of(), launch(), tools_with_classes(), supervise()`
- **virt.rs** (291) — The two built-in connectors that live inside the daemon: `browser` (the extension bridge as · `call(), schema(), struct Post, parse_posts()`

## crates/na-daemon/src/neural/
- **guard.rs** (397) — What Neural may do on its own, and what needs the user's OK (docs/notes/neural-v2.md → Safety). · `destructive(), destructive_command(), safe_command(), safe_permission()`
- **history.rs** (151) — The conversation as the model sees it: only user ↔ Neural. What Neural did in a turn is one · `const COMPACT_AT, const KEEP_VERBATIM, build(), compaction(), compaction_prompt()`
- **mod.rs** (439) — Neural v2 (D61–D64, docs/notes/neural-v2.md): the state Neural keeps besides the conversation · `mod guard, mod history, mod observe, mod pulse, mod tasks, mod tools, mod world, struct Runtime, const TASK_WAKES, load(), watch()`
- **observe.rs** (210) — Observations: what Neural noticed about agents, kept apart from the conversation. Coalescing, · `const KEEP, const STUCK_MS, push(), label(), workspace_name(), describe_prompt(), agent_text(), clip(), struct Stuck`
- **pulse.rs** (129) — When Neural speaks on its own: which observations wake it, batching and throttling. · `const BATCH_MS, const GAP_MS, const PER_HOUR, wakes(), struct Pulse`
- **tasks.rs** (127) — Neural's tasks: linking agents and status changes on agent events. Pure. · `next_id(), create(), of_agent(), get_mut(), link(), on_agent(), interrupted()`
- **tools.rs** (596) — Neural's tools: what the model can do, and the guarded code that does it. Requests go · `struct Outcome, list(), tail()`
- **world.rs** (326) — The world state: a compact picture of everything Neural should know, rendered fresh for every · `struct Ctx, short(), render()`

## crates/na-protocol/src/
- **autopilot.rs** (702) — Autopilot (D87, docs/notes/autopilot.md): one project agent per workspace that looks after the · `struct AutopilotState, struct Pilot, enum PilotStatus, struct Playbook, struct Routine, enum Schedule, struct SourceUse, struct ToolRule, enum Allow, enum NotifyLevel, struct InboxItem, enum ItemKind, enum ItemStatus, struct ItemStep` +20
- **claude.rs** (886) — Claude view: the structured conversation of a Claude Code session, read from its transcript · `enum CvRole, enum CvBlock, struct CvToolMeta, struct CvHunk, struct CvTask, struct CvTodo, struct CvPr, struct CvWorktree, struct CvQueued, struct CvImage, struct CvImageData, struct CvMessage, struct CvMeta, struct CvOption` +14
- **lib.rs** (1970) — Wire types shared by every NeuralAgent component. · `const PROTOCOL_VERSION, const DAEMON_FEATURES, const ARCHIVED, archived(), daemon_features(), type Id, type Millis, enum ClientMsg, enum ServerMsg, enum CallEvent, enum CallState, struct ClientInfo, enum ClientKind, struct HostInfo` +71
- **neural.rs** (177) — Neural's own working state (D61–D64, docs/notes/neural-v2.md): the tasks it follows up, · `struct NeuralState, enum NeuralMode, struct NeuralTask, enum NeuralTaskStatus, struct NeuralNote, struct NeuralObs, enum ObsKind, struct NeuralPending`

## crates/na-relay/src/
- **admin.rs** (206) — Admin API (`/api/admin`): accounts whose email is in `ADMIN_EMAILS`. · `router(), struct Admin`
- **apikeys.rs** (250) — Scoped admin API keys and answers to problem reports (docs/notes/autopilot.md, D91). · `const SCHEMA, const SCOPES, struct ApiKeyRow, struct Answer, struct Reporter, struct Scoped, struct NewKey, list_keys(), create_key(), revoke_key(), struct ReplyBody, reply(), mine()`
- **auth.rs** (572) — Sign-in (Google OIDC / GitHub OAuth, both with state + PKCE), one-time code exchange, rotating · `config(), struct StartQuery, start(), struct CallbackQuery, callback(), struct NewDevice, struct Tokens, struct Exchange, exchange(), struct RefreshBody, refresh(), logout(), me(), struct DeviceUpdate` +11
- **config.rs** (127) — Configuration from the environment (the env file on the server; never in the repository). · `struct Provider, struct Smtp, struct Config`
- **db.rs** (508) — SQLite storage: accounts, provider identities, devices and anonymous stats. · `const MAX_DEVICES, enum Status, struct User, struct Device, struct Identity, enum Refresh, struct Db`
- **geo.rs** (118) — Country of a request, for the admin statistics. Only the two-letter country code is ever · `struct Geo, const UNKNOWN, valid()`
- **glance.rs** (107) — Widget glances: a computer's tiny summary of its agents, forwarded to the account's Android · `struct Glance, allow(), forward()`
- **hub.rs** (358) — WebSocket hub: routes opaque end-to-end envelopes between online devices of the same account, · `struct Hub, upgrade()`
- **insights.rs** (362) — Storage for what the admin area shows beyond accounts: anonymous installs (usage pings), · `const SCHEMA, struct Ping, struct NewReport, struct ReportRow, struct AuditRow, const REPORT_STATUSES`
- **lib.rs** (273) — NeuralAgent relay: Google/GitHub sign-in with admin approval, devices, QR pairing, admin · `mod admin, mod apikeys, mod auth, mod config, mod db, mod geo, mod glance, mod hub, mod insights, mod mail, mod push, mod releases, mod telemetry, mod util` +15
- **mail.rs** (109) — Notification mails over SMTP (Brevo). Without SMTP settings mails are only recorded. · `struct Mailer`
- **main.rs** (33) — `neuralagent-relay health`: exit 0 if the local relay answers (container health check).
- **push.rs** (501) — Push to phones and browsers when an agent needs attention: FCM (Android app) and Web Push · `enum Target, struct Push, enum Scope, enum Origin, wants(), struct Notice, encrypt()`
- **releases.rs** (404) — Releases: CI uploads the builds of a version, then publishes its manifest. The relay answers · `struct Manifest, struct Update, router(), downloads(), valid_version(), compare(), prune()`
- **telemetry.rs** (210) — Public endpoints that feed the admin area (docs/notes/insights.md): · `struct Visitor, clean(), struct PingBody, ping(), struct ReportBody, report(), struct HitBody, hit()`
- **tests.rs** (435) — Whole account flow against a real server on a local port, with the test sign-in:
- **util.rs** (134) — Small helpers: time, random tokens, hashing, short-lived in-memory maps, HTTP errors. · `now(), day(), b64u(), unb64u(), token(), hash(), s256(), ct_eq(), struct Ttl, impl Default for Ttl, struct ApiError, type ApiResult, impl From for ApiError, impl IntoResponse for ApiError`
- **web.rs** (104) — Static web pages: landing (`/`), web remote (`/app`), admin (`/admin`), changelog, brand assets. · `router()`

## crates/na-voice/examples/
- **stt_bench.rs** (69) — STT benchmark: word error rate, real-time factor and latency per model on a corpus.
- **tts_bench.rs** (88) — Text-to-speech benchmark: speed, time to first audio, and intelligibility (the speech is
- **wake_vad.rs** (101) — Checks the wake word and the VAD against a corpus (see `stt_bench`).

## crates/na-voice/src/
- **download.rs** (180) — Voice models: what exists, what is installed, and a checked download into `<data>/models`. · `struct Spec, const PARAKEET, const WAKE, const VAD, const SUPERTONIC, const SPECS, struct ModelStatus, spec(), path(), download()`
- **lib.rs** (23) — Local speech for NeuralAgent, on top of sherpa-onnx (CPU, int8 models). · `mod download, mod stt, mod text, mod tts, mod vad, mod wake, const SAMPLE_RATE, mod models`
- **stt.rs** (171) — Speech to text: offline models transcribe a finished utterance, streaming models also give · `enum SttKind, struct SttModel, file(), tokens(), enum Engine, struct Stt, struct Live`
- **text.rs** (107) — Text helpers: normalisation for comparisons and word error rate. · `normalize(), wer(), strip_wake(), unfinished()`
- **tts.rs** (136) — Local text to speech (sherpa-onnx): Supertonic (multilingual) and Pocket TTS (English, cloned voice). · `enum TtsKind, struct TtsModel, struct Speech, struct Tts`
- **vad.rs** (69) — Voice activity detection (Silero): cuts microphone audio into utterances. · `struct Segment, struct Vad`
- **wake.rs** (250) — Wake word ("Hey Neural") with a small streaming keyword spotter (zipformer, ~3 MB). · `const HEY_NEURAL, struct WakeConfig, impl Default for WakeConfig, struct Wake, learn(), loose_match()`

## deploy/relay/
- **geoip.sh** (20) — Monthly: fetch the free DB-IP "IP to Country Lite" table (CC BY 4.0, https://db-ip.com) into the
- **update.sh** (25) — Pull deployment (systemd timer): fetch a newer relay image, restart, keep it only if healthy,

## docs/brand/
- **build-web-icons.mjs** (133) — Regenerates every web / PWA / Discord icon from one master geometry (OG cards: scripts/dev/site-og.mjs).

## packages/app/src/
- **App.tsx** (239) — `App()`
- **hud.ts** (7) — Entry for the desktop listening pill (apps/desktop/src/hud.tsx): only what the pill needs, so its · `VoiceHud, DesignRoot`
- **index.ts** (17) — `App, DesignRoot, DaemonProvider, useClient, useDaemon, usePlatform, useUi, VoiceHud, HostUpdateWatcher, bindCallAudio, storedZoom, launch, useLaunch, GRACE_MS` +3

## packages/app/src/components/
- **AccountRow.tsx** (31) — The person at the foot of the desktop sidebar: portrait (Google/GitHub photo when the relay · `AccountRow()`
- **AddWorkspace.tsx** (356) — "Add workspace": a library Dialog that asks where the project is and lets you pick its folder. · `parseHost(), addWorkspaceFlow(), changeFolderFlow(), AddWorkspaceSheet()`
- **AgentCatalog.tsx** (33) — "Install agents…" from anywhere (`useCatalogSheet().setOpen(true)`) opens Settings → Agents · `AgentCatalog()`
- **AgentGlyph.tsx** (36) — `AgentGlyph(), GlyphTile()`
- **AgentLogo.tsx** (125) — The mark of the CLI behind an agent profile: Anthropic's Claude mark (Claude Code), OpenAI's · `type AgentLogoId, agentLogoId(), interface AgentLogoProps, AgentLogo(), agentLogoName`
- **AgentsDashboard.tsx** (303) — Desktop: the Agents page, the app's start page. It answers one question at a glance: who needs · `AgentsDashboard()`
- **BrandMark.tsx** (13) — The NeuralAgent mark: an N built from terminal panes (docs/brand/neuralagent-mark.svg). · `BrandMark()`
- **BrowserPane.tsx** (55) — A page next to the agents, usually the dev server of the app an agent is building: Fluid Goo's · `BrowserPane()`
- **CallAudioToggle.tsx** (26) — Earpiece / speaker switch among the call controls. Hidden where the browser cannot choose. · `CallAudioToggle()`
- **CallScreen.tsx** (61) — The in-call surface for Neural: orb, running time, what was heard and said, mute / speaker / end. · `CallScreen()`
- **ChangesSheet.tsx** (196) — What changed in a workspace, or in one agent's worktree (with merge / discard for the latter). · `ChangesSheet()`
- **EmptyPane.tsx** (157) — An empty pane is a launcher: the installed agents as tiles with their marks (the last used one · `useAgentChoices(), EmptyPane()`
- **EngineTile.tsx** (58) — `QuietTile(), EngineTile(), tileGlyph`
- **FolderBrowser.tsx** (201) — Folder picker for clients without a native one (phones, browsers): browses the folders of the · `pickHostFolder(), sshLabel, sameHost, FolderBrowserSheet()`
- **Glow.tsx** (34) — Colour pairs for a page's light: [left, right, centre] as colour tokens. · `Glow()`
- **HistoryPage.tsx** (140) — The workspace whose folder holds `cwd` (the deepest one). · `HistoryPage()`
- **HostWatcher.tsx** (68) — `HostUpdateWatcher()`
- **KeyBar.tsx** (264) — `KeyBar()`
- **LaunchScreen.tsx** (69) — The app's side of the launch screen (lib/launch.ts): it lifts the moment the daemon state is · `LaunchScreen(), LaunchNote()`
- **NeuralPage.tsx** (540) — `NeuralPage(), useOpenSession`
- **Pane.tsx** (400) — One pane of the workspace wall: an agent's chat or terminal, a preview, the files, or the · `interface PaneProps, Pane`
- **PaneTree.tsx** (180) — The tiling tree of one tab: splits with dividers, panes at the leaves (lib/layout.ts holds the · `interface TreeCtx, PaneTree()`
- **ReleaseNotes.tsx** (74) — Release notes from CHANGELOG.md (lib/changelog.ts) on Fluid Goo's `Changelog`: "What's new" after · `CHANGELOG_URL, toReleases(), ReleaseNotes()`
- **SettingsPage.tsx** (360) — Settings (D96), built from Fluid Goo's Settings parts. One list of sections · `SettingsPage(), PhoneSettingsRoot(), PhoneSettingsSection(), SettingsDialog()`
- **TerminalText.tsx** (97) — The terminal's text as plain, selectable text: phones cannot select in xterm's canvas, so this · `showTerminalText, onShowTerminalText(), TerminalTextSheet()`
- **TerminalView.tsx** (525) — One xterm.js view of a daemon session. The daemon holds the real terminal; this view attaches · `isAppShortcut(), TerminalView()`
- **UpdateBadge.tsx** (48) — The running version, which becomes the Update action when a new one is out (lib/updates.ts). · `UpdateBadge()`
- **UpdateDialog.tsx** (112) — "Version X is ready": what changed since this version, Install now / Later (desktop) or Reload · `UpdateDialog()`
- **UsagePage.tsx** (229) — Usage: how close am I to my plan's limits, and how much did my agents use lately. First the · `UsagePage()`
- **VoiceHud.tsx** (95) — `type VoiceLevelSource, VoiceHud()`
- **WorkspaceView.tsx** (241) — The workspace (D96, the heart of the desktop app): its bar in the window toolbar (tabs and the · `WEBGL_MAX, WorkspaceView`
- **ZoomControl.tsx** (94) — Desktop interface size: applies the chosen size to the window's web view and handles the zoom · `ZoomControl()`

## packages/app/src/components/agents/
- **board.test.ts** (68)
- **board.ts** (61) — The desktop's Agents page: the phone's inbox (lib/inbox.ts) laid out for a big screen. Same · `interface Board, boardOf(), interface ProjectChoice, projectsOf(), shownProject, fold()`
- **rows.tsx** (203) — Agents as rows of Fluid Goo's SessionList, the same on the phone (phone/AgentList.tsx) and on the · `useAgentRows(), useSwipeTap()`
- **said.test.ts** (21)
- **said.ts** (16) — What an agent's row says under its title (agents/rows.tsx, the phone's agent screen). Pure, so · `saidLine()`

## packages/app/src/components/autopilot/
- **AgentPicker.tsx** (30) — Which installed agent builds a connector (the same agents the app starts in a pane). Renders · `useBuilderAgents(), AgentPicker()`
- **AutopilotPage.tsx** (295) — Autopilot (D87): one project agent per workspace. Empty state with a project picker, then the · `AutopilotPage(), PhoneConnectors(), PhoneConnector()`
- **BrowserPair.tsx** (88) — The Browser connector: pair the Chrome extension. The app shows a one-time code, the user · `BrowserPair()`
- **Chat.tsx** (188) — Autopilot → Chat: the conversation with the pilot. Right after creation it is the setup · `Chat(), ChatComposer()`
- **ConnectorDetail.tsx** (456) — Autopilot → a connector: the guide, the setup form drawn from its manifest, a test with a · `ConnectorDetail(), Guide(), useConnectorForm(), ConnectionForm(), StoppedCard(), TestChecklist(), ChangeSheet()`
- **ConnectorsPage.tsx** (202) — Autopilot → Connectors: a grid of what the autopilots can read and do. Built-in ones first, then · `ConnectorsPage()`
- **ErrorNotice.tsx** (38) — Autopilot: a pilot error in words. The raw daemon text hides behind "Details"; when a connector · `ErrorNotice()`
- **FieldInput.tsx** (214) — One setup field of a connector, drawn from its manifest (all FieldKinds). Used by the connector · `useFieldOptions(), FieldInput()`
- **Inbox.tsx** (271) — Autopilot → Inbox: what needs you first (OKs, drafts), then what is open or done. An item opens · `Inbox()`
- **Instructions.tsx** (342) — Autopilot → Instructions: the playbook as a form. Mission, how to work, tone, routines, sources · `Instructions()`
- **LiveConnector.tsx** (174) — Autopilot → Chat: a live card under a message that is about a connector (the pilot started · `LiveConnector()`
- **SuggestionCard.tsx** (54) — A change to the playbook the autopilot proposes (or the whole playbook after the setup · `SuggestionCard()`
- **bits.tsx** (55) — Small pieces the autopilot screens share: connector icons and status dots, external links. · `connectorIcon(), StatusMark(), useOpenLink(), ConnectorWarnings()`
- **hooks.ts** (77) — Autopilot (D87): the state, the requests and the little UI state the screens share. · `useAutopilot(), useAutopilotSupported(), type PilotTab, usePilotUi, useShownPilot(), useApRequest(), useApDo(), useConnector(), useConnectorName()`

## packages/app/src/components/claude/
- **ChatScroll.tsx** (168) — Where a conversation scrolls (main chat or a subagent's). · `interface ChatScrollHandle, interface ChatScrollProps, ChatScroll`
- **ClaudeView.tsx** (399) — The Claude chat over the real CLI, built from the Fluid Goo Claude Code kit: the conversation · `interface ClaudeViewProps, ClaudeView()`
- **Composer.tsx** (462) — The chat's composer: the library's `ClaudeCodeComposer`, wired to the CLI. One glass with the · `interface ComposerProps, Composer()`
- **Gate.tsx** (347) — What the CLI asks right now, as ONE Gate for the composer's `gate` slot: a permission, a · `interface GateInput, interface Gate, useGate()`
- **Images.tsx** (477) — Pictures in the conversation, like Claude Code desktop shows them: a rounded thumbnail under · `ImageSidContext, ImageAgentContext, interface Pic, GalleryContext, Thumb(), NoImage(), Pictures, Viewer()`
- **Markdown.tsx** (52) — Markdown as the library sets it (`Markdown` from Fluid Goo: headings, lists, task lists, · `useExternalLinks(), Markdown, copyText, plainText()`
- **Notices.tsx** (84) — The transcript's system lines as the library's `TranscriptNotice`: compaction, hooks, errors, · `BlockNote(), SystemEntry`
- **RunBar.tsx** (49) — The chat's run bar, as in Fluid Goo's Claude Code example (`AgentShell`'s banner): the library's · `RunBar`
- **Steps.tsx** (147) — The steps between two texts as the library's tool rows: one calm line per call (`ToolStep`: · `PermissionReceiptLine(), ToolRow, StepRun, EditRows()`
- **SubagentView.tsx** (104) — A subagent's own transcript, laid over the conversation: a bar ("‹ Conversation / Explore · `taskOfRef(), SubagentView()`
- **Subagents.tsx** (84) — Subagents in the transcript: the library's `SubagentCard` per Agent call (type, task, live · `interface AgentRef, TasksContext, AgentCards()`
- **Transcript.tsx** (368) — The conversation as the library's agent transcript: one document that reads top to bottom. · `time, useEntries(), interface Activity, Transcript()`
- **actions.ts** (202) — Things the Claude view does to the CLI by typing keys into its terminal: answer menus, · `interface Keys, serverActions, act(), sendPrompt, runKeys(), STOP_AGENTS, interrupt, shellSteps(), memoryPrompt, inputMode(), type Armed, typedMode(), resolveInput(), cycleMode()` +11
- **asks.ts** (228) — What the CLI's menu on screen means for the Gate (the composer's glass): a permission with · `interface Permission, asPermission(), parseTitle(), interface AlwaysRow, interface PermissionView, alwaysRow(), permissionView(), type PlanChoice, interface PlanView, planView(), planOption(), interface MenuView, menuView(), type SendWhileAsking` +2
- **commands.ts** (379) — The command palette's catalogue: every Claude Code slash command (CLI 2.1.316, see · `type CommandKind, interface Command, GROUPS, CATALOGUE, catalogued, mergeCommands(), scoreCommand(), searchCommands(), interface Section, paletteSections(), commandLine(), opensDialog(), pushRecent(), loadRecent()` +1
- **composerData.ts** (270) — What the Claude Code composer of the library is fed with, mapped from our data: the command · `interface CommandOption, MORE_GROUP, argumentHint(), commandOptions(), findCommand, kitControl(), shownModes(), interface ModelRow, modelValue, modelRows(), effortRows, interface ContextData, contextData(), interface UsageData` +7
- **cwd.ts** (15) — What every part of one chat view shares: the session's folder and how much room there is. · `CwdContext, useRel(), NarrowContext, useNarrow`
- **entries.ts** (304) — Messages → what the transcript shows (A3 §2.4, pure; tested in `lib/cvEntries.test.ts`). · `type Step, type Piece, interface Turn, type Entry, interface EntryCache, entryCache, textOf, toEntries(), openTools(), pendingUse(), lastTurn(), latestTodo(), interface GalleryItem, gallery()` +1
- **files.ts** (169) — Getting images from paste, drop, camera and clipboard buttons to the host's upload folder. · `MAX_SEND, MAX_PIECES, UPLOAD_PIECES, typeOf, isImage, filesOf(), pastedImages(), readClipboardFiles(), shrink(), uploadFile(), pathToken`
- **fresh.ts** (21) — A chat that is built while Claude already works (a tab or workspace mounted again, a split, the · `FRESH_MS, useFresh()`
- **lightBudget.test.ts** (12)
- **lightBudget.ts** (47) — The AI light in a wall of working panes (round 2026-12-11, R13/R15). · `DRIFT_BUDGET, isCrowd, useCrowdedLights()`
- **metaInfo.ts** (78) — Readers for `CvMeta`, including the fields the daemon adds from the statusline payload · `type MetaX, guessWindow, interface ContextInfo, contextOf(), shortTokens(), money(), span(), tasksRunning, fastOf, queuedOf`
- **models.test.ts** (19)
- **models.ts** (86) — Claude Code's model aliases (what `/model <alias>` takes), effort levels and permission modes, with Claude's … · `MODELS, modelName(), modelAlias(), EFFORTS, DEFAULT_EFFORT, EFFORT_NOTE, effortName, interface Mode, MODES, modeOf, TERMINAL_COMMANDS, contextLimit, ADVISORS, advisorValue()`
- **pending.test.ts** (42)
- **pending.ts** (114) — A message the owner just sent, shown at once while the CLI has not written it into its · `interface Pending, NO_FILE_AFTER, SLOW_AFTER, type Stall, newestPrompt(), taken(), stallOf(), pendingMessage(), interface PendingPrompt, usePendingPrompt()`
- **promptState.ts** (243) — What kind of menu the CLI shows (permission, plan approval, question, confirm, other menu) · `type PromptKind, interface PendingUse, type PromptX, isPlanPrompt(), isQuestionPrompt(), isReviewPrompt(), promptKind(), interface QOption, interface Question, questionsOf(), checkState(), interface ScreenOption, screenOptions(), currentQuestion()` +15
- **queue.ts** (56) — Messages sent while Claude works wait in the CLI's queue until the next step. The view shows · `interface Queued, addQueued(), reconcile(), expire(), shownQueue(), SEND_NOW, TAKE_BACK`
- **receipts.ts** (27) — Answers the owner gave to a permission in this client, by the tool call they were about. The · `interface PermissionReceipt, rememberReceipt(), useReceipt`
- **runPhrase.test.ts** (43)
- **runPhrase.ts** (91) — What the chat's run bar says (pure, tested in `runPhrase.test.ts`). The bar is the library's · `type RunBarState, interface RunInput, runState(), callPhrase(), runStep()`
- **stickModel.ts** (169) — The decision part of "stick to the bottom" (no DOM, tested in `lib/stickModel.test.ts`). · `NEAR_END, interface Metrics, class StickModel, firstVisible()`
- **toolText.ts** (329) — Words and numbers for tool calls (pure, no React; tested in `lib/cvEntries.test.ts`): · `type Use, type Res, str, short, inputOf, type ToolMeta, interface Hunk, metaOf, toolTitle(), VERB, verbOf, toolArg(), isPathTool, isCodeArg` +18
- **tools.tsx** (135) — What a tool call shows when its row is opened, with the library's parts: a command as · `CwdContext, useRel, picsOf(), picName, resultText, outputText(), Output(), ChangeDiff(), EditBody(), Todos(), StepBody(), hasBody()`
- **transcriptData.ts** (281) — Entries → what the library's transcript parts need (pure; tested in `lib/cvKit.test.ts`). · `interface PromptTurn, promptTurns(), type TurnState, turnState(), turnFooter(), type StepLine, stepLines(), lookedTitle(), shortPath(), interface ToolLine, toolLine(), unknownTitle, toolMeta(), activityWord()` +10
- **useChatSession.ts** (274) — What a chat keeps while its composer comes and goes (an unfocused desktop pane has none): · `interface Chip, flash, interface ChatSession, useChatSession()`
- **useConversation.ts** (87) — The last conversation seen per session (newest last): a chat built again (a tab or workspace · `useConversation(), interface Tasks, useTaskList()`
- **useDictation.ts** (75) — Speech to text: records on this device (16 kHz mono PCM), the host's local model transcribes. · `useDictation()`
- **useRunStep.ts** (42) — What Claude does right now ("Pondering", "Reading Composer.tsx", "Needs you · Question"), for a · `usePublishRunStep(), useRunStep()`
- **useStickToBottom.ts** (246) — The transcript's scroll model (A3 §2.3): follow new output only while the reader is at the · `interface StickView, interface StickOptions, useStickToBottom()`
- **useTasks.ts** (118) — Background work of a session (subagents, background shells, monitors) for badges and the · `usePublishTasks(), useTasks(), useTasksOpener(), openTasksSheet()`
- **useWork.ts** (76) — React side of `work.ts`: one shared clock for elapsed times (ticks only while something that · `useNow(), useEndedAt(), useStripItems()`
- **work.ts** (263) — Background work of a conversation in one shape for every surface (pure, no React; tested in · `type WorkStatus, type WorkKind, KEEP_MS, BATCH_MS, GROUP_MIN, QUIET_MS, LOOP_LATE_MS, isLive, statusOf(), STATUS_WORD, kindOf(), loopLapsed(), isToolId, agentIdOf()` +16

## packages/app/src/components/desktop/
- **DesktopApp.tsx** (309) — The desktop window (D96): Fluid Goo's `AppShell` with a floating glass sidebar (Sidebar.tsx), · `useShownWorkspace(), DesktopApp()`
- **NeedsYou.tsx** (37) — The "needs you" capsule in the window's toolbar (D96, "calm until it is about you"). It is · `NeedsYouCapsule()`
- **PageFrame.tsx** (114) — How a page sits in the desktop window (D96). Pages call `<Page title actions …>` (from · `interface FrameHost, FrameHostContext, ToolbarTitle(), DesktopPageFrame()`
- **Palette.tsx** (59) — The command palette (⌘K), on Fluid Goo's `CommandPalette`: jump to a workspace or a page, · `interface PaletteProps, Palette()`
- **Sidebar.tsx** (245) — The desktop sidebar (D96), three parts for Fluid Goo's `AppShell`: · `SidebarHead(), interface SidebarNavProps, SidebarNav(), useAddWorkspace(), SidebarFoot()`
- **attention.test.ts** (141)
- **attention.ts** (92) — Who wants you, and what a navigation row says about it (D96). Pure, so it is unit-tested; · `type RowMark, rowMark(), sortWorkspaces, visibleSessions(), failureKey, interface Attention, attention(), nextAway(), attentionLabel(), moveWorkspace(), canMove`
- **settling.ts** (38) — While the window's layout settles (the sidebar slides in or out, the window is resized, a tab, a · `settle(), useSettling()`
- **shortcuts.ts** (42) — The window's own keyboard shortcuts (the workspace has more: WorkspaceView handles its keys in · `interface WindowKeys, useWindowKeys()`
- **sidebarState.ts** (68) — Whether the desktop sidebar is on screen. Two cases: · `NARROW, interface SidebarState, useSidebarState()`
- **toastPlace.test.ts** (44)
- **toastPlace.ts** (191) — Where the toast stack sits in the desktop window (A1 of the 2026-12-10 audit): never on a pane's · `type ToastPlace, interface Box, interface Scene, interface Placement, placeToasts(), useToastPlace()`

## packages/app/src/components/files/
- **CodeView.tsx** (47) — Files explorer (D68): text and code with line numbers and light highlighting (highlight.ts), in · `CodeView`
- **FileIcon.tsx** (19) — Files explorer: the git mark after a name, in words ("Modified", "New"; on a folder, what changed · `GitMark()`
- **FileViewer.tsx** (313) — Files explorer (D68): one open file. Code and text with line numbers (CodeView, which stays smooth · `type ViewerChrome, FileViewer()`
- **FilesPane.tsx** (123) — Files explorer (D67), desktop: a pane next to the agents. The folder on the leading side, the · `FilesPane()`
- **FolderView.tsx** (334) — Files explorer: one folder. A filter field (and a name search through everything below), the view · `Crumbs(), crumbsFor(), interface FolderViewProps, FolderView()`
- **PhoneFiles.tsx** (84) — Files explorer (D67), phones: each folder and each file is its own page in the router · `FilesFolderPage(), FilePage()`
- **actions.tsx** (130) — Files explorer: what you can do with a file or folder (the right-click / touch-and-hold menu and · `type Fetch, interface FileActions, useFileActions()`
- **api.ts** (125) — Files explorer (D67): the daemon calls. Files travel in pieces (`file_read` / `file_upload`, · `listFolder, searchFiles, readPiece, saveText, class Aborted, readWhole(), uploadInto(), giveToDevice()`
- **highlight.ts** (191) — A small syntax highlighter for the file viewer: comments, strings, numbers, keywords, types, · `type TokenClass, interface Token, type Line, MAX_HIGHLIGHT, highlight()`
- **hooks.ts** (211) — Files explorer: loading a folder (kept per path, so going back shows it at once and refreshes · `interface FolderState, useFolder(), useFileSearch(), interface OpenFile, interface FileState, useFile()`
- **model.ts** (231) — Files explorer (D67): the pure parts. What kind of file this is, how to sort a folder, the · `type FileKind, PREVIEW_BYTES, MAX_TEXT, MAX_MEDIA, CHUNK, langOf(), kindOf(), type SortKey, interface Sort, sortEntries(), filterEntries(), interface Crumb, crumbsOf(), dirOf` +17
- **prefs.ts** (29) — Files explorer (D67): how this device likes its folders shown (sort, hidden files, wrapping). · `useFilePrefs`
- **send.ts** (60) — Files explorer (D68): "Send to agent" puts a file's path into an agent's next message. A Claude · `takeInsert(), agentsFor(), sendPathTo()`
- **support.ts** (10) — Files explorer (D68): whether the computer's service knows the `file_*` requests. It lists · `useFilesSupported()`
- **upload.ts** (98) — Sending a file to the computer in pieces: the Files explorer's uploads (api.ts `uploadInto`) and · `uploadWords, UPLOAD_RATE, class UploadStopped, isLost, interface Piece, interface SendOptions, sendInPieces()`

## packages/app/src/components/neural/
- **NeuralBits.tsx** (88) — Pieces of the Neural conversation that are not plain chat: what Neural said on its own, · `ProactiveHeader(), PendingCards(), AwayCard()`
- **NeuralPanel.tsx** (177) — What Neural knows and owns, beside the conversation: how proactive it is, its tasks, what it · `NeuralPanel(), neuralReq()`

## packages/app/src/components/phone/
- **AgentList.tsx** (80) — Phones: agents as a list (the Agents tab and a project's page), sorted by what they need from · `saidLine, AgentList()`
- **AgentScreen.tsx** (371) — Phones: one agent, full screen (D96). Written as "a bar, then content" inside the shell: · `type AgentBody, AgentScreen()`
- **AgentsInbox.tsx** (98) — Phones: the Agents tab, the app's home. Every agent across all projects, sorted by what it needs · `useInbox(), inboxLine(), AgentsInbox()`
- **ConnectionBanner.tsx** (61) — Phones: when the computer has been out of reach for a few seconds, one calm notice says why · `useConnectionWords(), ConnectionNotice(), OfflineContext, useOffline`
- **NewSheet.tsx** (161) — Phones: "+" on Agents, in a project or on an agent's screen. A dialog that grows out of the "+" · `NewSheet()`
- **PhoneApp.tsx** (394) — Phones (D96): Fluid Goo's MobileShell with two spaces, chosen by the phone router's route · `PhoneApp()`
- **PhonePageFrame.tsx** (55) — The phone's page frame (D96): what `<Page>` from @neuralagent/ui becomes on a phone. One title · `PhonePageFrame()`
- **ProjectsPage.tsx** (204) — Phones: the Projects tab (every project folder on the computer, its state at a glance) and one · `ProjectsPage(), ProjectPage()`
- **Waiting.tsx** (18) — Phones: before the computer's state is in (cold start, reconnect, "Continue anyway" on the launch · `useHasState, Waiting()`
- **overlay.ts** (9) — Fluid Goo's sheets and alerts do not know the phone router: registered here, Android's Back · `useBackCloses`
- **quickAnswer.ts** (40) — Phones: what a waiting agent asks, small enough to answer from the Agents list. A yes/no · `interface QuickAnswer, quickAnswer(), promptQuestion()`
- **screenCorners.ts** (133) — The phone's screen-edge light follows the real screen corners (R18). The radius comes from, in · `MAX_CORNER, ownCorner(), autoCorner, autoApplies, effectiveCorner(), applyCorner(), setOwnCorner(), startScreenCorners(), useScreenCorners()`

## packages/app/src/components/settings/
- **AboutPanel.tsx** (223) — Settings → About and updates: which version runs, whether a newer one is out, what is new, and · `AboutPanel()`
- **AgentsPanel.tsx** (176) — Settings → Agents: which agent NeuralAgent starts on its own, how Claude agents open (chat or · `rememberInstallTarget(), AgentsPanel()`
- **AppearancePanel.tsx** (188) — Settings → Appearance: light or dark, the accent, how clear the glass is and how much of the · `modeLabel, AppearancePanel()`
- **CallsPanel.tsx** (118) — Settings → Calls: how Neural sounds in a call (voice and pace, kept by the computer) and, on a · `CallsPanel()`
- **DictationHistory.tsx** (117) — Settings → Voice → Recent dictations (D85): the last dictations of the computer, so a text is · `useVoiceStatus(), DictationHistory()`
- **DiscordPanel.tsx** (208) — Settings → Discord (D72): a privacy preset, what each part of the card shows, and a live preview · `DiscordPanel()`
- **LightPreview.tsx** (46) — Settings → Appearance → AI light: a sample pane with its run bar and message field that wear the · `LightPreview()`
- **McpPanel.tsx** (275) — Settings → MCP servers: the servers every agent started here gets. Secret values live in the · `McpPanel(), mcpDetail()`
- **NeuralPanel.tsx** (126) — Settings → Neural: which model Neural, the orchestrator, runs on. Bring your own key: it goes · `PROVIDERS, NeuralPanel()`
- **NotificationsPanel.tsx** (187) — Settings → Notifications: when an agent finishes, needs you or fails, this device plays a · `alertsSummary(), NotificationsPanel()`
- **PrivacyPanel.tsx** (180) — Settings → Privacy and support (docs/notes/insights.md): the anonymous usage ping (on unless · `PrivacyPanel(), ReportForm()`
- **ProfilesPanel.tsx** (160) — Settings → Profiles: your own launch profiles (an agent CLI with extra arguments, for example · `profileDetail(), profileKey, ProfilesPanel()`
- **RemotePanel.tsx** (320) — Settings → Remote access (on the computer): invite-only sign-in, then the switch, "Add phone", · `RemotePanel()`
- **ScreenCorners.tsx** (92) — Settings → Appearance → Screen corners (phones only): the radius of the screen-edge light. Auto · `hasScreenCorners, ScreenCorners()`
- **SystemPanel.tsx** (463) — Settings → System (D58-D60): the computer's permissions, how NeuralAgent starts, whether the · `toSetUp, systemSummary(), SystemPanel(), ServiceDetail()`
- **VoicePanel.tsx** (284) — Settings → Voice: dictation, the wake word and the voice models of the computer. On the · `VoicePanel()`
- **WallpaperPicker.tsx** (42) — Settings → Appearance → Background: "None" (the window's own light, the default) and the nine · `WallpaperPicker()`
- **WorkspacesPanel.tsx** (87) — Settings → Workspaces: rename, approve and remove project folders, from any device. An approved · `WorkspacesPanel(), WorkspaceDetail()`
- **YourReports.tsx** (68) — Settings → Privacy and support → "Your reports": the problem reports sent from this account and · `YourReports()`
- **kit.tsx** (173) — Small shared pieces of the Settings sections: the daemon's settings with a setter, error toasts, · `fail, useSettings(), interface Ask, useConfirm(), Value(), Path(), Tile(), Controls(), Block(), Actions(), Stack(), SwitchRow(), STACK, SelectRow()`
- **nav.ts** (13) — Lets a settings page open a detail page above itself (phones: pushed; desktop: right column), · `interface SettingsNav, SettingsNavCtx, useSettingsNav`
- **path.test.ts** (22)
- **path.ts** (15) — Paths and command lines in Settings rows (kit.tsx Path): pure, tested in path.test.ts. · `tildePath(), pathPieces()`
- **searchIndex.test.ts** (63)
- **searchIndex.ts** (131) — What Settings search knows: every section (title, group, extra words) and the rows inside them · `type GroupId, GROUPS, interface SectionMeta, SECTIONS, interface IndexRow, ROWS, matches(), interface SearchResult, searchSettings(), sectionMeta`
- **sections.tsx** (173) — The sections of Settings: which exist on this device, what each shows in the list (symbol, a · `interface Detail, interface SectionDef, interface SectionGroup, useSections()`

## packages/app/src/components/status/
- **AgentStatus.tsx** (38) — An agent's status, said once and the same way everywhere (D96): Fluid Goo's `SessionStatus` · `interface AgentStatusProps, AgentStatus()`

## packages/app/src/components/tour/
- **AppTour.tsx** (141) — One tour on the real screen: Fluid Goo's `Tour` with steps from lib/tours.ts. It first makes the · `type TourEnd, AppTour()`
- **NotesSheet.tsx** (89) — The frame for release notes and the update offer: Fluid Goo's `Dialog` on the desktop (it grows · `interface NotesAction, NotesSheet()`
- **StartMoments.tsx** (189) — What the app shows by itself after a start, one thing at a time: the launch screen lifts, then · `StartMoments()`
- **focusRings.test.ts** (26)
- **focusRings.ts** (46) — Focus rings are for the keyboard (the owner's W4 and the audit's A3): after a click or a tap, and · `isTextTarget(), isKeyboardUse(), installFocusRings()`
- **moments.ts** (6) — What the start moments show right now, for the other overlays that must wait their turn (the · `useStartMoment`
- **screen.ts** (102) — The tour's eyes and hands on the real screen: is a target visible, is something modal up, and · `isVisible(), visibleEl(), onScreen, modalUp(), type Prepared, prepare(), settle()`

## packages/app/src/components/usage/
- **usage.test.ts** (93)
- **usage.ts** (150) — The Usage page's numbers (UsagePage.tsx): the plan limits per agent CLI as the Claude Code kit's · `ENGINES, engineName, modelName(), agentTime(), windowLabel(), interface EngineLimits, limitsByEngine(), resetsIn(), ago(), ZERO, tokenSum, interface Totals, totalsOf(), interface Group` +5

## packages/app/src/components/workspace/
- **ClaudeViewSwitch.tsx** (76) — Chat or terminal for Claude agents (D96: chat first, the terminal one click away). The app-wide · `useClaudeChat(), setAgentChat(), agentShowsChat(), useAgentChat(), ClaudeViewSwitch()`
- **KeptWorkspaces.tsx** (55) — The workspaces of the window (R19): the one in front and the ones visited last, kept mounted · `KeptWorkspaces()`
- **NewTab.tsx** (113) — "New tab" (⌘T, the tab strip's "+", a tab's menu): a small dialog that asks what the tab starts · `NewTabDialog()`
- **PaneDrag.tsx** (108) — Dragging a pane by its header: onto another pane's middle the two swap, onto one of its edges the · `startPaneDrag(), DragGhost()`
- **WorkspaceBar.tsx** (283) — The workspace's part of the window toolbar (DesktopApp's slot, via <InToolbar>): · `TAB_PREFIX, WorkspaceBar(), TipText()`
- **agents.test.ts** (38)
- **agents.ts** (68) — Which agent a new pane offers first (the launcher in an empty pane and the toolbar's "New agent" · `lastUsedProfile(), orderAgents(), dedupeAgents(), choiceDetails()`
- **crashReason.test.ts** (24)
- **crashReason.ts** (18) — `crashReason()`
- **enterRule.test.ts** (16)
- **enterRule.ts** (14) — Which panes enter with motion (entrance.ts). Pure, so it is unit-tested. · `AGAIN_MS, FIRST_MS, entersWithMotion()`
- **entrance.ts** (39) — How a pane arrives (W5, R3): a new pane, and the panes of a tab switched to, stand in place at · `usePaneEntrance()`
- **islandOverride.ts** (36) — Phones: a layer inside the agent screen (the subagent view) can take over the screen's navigation · `interface IslandOverride, IslandOverrideContext, useIslandOverride()`
- **keptTabs.test.ts** (55) — Workspace A: tabs a (4 agents), b (2), c (9), d (1); shows b. Workspace B: tabs x (2), y (3); shows y.
- **keptTabs.ts** (74) — Which tabs stay mounted behind the one in front (R3), across workspaces (R19): the ones visited · `interface View, interface KeepLimits, interface WsTabs, keptViews(), visit()`
- **keys.ts** (29) — The workspace's keyboard shortcuts, once: WorkspaceView handles them (capture phase, so they win · `KEYS, type KeyName, combo, shortcut`
- **paneChrome.ts** (17) — A pane whose content has a toolbar of its own (the browser's address row, the files' path) has · `interface PaneChrome, HEAD_CONTROLS`
- **paneMenu.tsx** (97) — What you can do with one pane, in one place: the pane header's "…" menu. Closing a running · `usePaneSession(), paneTitle(), RowsIcon, paneMenu()`
- **seen.test.ts** (41)
- **seen.ts** (47) — "Done" means finished and not looked at yet (D97). A desktop pane that shows a finished agent · `SEEN_AFTER, interface SeenSession, seenKey, lookedAt(), track(), due(), idOfKey`
- **twins.test.ts** (13)
- **twins.ts** (18) — Panes whose agents share a name (two agents nobody named: both are called "Gemini", A14 of the · `twinNumbers()`
- **useSeen.ts** (31) — Sends `session_seen` for finished agents you have looked at (D97; the rules and timing are in · `useSeen()`
- **useWorkspace.ts** (277) — The workspace's data and everything you can do to it, apart from how it looks (WorkspaceView, · `interface PaneActions, type Ask, type TabStart, sessionsOf, useWorkspaceSessions(), useWorkspace(), type WorkspaceApi`
- **wallShown.ts** (34) — Is this wall on screen? (R19) Kept tabs and kept workspaces stay mounted behind the one in · `class WallFlag, WallShownContext, useWallShown()`
- **windowState.ts** (42) — Whether this window is on screen and in use: the AI light of a pane rests while the window is · `interface WindowState, windowState, useWindowState`
- **wsSessions.test.ts** (23)
- **wsSessions.ts** (25) — The sessions of one workspace, as one object that only changes when one of them does (R19, · `type Sessions, pickSessions()`
- **wsUi.ts** (36) — What the workspace on screen is in the middle of (not saved): the pane whose title is being · `interface PaneDrag, useWsUi`

## packages/app/src/lib/
- **agentReason.test.ts** (43)
- **agentReason.ts** (61) — Readable status lines for agent rows (Agents inbox, Neural, the dashboard): a failed agent says · `isNoiseLine(), humanError()`
- **agentui.test.ts** (24)
- **agentui.ts** (98) — Small shared helpers for the agent-facing pages (Neural, Agents, History): · `plainText(), NOTICE, agentSays(), shortAgo(), clock, dayLabel(), byDay(), useNow()`
- **alertText.test.ts** (36)
- **alertText.ts** (53) — What a system notification about an agent says (lib/alerts.ts, App.tsx): the agent's name as the · `type AlertKind, ALERT_TEXT, BODY_MAX, clipText(), interface AlertSession, alertNotice()`
- **alerts.ts** (80) — How this device tells you that an agent finished, needs your input or stopped with an error: · `ALERT_TEXT, alertNotice, type AlertMode, useAlerts, setAlertSound(), setAlertMode(), wantsSound, wantsNotify, chime()`
- **archive.ts** (15) — Shelved features (D98, the owner's call on 2026-12-09): Neural (the orchestrator's page), · `ARCHIVED, type ArchivedFeature, isArchived`
- **autopilot.test.ts** (177)
- **autopilot.ts** (516) — Autopilot (D87): the pure logic behind its screens: grouping and filtering the inbox, schedule · `EMPTY_AUTOPILOT, type ItemFilter, interface InboxView, needsUser, inboxView(), attentionCount(), pilotAttention(), anyWorking, KIND_LABEL, URGENCY_LABEL, DAY_OPTIONS, whenLabel(), agoLabel(), statusLine()` +53
- **call.ts** (531) — A call with Neural. The daemon does the listening and the speaking (local speech models); · `useCall, callLevel, interface CallStart, startCall(), endCall(), muteCall(), holdCall(), resumeCall(), interruptCall(), useCallWarm(), playPreview()`
- **callState.test.ts** (44)
- **callState.ts** (80) — Pure rules of a call with Neural (no DOM; tested in `callState.test.ts`): what the call screen · `ANSWER_TIMEOUT_MS, READY_TIMEOUT_MS, OFFLINE_TIMEOUT_MS, AUDIO_START_MS, WAKE_IDLE_MS, wakeIdle, type CallNotice, type CallHold, callSubtitle(), runningTime(), micErrorText(), noAnswerText(), SLOW_START_TEXT`
- **callaudio.ts** (97) — Where a call with Neural is heard: at the ear (quiet, default) or on the loudspeaker. · `type CallRoute, interface CallAudioApi, useCallRoute, bindCallAudio(), setCallRoute(), useBindCallAudio(), useCanPickRoute(), probeWebOutputs(), applyWebRoute()`
- **changelog.test.ts** (33)
- **changelog.ts** (75) — Release notes for the update dialog and Settings → Updates. The data is CHANGELOG.md parsed by · `compareVersions(), notesBetween(), notesFromMarkdown(), type InlinePart, inlineParts()`
- **clipboard.ts** (104) — The one clipboard path for the whole app (desktop, web remote, Android). Writing: the native · `setClipboardPlatform(), writeClipboard(), copyWithToast(), copyFromProgram(), readClipboardText()`
- **cvComposer.test.ts** (288) — Composer and controls logic of the Claude view: command catalogue, prompt kinds and keys, queue, rewind.
- **cvEntries.test.ts** (173)
- **cvImages.test.ts** (51)
- **cvImages.ts** (98) — Images in the Claude view (a `Read` of a picture, pasted images, MCP screenshots). The daemon · `REMOTE_EDGE, edgeFor, interface Loaded, b64ToBlob(), fromData, class ImageCache, fitBox(), sourceOf(), withoutSources, saveName(), kb`
- **cvKit.test.ts** (231) — The chat's pure mapping onto the Fluid Goo Claude Code kit: transcript rows, asks, composer data.
- **cvWork.test.ts** (113) — Background work of a Claude conversation: status, ids, summary, fade, tree (components/claude/work.ts).
- **dictations.test.ts** (24)
- **dictations.ts** (14) — Formatting for the kept dictations (D85, `components/settings/DictationHistory.tsx`). · `dictationTime(), wordCount`
- **discord.test.ts** (38)
- **discord.ts** (90) — Settings → Discord (D72): the privacy presets, the stats each part of the card can show, and how · `PRESETS, STATS, statLabel, DEFAULT_OPTIONS, presetOptions(), currentOptions(), customize(), presenceLabel, elapsed(), partyText`
- **files.test.ts** (115)
- **format.ts** (26) — 1234 -> "1.2k", 1_200_000 -> "1.2M". · `compact(), totalTokens, money(), duration()`
- **frameBatch.test.ts** (74)
- **frameBatch.ts** (71) — One React notification per frame for a burst of store changes (R20). · `interface FrameClock, BATCH_MAX_MS, frameBatched()`
- **host.ts** (141) — The host computer as seen from any client (D42). Voice models and update checks are daemon · `onHostNotice(), useHostModels(), interface HostVoice, useHostVoice(), interface HostUpdateView, useHostUpdate, checkHostUpdate(), installHostUpdate(), watchHostUpdate()`
- **inbox.test.ts** (51)
- **inbox.ts** (48) — The phone's Agents inbox: every agent across all projects, sorted by what it needs from you. · `type InboxItem, interface Inbox, isAgent(), sectionOf(), buildInbox()`
- **launch.ts** (128) — The launch screen: one element (#na-launch, lib/launchFrame.ts) that is on screen from the first · `type LaunchPhase, MIN_MS, GRACE_MS, launch, useLaunch()`
- **launchFrame.test.ts** (58)
- **launchFrame.ts** (64) — The launch screen's first frame, written into every app entry page (desktop index.html and · `MARK_PANES, MARK_PX, SCHEME_ACCENT, DESIGN_ACCENTS, THEME_SCRIPT, LAUNCH_MARKUP, LAUNCH_MARKER, launchFrame()`
- **layout.test.ts** (185)
- **layout.ts** (302) — Pure layout-tree edits. The client changes the tree and sends `layout_set`; the daemon only · `MAX_PANES, newId, newTab(), panes(), activeTab(), updateTab(), splitPane(), removePane(), setContent(), setSizes(), swapPanes(), order(), gridOf(), frontTabFor()` +12
- **menuFit.ts** (55) — Menus, selects and popovers from Fluid Goo are `overflow-y: auto` lists with an absolutely · `startMenuFit()`
- **mic-worklet.js** (39) — Microphone for calls with Neural: mono, downsampled to 16 kHz, 40 ms PCM16 frames,
- **nav.tsx** (70) — The app's pages, once (D96): the desktop sidebar, the command palette and the phone's tabs all · `PAGE, type PageId, HOME, LEGACY_HOME, type PhoneTab, interface PageDef, ALL_PAGES, PAGES, PHONE_TABS, pageOf`
- **neural.test.ts** (43)
- **neural.ts** (155) — What an older daemon (no Neural v2) sends: nothing. · `EMPTY_NEURAL, neuralOf(), neuralNotices(), neuralNoticesMemo(), TASK_WORD, taskWord(), taskActivity(), OBS_WORD, obsActivity(), obsDetail(), type Away, awayOf(), awayLine(), talkOf()`
- **notifyScope.test.ts** (25)
- **notifyScope.ts** (43) — Which agents this phone or browser alerts about (R24, Settings → Notifications): by default · `type NotifyScope, NOTIFY_SCOPES, alertsFor(), storedScope(), rememberScope()`
- **openAgent.ts** (73) — "Open this agent", one function for every place that has an agent to show (the Agents list, · `openAgentOnDesktop(), useOpenAgent(), cachedAgent(), rememberAgents()`
- **osc52.test.ts** (30)
- **osc52.ts** (34) — OSC 52: a program in the terminal puts text on the clipboard (`ESC ] 52 ; c ; <base64> BEL`). · `OSC52_MAX, parseOsc52()`
- **phoneAnswer.test.ts** (34)
- **phoneRoute.test.ts** (378) — A browser history in memory: pushState/replaceState are instant, go/back land later (as in browsers).
- **phoneRoute.ts** (537) — Phone navigation: four tabs (Agents, Neural, Projects, Settings), a stack of pages per tab, all · `type Tab, TABS, HOME, type Route, interface Nav, routeKey(), navKey, sameNav, hashOf(), parseHash(), entriesOf(), validNav(), interface PhoneNavState, usePhoneNav` +5
- **platform.ts** (205) — What the desktop's listening pill shows during a "Hey Neural" call. · `type HudCallState, type PushState, interface Platform, type PermissionState, interface SystemPermission, type ServiceStart, interface SystemAutostart, interface SystemStatus, interface SystemApi, interface UpdateInfo, interface UpdateApi, interface ChangelogEntry, interface ServiceSwitch, interface ServiceSwitchApi` +1
- **profiles.test.ts** (9)
- **profiles.ts** (37) — What can start right now: the terminal, custom profiles, and built-in agents whose CLI is installed. · `launchable(), splitArgs(), joinArgs()`
- **reports.ts** (35) — "Your reports" (D91): the signed-in account's own problem reports with the answers they got. · `interface ReportAnswer, interface MyReport, reportsSupported, reportsMine(), reportDate()`
- **settingsRoute.test.ts** (83)
- **settingsRoute.ts** (126) — Which Settings section to show next, and (desktop) whether Settings is open. Anything can open · `SETTINGS_PAGE, MOVED_TO_SETTINGS, SECTION_IDS, type SectionId, interface SettingsTarget, SECTION_MOVED, resolveSection(), useSettingsRoute, requestSettingsSection(), takeSettingsSection(), takeSettingsAnchor(), openSettings(), closeSettings(), matchesQuery()` +2
- **shellSlots.tsx** (41) — Places a shell offers to the page inside it (D96). A page does not know which shell it sits · `interface ShellSlots, ShellSlotsProvider(), useShellSlots, InToolbar(), Docked()`
- **sounds.test.ts** (34)
- **sounds.ts** (164) — The alert sounds (Settings → Notifications → Sound): three sets to choose from, each with its own · `type SoundId, type SoundKind, SOUNDS, DEFAULT_SOUND, interface Note, SCORES, scoreLength, isSound, playSound()`
- **status.ts** (42) — `STATUS, type ShownState, sessionStateOf, mostUrgent(), since(), activityOf()`
- **stickModel.test.ts** (144)
- **store.tsx** (89) — `DaemonProvider(), useClient(), usePlatform(), useDaemon(), useUi, useCatalogSheet, useChanges`
- **termKeys.test.ts** (27)
- **termKeys.ts** (29) — The phone terminal key bar's keys (KeyBar.tsx): escape sequences a phone keyboard lacks, and · `SEQ, ctrlSeq(), CTRL_LETTERS`
- **termtext.test.ts** (48) — Rows as xterm stores them: fixed width, `+` prefix = soft-wrapped continuation of the row above.
- **termtext.ts** (71) — Plain text out of an xterm.js buffer, for copying: rows that xterm soft-wrapped are joined back · `interface TextLine, interface TextBuffer, MAX_TEXT, bufferLines(), capLines(), interface TerminalText, terminalText()`
- **theme.ts** (139) — Themes: a colour scheme (ground, surfaces, ink; data-scheme) plus an accent (data-accent) and an · `type Scheme, type Accent, type Appearance, APPEARANCES, SCHEMES, ACCENTS, useTheme, accentOf, THEME_EVENT, resolvedAppearance(), syncThemeColor(), startTheme()`
- **time.ts** (11) — "5 min ago", "3 h ago", or the date for anything older than a month. · `ago()`
- **tours.test.ts** (104)
- **tours.ts** (174) — The tours: coach marks that point at the real screen (Fluid Goo's `Tour`), by `data-tour` · `type Shell, type TourAction, interface TourStepDef, interface TourDef, WELCOME, TOURS, tourFor(), tourRefs(), actionsFor(), tourReady(), interface TourStepShown, fillText(), stepsOnScreen()`
- **typeFirst.ts** (12) — Whether a form may put the cursor in its first field when it opens. Not on phones and touch · `useTypeFirst()`
- **updateNotice.ts** (16) — "A new version is available" comes from three checks (this app or web build, the Android APK, · `updateNotice()`
- **updates.ts** (241) — Update state for the version label / Update button (UpdateBadge), the update dialog (UpdateDialog) · `FIRST_CHECK_MS, EVERY_MS, FOCUS_GAP_MS, interface Offer, interface UpdateState, useUpdates(), checkNow(), openUpdateDialog(), closeUpdateDialog(), applyUpdate(), loadChangelog(), notesFor(), useUpdateWatch()`
- **upload.test.ts** (108)
- **usageNotice.ts** (172) — The one-time notice that NeuralAgent shares anonymous usage statistics (docs/notes/insights.md). · `controlUnderToaster(), useUsageNotice()`
- **voice.ts** (82) — Desktop voice (dictation, wake word); mirrors `apps/desktop/src-tauri/src/voice.rs`. · `interface VoiceConfig, interface DuckApp, DUCK_LEVELS, type VoiceActivity, interface VoiceModel, interface Dictation, interface VoiceStatus, interface VoiceApi, HOTKEYS, megabytes`
- **voiceMeter.test.ts** (30)
- **voiceMeter.ts** (37) — Motion for the voice pill's level bars: the daemon-side mic sends a 0..1 loudness ~25 times a · `METER_REST, METER_STALE_MS, approach(), barProfile(), listeningHeight(), writingHeight()`
- **whatsNew.test.ts** (142)
- **whatsNew.ts** (184) — What the app shows by itself right after a start: the welcome tour on a first run, and · `interface Seen, interface TourRef, type StartMoment, hasFeatures(), startMoment(), needsNotes(), settles(), parseSeen(), firstRun(), tourDone(), readSeen(), markVersionSeen(), markFirstRun(), markTourSeen()` +1
- **worktree.ts** (9) — Extra `session_start` fields: agents (not shells) in a git workspace get their own worktree when that is swit… · `useWorktreeStart()`
- **zoom.test.ts** (35)
- **zoom.ts** (63) — Interface size (desktop): the whole window's web view is scaled (Tauri `setZoom`), like a · `ZOOM_STEPS, ZOOM_MIN, ZOOM_MAX, clampZoom(), stepZoom(), zoomLabel, storedZoom(), useZoom, zoomKey()`

## packages/crypto/src/
- **index.test.ts** (107)
- **index.ts** (222) — NeuralAgent E2E encryption v1 (WebCrypto only). Twin of crates/na-crypto. · `b64(), unb64(), toHex(), fingerprint(), generateStaticKey(), exportPublic(), importPrivateRaw(), interface DerivedKeys, deriveKeys(), class Session, interface ClientHello, clientStart(), hostAccept()`

## packages/protocol/src/
- **apply.test.ts** (47)
- **apply.ts** (63) — Messages kept in the conversation with Neural (`KEEP` in crates/na-daemon/src/orch.rs). · `apply()`
- **client.test.ts** (137) — A transport the test plays the daemon on.
- **client.ts** (632) — `PROTOCOL_VERSION, CV_FEATURES, interface Transport, type Connect, type ConnStatus, PING_EVERY, PING_TIMEOUT, WAKE_TIMEOUT, SEND_STALL, SLOW_UPLINK, drainedBy, REQUEST_WAIT, class RequestError, interface TermSink` +4
- **cv.test.ts** (35)
- **cv.ts** (61) — A client's copy of a Claude session's conversation (or of one subagent's, see `attachCv`). · `interface Conversation, emptyConversation, fromAttach(), prepend(), applyCv(), sortTasks(), taskForTool()`
- **index.ts** (5) — `apply`

## packages/remote/src/
- **index.ts** (753) — Remote client for phones and browsers: the account at the relay, pairing, the relay · `interface Store, interface KeyStore, memoryStore(), localStore(), memoryKeyStore(), webKeyStore(), type AccountStatus, interface RelayUser, interface RelayDevice, class RemoteError, interface AccountOptions, class RemoteAccount, type LinkStatus, RELAY_PING_EVERY` +5
- **link.test.ts** (120) — Stands in for the browser's WebSocket; the test plays the relay.

## packages/ui/ui/
- **index.ts** (24) — Everything, for projects that install the whole library. Copy-in projects · `useWallpaperUrl`

## packages/ui/ui/components/ai/
- **AssistantOrb.tsx** (24) — Luna's presence in chat: the voice orb, driven by assistant state. · `AssistantOrb()`
- **Composer.fluid.tsx** (273) — Composer, SendButton and ComposerDock in the fluid design (D94). · `FluidComposer(), FluidSendButton(), FluidComposerDock()`
- **Composer.tsx** (350) — The assistant's input: a slim glass pill (44px on phones, 40 on desktop) · `type Attachment, interface ComposerHandle, interface ComposerProps, Composer, SendButton, ComposerDock`
- **ConfirmCard.fluid.tsx** (39) — ConfirmCard in the fluid design (D94): Fluid Goo's `PermissionPrompt`, controlled. · `FluidConfirmCard()`
- **ConfirmCard.tsx** (66) — Approval before an external or irreversible action (send a mail, pay, · `type Decision, interface ConfirmCardProps, ConfirmCard`
- **EmptyChatHero.fluid.tsx** (27) — EmptyChatHero in the fluid design (D94): Fluid Goo's `ChatGreeting`. · `FluidEmptyChatHero()`
- **EmptyChatHero.tsx** (53) — The first screen of a chat: the mark (or a small orb), a greeting that · `interface EmptyChatHeroProps, EmptyChatHero`
- **Message.fluid.tsx** (91) — Messages in the fluid design (D94): Fluid Goo's `ChatMessage`, `ChatAction` and `Divider`. · `FluidUserBubble(), FluidAssistantMessage(), FluidMessageActions(), FluidChatDivider()`
- **Message.tsx** (129) — Messages. The user speaks in a bubble (right, tail at the bottom-right); · `interface UserBubbleProps, interface AssistantMessageProps, type Feedback, interface MessageActionsProps, UserBubble, AssistantMessage, MessageActions, ChatDivider`
- **Sources.fluid.tsx** (81) — Sources in the fluid design (D94). Fluid Goo has no citation part, so these are built from its · `FluidSourceIcon(), FluidCitation(), FluidSourceCards(), FluidSourceStack()`
- **Sources.tsx** (115) — Sources make an answer checkable. Inline, a numbered citation sits where a · `interface Source, SourceIcon, Citation, SourceCards, SourceStack`
- **StreamingText.fluid.tsx** (29) — StreamingText in the fluid design (D94): Fluid Goo's `Markdown` (full chat markdown, dangling · `FluidStreamingText()`
- **StreamingText.tsx** (83) — An answer as it streams: words arrive by colour (`.word-in`), never by blur · `interface StreamingTextProps, StreamingText`
- **Suggestions.fluid.tsx** (58) — Suggestions in the fluid design (D94), after Fluid Goo's ChatGreeting capsules. · `FluidSuggestionGrid()`
- **Suggestions.tsx** (57) — Starting points for an empty chat. Suggestions are real next steps from · `interface Suggestion, interface SuggestionGridProps, SuggestionGrid`
- **Thinking.fluid.tsx** (38) — ThinkingIndicator in the fluid design (D94). · `FluidThinkingIndicator()`
- **Thinking.tsx** (61) — "Working" indicators, quietest first. Use the one that matches what you · `type ThinkingVariant, ThinkingIndicator`
- **VoiceOverlay.tsx** (155) — Voice mode (the call screen): the assistant's orb in the middle, a status word under it, and · `type VoiceState, interface VoiceOverlayProps, VoiceOverlay(), interface VoiceControlProps, VoiceControl()`
- **Waveform.tsx** (94) — Voice level as bars. With `stream` (a MediaStream from getUserMedia) the · `Waveform(), requestMic()`
- **index.ts** (13)
- **stream.ts** (98) — Streaming helpers. Networks deliver tokens in bursts (a worker batches · `releaseStep(), toWordEnd(), useSmoothText(), useStable(), useLinger(), useElapsed()`

## packages/ui/ui/components/core/
- **Activity.fluid.tsx** (45) — ActivityMark in the fluid design (D94). Fluid Goo has no activity mark, so it is built from · `FluidActivityMark()`
- **Activity.tsx** (63) — Activity marks: one vocabulary for "what are the agents behind this item doing", · `type Activity, ACTIVITY_LABEL, ACTIVITY_RANK, topActivity(), ActivityMark`
- **Avatar.fluid.tsx** (29) — Avatar and AvatarStack in the fluid design (D94): Fluid Goo's `Avatar` and `AvatarGroup`. · `FluidAvatar(), FluidAvatarStack()`
- **Avatar.tsx** (49) — Avatar: photo, or initials on a tile. With `color` the tile becomes a · `Avatar, AvatarStack`
- **Button.fluid.tsx** (52) — Button and IconButton in the fluid design (D94): Fluid Goo's `Button`, same props as ours. · `FluidButton(), FluidIconButton()`
- **Button.tsx** (137) — Buttons. Pill-shaped, light type, no glow. One action per view is `primary` · `type ButtonVariant, type ButtonSize, interface ButtonProps, Button, type IconButtonVariant, IconButton`
- **Chips.fluid.tsx** (59) — Chips, ToggleChip and Pill in the fluid design (D94). · `FluidChips(), FluidToggleChip(), FluidPill()`
- **Chips.tsx** (91) — Chips filter, Pills label. Chips are buttons (h-control-sm: 36 on phones, quiet surfaces, scroll · `interface ChipOption, type Tone, TONE, Chips, ToggleChip, Pill`
- **Feedback.fluid.tsx** (99) — States in the fluid design (D94). · `FluidEmpty(), FluidCallout(), FluidStatusDot(), FluidSpinner(), FluidSkeleton(), FluidSkeletonText(), FluidSkeletonRow(), FluidSkeletonList(), FluidKbd()`
- **Feedback.tsx** (110) — States are part of the feature: empty, loading, error, live. · `Empty, Callout, StatusDot, Spinner, Skeleton, SkeletonText, SkeletonRow, SkeletonList, Kbd`
- **Field.fluid.tsx** (84) — Inputs in the fluid design (D94). · `fluidInputClass, FluidField(), FluidInput(), FluidTextArea(), FluidSearchField()`
- **Field.tsx** (91) — Inputs. Wells sunk into the page: a faint fill, an inner shadow from the · `Field, Input, TextArea, SearchField, inputClass`
- **List.fluid.tsx** (106) — Inset grouped list in the fluid design (D94), after Fluid Goo's `SettingsGroup` / `SettingRow`. · `FluidIconTile(), FluidList(), FluidRow()`
- **List.tsx** (121) — Inset grouped list (iOS Settings) and its row. A surface lit from above, · `type SysColor, interface RowProps, IconTile, List, Row`
- **Segmented.fluid.tsx** (40) — Segmented control in the fluid design (D94): Fluid Goo's `SegmentedControl` (the liquid drop · `FluidSegmented()`
- **Segmented.tsx** (62) — Segmented control (iOS): a filled capsule track and a lifted thumb that · `interface SegmentedOption, Segmented`
- **Stat.fluid.tsx** (41) — Figures in the fluid design (D94), from Fluid Goo's `Stat` parts. · `FluidStat(), FluidTrend()`
- **Stat.tsx** (46) — Figures. `Stat` is the small tile (a value over a label, in rows of 2–3); · `Stat, Trend`
- **Switch.fluid.tsx** (65) — Switch and Check in the fluid design (D94). · `FluidSwitch(), FluidCheck()`
- **Switch.tsx** (93) — Switch and Check. · `Switch, Check`
- **fluidKit.ts** (58) — Shared bits of the fluid twins in core/ and data/ (D94): how our tones and system colours map · `FLUID_TONE, FLUID_TONE_COLOR, FLUID_TONE_TEXT, FLUID_SYS, fgTint`
- **index.ts** (11)

## packages/ui/ui/components/effects/
- **Ambient.fluid.tsx** (12) — Ambient in the fluid design (D94): nothing. The place light at the top of a page is a neural · `FluidAmbient()`
- **Ambient.tsx** (86) — Ambient light at the top of a page: soft, two- or three-coloured light that · `type AmbientMotion, interface AmbientProps, Ambient`
- **Logo.fluid.tsx** (82) — The NeuralAgent mark in the fluid design (D94). It stays our brand mark (same geometry, same · `FluidMarkDefs(), FluidLogoMark()`
- **Logo.tsx** (125) — NeuralHub mark "n.": one monoline stroke and a dot. The right leg stops · `N_PATH, N_DOT, Wordmark(), MarkDefs, LogoMark`
- **LogoLoader.tsx** (32) — The mark at work: a short light runs along the "n" while the dot breathes. · `LogoLoader()`
- **RevealText.tsx** (51) — Lines that rise out of a mask, as if set: for page titles and the one · `RevealText()`
- **Shimmer.tsx** (17) — "Working…" label with a light sweeping across it (see `.shimmer` in · `Shimmer()`
- **VoiceOrb.tsx** (74) — Voice orb: a small glass sphere with light swirling inside. Small, it is a · `interface VoiceOrbProps, VoiceOrb()`
- **index.ts** (7)

## packages/ui/ui/components/layout/
- **Page.fluid.tsx** (127) — Page, Section and BackButton in the fluid design (D94), same props as ours. · `FluidBackButton(), FluidPage(), FluidSection()`
- **Page.tsx** (102) — A scrollable screen with a large title — and the one owner of page spacing. · `interface PageProps, PageFrameContext, Page(), Section, BackButton`
- **index.ts** (2)

## packages/ui/ui/components/overlays/
- **ActionSheet.fluid.tsx** (115) — ActionSheet and ActionRows in the fluid design (D94). Fluid Goo has no action sheet, so this is · `FluidActionSheet(), FluidActionRows()`
- **ActionSheet.tsx** (116) — Action sheet (phones): a choice rises from the bottom as an opaque card of · `ActionSheet, ActionRows`
- **ConfirmButton.fluid.tsx** (109) — ConfirmButton in the fluid design (D94), same props and states as ours (idle → armed → busy → · `FluidConfirmButton()`
- **ConfirmButton.tsx** (121) — Confirm inside the button itself — no dialog. The first tap arms it: the · `ConfirmButton`
- **ConfirmSheet.fluid.tsx** (54) — ConfirmSheet in the fluid design (D94): Fluid Goo's alert `Dialog`, same props as ours. · `FluidConfirmSheet()`
- **ConfirmSheet.tsx** (51) — Confirm before something that is irreversible AND external: sending to · `ConfirmSheet`
- **ContextMenu.fluid.tsx** (164) — ContextMenu in the fluid design (D94), same props as ours. · `FluidContextMenu()`
- **ContextMenu.tsx** (173) — iOS-style context menu. Touch: a long-press (420ms) lifts the item above a · `ContextMenu`
- **Disclosure.fluid.tsx** (114) — Disclosure and InlinePicker in the fluid design (D94), same props as ours. · `FluidDisclosure(), FluidInlinePicker()`
- **Disclosure.tsx** (170) — Inline editing instead of a sheet. A row that opens its content right · `interface PickerOption, Disclosure, InlinePicker`
- **Menu.fluid.tsx** (122) — Menu in the fluid design (D94): Fluid Goo's pull-down (`fg-popover fg-list`), same props as ours. · `FluidMenu()`
- **Menu.tsx** (187) — Menu for toolbars and rows (sort, filter, "more", account switch, any choice · `interface MenuEntry, menuKeys(), Menu`
- **MenuList.fluid.tsx** (87) — Menu rows in the fluid design (D94): Fluid Goo's menu list (`fg-list`), same props as ours. · `FLUID_MENU_SURFACE, FluidMenuItems()`
- **MenuList.tsx** (99) — The one look of every small menu (pull-down, context menu): an opaque · `MENU_SURFACE, menuHeight(), MenuItems`
- **Sheet.fluid.tsx** (206) — Sheet in the fluid design (D94): Fluid Goo's Drawer and Dialog, same props as ours. · `FluidSheet()`
- **Sheet.tsx** (398) — Panel for tasks — writing a mail, adding an event, picking files. · `interface SheetProps, Sheet`
- **Toast.tsx** (126) — Toasts (D96): the app's way to raise one, on Fluid Goo's one toast stack. `FluidApp` (DesignRoot) · `type ToastTone, interface ToastOptions, interface ToastHandle, toast, Toaster()`
- **fluidParts.tsx** (55) — Shared pieces of the fluid overlays (D94). Not exported from the package. · `usePresence(), FgPortal(), FgClose()`
- **geometry.ts** (30) — Overlays position themselves with `position: fixed`. Inside a transformed · `interface Box, frameOf(), toLocal(), pointToLocal()`
- **index.ts** (11)

## packages/ui/ui/fluid/
- **DesignRoot.tsx** (32) — Root of the app (D96): Fluid Goo's `FluidApp`. It carries the theme (from our light/dark · `DesignRoot()`
- **Wallpaper.tsx** (42) — The wallpaper behind the window and the phone (R9), drawn as the first child of `FluidApp`: · `useWallpaperUrl(), Wallpaper()`

## packages/ui/ui/lib/
- **chrome.test.ts** (63)
- **chrome.ts** (97) — Pure rules behind the phone chrome (keyboard, hide-on-scroll, toasts), kept free of · `type KeyboardPlatform, interface ViewportSample, interface KeyboardState, KB_MIN, keyboardState(), detectPlatform(), interface ScrollSample, interface HideState, HIDE_START, hideStep(), neighbour()`
- **cn.ts** (5) — Joins class names, skipping falsy values. No merging: components never need to override their own classes. · `cn()`
- **design.test.ts** (40)
- **design.ts** (167) — The look of the app (D96). NeuralAgent is drawn with Fluid Goo (the `fluid-goo` package); the · `type Design, FLUID_ACCENTS, type FluidAccent, fluidAccentColor, type RunBarLight, type EdgeLight, interface AiLight, RUN_BAR_LIGHTS, EDGE_LIGHTS, AI_LIGHT_DEFAULT, AI_LIGHT_OFF, aiLightOf(), interface FluidPrefs, FLUID_DEFAULTS` +13
- **focus-trap.ts** (63) — Keyboard focus for sheets, dialogs and menus: Tab stays inside while open, · `focusableIn(), useFocusTrap()`
- **haptics.ts** (25) — One haptics API. Web: navigator.vibrate (Android Chrome; iOS ignores it). · `type Haptic, setHapticDriver(), haptic()`
- **hooks.ts** (76) — `useKeyboard, keyboardNow, DESKTOP, useMediaQuery(), useDesktop, useFinePointer, useReducedMotion, useKeyboardOpen(), useHideOnScroll(), useLatest(), MOD_KEY`
- **keyboard.ts** (97) — The on-screen keyboard, once for the whole app (C3): one listener set feeds a tiny store, · `keyboardNow, useKeyboard()`
- **layers.test.ts** (14)
- **layers.ts** (105) — Overlay stack for sheets, menus, context menus, search, lightboxes. · `configureLayers(), closedOnTop(), isTopLayer, openLayerCount, useLayer()`
- **motion.ts** (91) — Motion vocabulary. The dashboard grew 14 hand-typed spring pairs; they all · `SPRING, squashFor(), type SpringName, EASE, rise(), prefersReducedMotion(), TICK, springPoints(), pointAt()`
- **navigation.tsx** (132) — Phone navigation: where "back" goes, and how pages move. · `interface NavBack, NavBackProvider, useNavBack(), PUSH, NavPage()`
- **surface.tsx** (118) — Surface: where overlays portal to and which layout mode applies. · `type LayoutMode, Surface(), useLayoutMode(), usePortalTarget(), surfaceHeight(), useSurfaceHeight(), useKeyboardInset(), ShellProvider, useShell(), useWidthMode()`
- **tokens.ts** (103) — JS side of the tokens, for canvases, SVG and inline styles that cannot use · `color, GLOW, TAG_COLORS, SERIES, AMBIENT, type AmbientName, AMBIENT_POSE, SIGNALS, type Signal, PLACES, type Place, ACCENTS, type Accent, GLASS_LEVELS` +6
- **wallpaper.test.ts** (16)
- **wallpaper.ts** (63) — The wallpaper behind the window (R9): nine design renders from the Fluid Goo library (Blender, · `WALLPAPERS, type WallpaperId, wallpaperOf, wallpaper, useWallpaper, setWallpaper()`

## scripts/
- **android-dev.sh** (16) — Local relay (test sign-in, real FCM if the service account exists) and a throwaway daemon for
- **changelog.d.mts** (20) — Types for scripts/changelog.mjs (imported by apps/web/vite.config.ts). · `interface ChangelogGroup, interface ChangelogRelease, CHANGELOG, GROUPS, parseChangelog(), readChangelog(), findRelease(), releaseMarkdown(), cutRelease()`
- **changelog.mjs** (124) — CHANGELOG.md as data. Used by the web build (changelog.json + the /changelog page), the release · `CHANGELOG, GROUPS, parseChangelog(), readChangelog, findRelease, releaseMarkdown(), cutRelease()`
- **changelog.test.mjs** (51) — node --test scripts/changelog.test.mjs (part of `pnpm test`)
- **check-docs.mjs** (101) — Docs guard: keeps the agent-facing docs pointing at things that exist.
- **check-tokens.mjs** (52) — Design contract check: app code uses design tokens only (packages/ui/DESIGN-CONTRACT.md).
- **codemap.mjs** (120) — Generates docs/CODEMAP.md: one line per code file with its purpose (first doc comment) and its
- **daemon-smoke.mjs** (108) — End-to-end smoke test for neuralagentd over its local WebSocket.
- **e2e-remote.ts** (545) — End-to-end test of remote access: a local relay (test login), a daemon that signs in to it,
- **gen-protocol-index.mjs** (11) — Writes packages/protocol/src/gen/index.ts re-exporting every ts-rs generated type.
- **macos-permissions.sh** (154) — NeuralAgent and macOS permissions (TCC), from a terminal. See docs/notes/system-integration.md. · `pane_url(), json_get(), signature(), status(), check(), setup()`
- **release-collect.mjs** (64) — Release CI: picks one platform's build outputs, gives them stable names and writes the part of
- **release-publish.mjs** (59) — Release CI: uploads every collected file to the relay and then publishes the merged manifest.
- **set-version.mjs** (50) — Sets the release version everywhere it lives: the Cargo workspace (daemon, desktop app, relay;
- **site-og.mjs** (63) — Generates the four 1200x630 share cards (apps/web/public/og.png, og/download.png, og/changelog.png, og/app.pn…
- **site-posters.mjs** (188) — Posters of the live demo: still WebP images of the real app, shown on the landing page while the live demo lo…
- **stage-daemon.mjs** (19) — Copies the release daemon to where the Tauri bundle picks it up as a sidecar

## scripts/dev/
- **call-test.mjs** (148) — Synthetic call against the daemon: streams 16 kHz wavs as a microphone would (real time),
- **call-web.mjs** (193) — Call start timeline in a real browser: taps "Call Neural" N times and prints, per call, when
- **conn-repro.mts** (210) — Repro harness for the phone's "Reconnecting to the daemon…": local relay (test login) + throwaway
- **daemon.mjs** (128) — Talk to a test daemon from the command line (requests, sessions, Neural, usage).
- **env.mjs** (124) — A throwaway test environment for UI work: a test daemon (own NEURALAGENT_HOME) + the desktop
- **fake-cli.sh** (5) — Stand-in agent CLI for screenshots: ignores its args and gives a plain shell, so the daemon
- **fake-llm.mjs** (78) — Fake OpenAI-compatible streaming chat endpoint, so Neural answers without a real model.
- **install-local.sh** (44) — Installs a locally built NeuralAgent.app over /Applications and restarts app + daemon. · `pid()`
- **launch.mjs** (177) — Frame series of the launch sequence (a cold start) on each surface, to check that it is one
- **lib.mjs** (259) — Shared helpers for the dev/test tools in scripts/dev: repo paths, a safe test-daemon home, · `ROOT, DEV, sleep, DEFAULT_HOME, DEFAULT_VITE_PORT, realDataDir(), testHome(), daemonBin, relayBin, daemonInfo, readState, waitForFile(), connect(), redact` +13
- **montage.mjs** (12) — One labelled contact sheet from many screenshots (cheaper to review than many images).
- **neural-e2e.mjs** (202) — End-to-end check of Neural v2 against a test daemon and the scripted fake LLM (no model quota).
- **neural-smoke.mjs** (96) — Short smoke test of Neural v2 with a REAL model (costs a few cents). The test daemon must have
- **phone-usb.sh** (77) — The phone UI of a test instance on a real Android phone over USB, without the relay: the phone's · `say(), die(), json(), up(), start(), stop()`
- **prod.mjs** (40) — The desktop production build (dev.html entry) served with the app's own CSP header, so the
- **seed.mjs** (109) — Demo data for screenshots in a test daemon: four workspaces, stand-in Claude/Codex/Gemini · `SPINNER, seed()`
- **shot.mjs** (152) — Screenshot driver for the desktop UI (dev.html) against a test daemon, at standard sizes in
- **subagent-fixture.mjs** (153) — Fake Claude Code conversation with background work, for the subagent screens (D65): a main · `IDS, writeFixture(), live()`
- **test-app.sh** (198) — A second, real NeuralAgent next to the installed one: "NeuralAgent Test" (identifier · `die(), say(), json(), comm_of(), alive(), protected(), app_exe(), verify(), term(), app_pid(), cmd_build(), cmd_start(), cmd_stop(), show()` +1
- **web-push.mjs** (132) — Web Push in Chromium: the web remote (/app) against a local relay (test sign-in) + daemon, with
- **web-remote.mjs** (127) — The web remote (/app, also what the Android app loads) in a browser against a local relay
- **wv.mjs** (21) — Evaluate JS in the Android app's WebView over raw CDP and print the result + recent console.

## scripts/dev/macos/
- **build.sh** (14) — Builds the macOS input/window helpers into scripts/dev/macos/bin (git-ignored).
- **click.swift** (11) — Clicks at screen point x y (top-left origin), optionally moving there first for hover.
- **hold.swift** (16) — Holds Option+Space for N seconds (posts real key events, like a user would). · `key()`
- **holdf5.swift** (8) — Holds F5 for 2 s (the alternative dictation shortcut).
- **move.swift** (5) — Moves the mouse to screen point x y (hover tests).
- **sink.swift** (19) — A plain text window that takes focus, then writes what was typed into it to a file and quits.
- **winid.swift** (9) — Prints the window id(s) of an app by owner name, for `screencapture -x -o -l <id>`.

## scripts/dev/scenes/
- **alerts.mjs** (26) — Settings → Notifications: sound, notification, both or nothing for this device.
- **autopilot.mjs** (83) — Autopilot against a real test daemon: empty state, setup chat (no model key), Instructions,
- **browser.mjs** (58) — The browser pane (BrowserPane.tsx, Fluid Goo's BrowserFrame): an empty pane's "Preview", then a
- **call.mjs** (22) — Call Neural in the browser with a fake microphone and log the call states.
- **changes.mjs** (68) — The changes sheet (components/ChangesSheet.tsx): a workspace's git changes in the kit's
- **claude-images.mjs** (91) — Pictures in the Claude view: a Read of an image, an MCP screenshot, two reads folded into a
- **claude-kit.mjs** (104) — The Claude Code kit parts that follow what the CLI wrote, from a recorded-shape transcript (no · `scene()`
- **claude-live.mjs** (129) — The Claude chat against a REAL Claude CLI: what shows, and when, after a message is sent. · `scene()`
- **claude-pin.mjs** (153) — Does the Claude chat stay pinned to the bottom when you send? Against a REAL Claude CLI (see · `scene()`
- **claude-states.mjs** (671) — The Claude chat view in every live state, so a redesign can be judged with moving data. · `scene()`
- **claude-upload.mjs** (89) — A big chat attachment goes in pieces (feature `upload_pieces`): the chip fills with the · `scene()`
- **desk-lights.mjs** (70) — The macOS window buttons over the sidebar head (W10), checked without a real window.
- **desk-round.mjs** (343) — The desktop details of the 2026-12-10 audit (research-local/round-2026-12-10/audit.md), one step
- **files.mjs** (229) — Files explorer (components/files): a project's folder, code, Markdown, a big log, a picture and
- **fluid-claude.mjs** (137) — The Claude view with a bit of everything (stage 2 of the fluid design, D94): the owner's
- **home.mjs** (6) — The start page after load. Usage: node scripts/dev/shot.mjs home
- **nav.mjs** (71) — Navigation chrome: Settings (with Remote access and MCP servers inside; phones: the Settings
- **neural.mjs** (41) — Neural v2 (D61–D64): the conversation with proactive reports and an Allow / Deny card, the
- **pages.mjs** (60) — Tour of the main pages. Seed first (env.mjs up --seed [--llm]).
- **phone.mjs** (61) — Phone shell (components/phone): the four tabs, the pages the phone router pushes, an agent's
- **settings.mjs** (75) — Settings: the section list (desktop: the dialog with its list; phones: the Settings tab), search,
- **subagents.mjs** (130) — Subagents and background work in the Claude view (D65): cards in the transcript, the
- **system.mjs** (44) — Settings → System (D58-D60): permissions, the guided setup, autostart, long tasks and the service.
- **termtext.mjs** (66) — The terminal's text as plain text (TerminalText.tsx, a Fluid Goo Drawer): from a terminal pane's
- **toasts.mjs** (98) — Toasts (packages/ui overlays/Toast.tsx, styles/toasts.css): the one toast stack, where it sits on
- **tour.mjs** (351) — The welcome tour and "What's new" (components/tour, lib/tours.ts, lib/whatsNew.ts).
- **workspace-feel.mjs** (251) — What a still of the workspace cannot show (W4, W5, W7 of research-local/round-2026-12-10):
- **workspace-flow.mjs** (232) — The workspace, driven by hand: split, the launcher of an empty pane, zoom, a divider drag, swap
- **workspace-hosted.mjs** (82) — Panes whose content has its own toolbar (W8, W9): a preview (the address row is the pane's
- **workspace-wall.mjs** (186) — A wall of N panes (default 16) in a workspace of its own ("wall-N"), mixed chat and terminal · `makeWall(), openWorkspace(), frames()`
- **workspace.mjs** (65) — The workspace view: split panes (Gemini + Claude), the focused pane, a pane's Chat/Terminal
- **ws-menu.mjs** (55) — Desktop sidebar workspaces: the right-click menu, renaming in place, moving a workspace and the
- **zoom.mjs** (38) — Interface size (desktop): the setting in Settings → Appearance and the "120%" that shows while
