# CODEMAP – NeuralAgent

Generated 2026-12-26 by `node scripts/codemap.mjs` (983 files). Do not edit by hand; regenerate after adding,
renaming or deleting files. Per file: (lines) — purpose (first doc comment) · main types/functions/exports.
Look here first, then read only the files you need (Grep this file instead of reading it whole).

Generated, not listed: `packages/protocol/src/gen/` (117 files, from `crates/na-protocol` via `cargo test`).

## apps/android/
- **capacitor.config.ts** (21) — The app is the web remote served by the relay (`/app`), wrapped with native push, sign-in

## apps/android/android/app/src/debug/java/dev/neuralhub/neuralagent/
- **WidgetDebugReceiver.java** (44) — `class WidgetDebugReceiver, onReceive()`

## apps/android/android/app/src/main/java/dev/neuralhub/neuralagent/
- **AgentTile.java** (25) — `class AgentTile, onStartListening(), onClick()`
- **AgentWidget.java** (25) — `class AgentWidget`
- **CallAudio.java** (263) — `class CallAudio, onAudioDevicesAdded(), onAudioDevicesRemoved()`
- **CallService.java** (126) — `class CallService, onStartCommand(), onTaskRemoved(), onDestroy(), onBind()`
- **CallTile.java** (29) — `class CallTile, onStartListening(), onClick()`
- **MainActivity.java** (195) — `class MainActivity, onCreate(), onPageStarted(), onPageCommitVisible(), onNewIntent(), onDestroy(), onResume()`
- **NativePlugin.java** (373) — `class NativePlugin, load(), callResume(), callActive(), readClipboardImage(), shareFile(), copyText(), callRoute(), pushState(), openNotificationSettings(), pushToken(), screenCorner(), dropToken(), setStatus()` +4
- **NeedsYouWidget.java** (19) — `class NeedsYouWidget`
- **PushService.java** (121) — `class PushService, onMessageReceived(), onNewToken()`
- **Settled.java** (64) — `class Settled`
- **Status.java** (92) — `class Status`
- **StripWidget.java** (19) — `class StripWidget`
- **UsageWidget.java** (19) — `class UsageWidget`
- **WidgetData.java** (251) — `class WidgetData, class Agent, class Limit`
- **Widgets.java** (303) — `class Widgets, class Provider, onUpdate(), onAppWidgetOptionsChanged()`

## apps/android/android/app/src/test/java/dev/neuralhub/neuralagent/
- **SettledTest.java** (40) — `class SettledTest, goesOnceItIsNotTrueAnyMore(), staysWhileItIsTrueOrNotKnown(), anEndedAgentWaitsForNobodyButItsResultStays(), anOlderSummaryDoesNotTakeAFreshOneAway()`

## apps/desktop/
- **vite.config.ts** (23) — Tauri expects a fixed port and must see Rust-side errors in the terminal.

## apps/desktop/src/
- **dev-browser.tsx** (132) — Dev only: the desktop UI in a plain browser (UI tests, debugging). Not part of the build.
- **hud.tsx** (54)
- **main.tsx** (196)

## apps/desktop/src-tauri/
- **build.rs** (4)

## apps/desktop/src-tauri/src/
- **autostart.rs** (905) — Starting NeuralAgent without anyone at the computer (D60): Settings → System → "Start · `const LOGIN_LABEL, const BOOT_LABEL, const WINDOW_LABEL, enum ServiceStart, struct Autostart, enum Os, struct Ctx, enum Step, status(), plan(), refresh(), installable(), set(), login_host_installed()` +1
- **daemon.rs** (297) — Finds or starts `neuralagentd`. · `const APP_ID, const PROTOCOL, struct DaemonInfo, data_dir(), running_daemon(), ensure(), install_binary(), lean(), const NO_WINDOW, detach(), wait_gone(), stop(), keep_service_on_exit(), on_app_exit()` +1
- **dictations.rs** (140) — The last dictations, kept on this computer so a text is not lost when the app it was typed · `const KEEP, struct Dictation, struct Dictations`
- **duck.rs** (987) — Lowers other audio while the user talks to the computer (D73, `docs/notes/ducking.md`): while · `const DEFAULT_LEVEL, enum Reason, enum Route, struct Target, trait Backend, impl Backend for Box, struct Duck, struct Ducking, voice(), configure(), duck_call(), struct DuckApp, duck_apps(), duck_allow_apps()`
- **glass.rs** (71) — Apple's own Liquid Glass inside the page (`-apple-visual-effect`, macOS 26 and later), which · `wanted(), plugin()`
- **hud.rs** (98) — A small pill at the bottom of the screen while dictating or after "Hey Neural", so the user · `create(), update(), hud_call()`
- **lib.rs** (394) — `run_service(), run()`
- **main.rs** (11) — Prevents an extra console window on Windows in release builds.
- **mic.rs** (198) — Microphone capture: the default input device as 16 kHz mono f32 chunks. · `take_level(), meter(), struct Mic, probe(), impl Drop for Mic`
- **models.rs** (3) — Voice models moved to `na_voice::download` so the daemon can manage them for remote clients.
- **permissions.rs** (353) — Settings → System → Permissions (D58): what macOS lets NeuralAgent do, checked live without · `enum State, struct Permission, list(), pane(), request(), open(), repair(), lost_since_last_run()`
- **preview.js** (57) — Runs in every frame before its page (preview.rs); only the page of a preview pane has work here.
- **preview.rs** (12) — The preview pane's page (packages/app `BrowserPane.tsx`) is a frame of another origin: the app · `plugin()`
- **service.rs** (626) — `neuralagent --service [--mode app|login|boot]`: the host that keeps `neuralagentd` running · `const LOCK, const STOP, const RESTART, const RESUME, const HANDOVER, enum Mode, parse_mode(), installed_app(), running(), active_mode(), app_program(), start_from_app(), main()`
- **system.rs** (89) — Tauri commands for Settings → System (permissions, autostart) and the check after start that · `struct SystemStatus, system_status(), system_request(), system_open(), system_repair(), system_autostart(), self_check()`
- **test_instance.rs** (246) — A test app: a second NeuralAgent next to the installed one, to try a build with real agents · `const MARKER, decide(), init(), active(), name(), installed_data_dir(), check_home(), home(), check_start(), refuse(), write_marker(), may_signal(), may_stop()`
- **tray.rs** (168) — Menu bar / tray icon: shows how many agents need you, opens the window, and quits either just · `create(), update(), show_main()`
- **update.rs** (218) — App updates from agent.neuralhub.dev (Tauri updater, signed with the release key). Installing · `struct UpdateInfo, update_server(), update_check(), update_install()`
- **voice.rs** (559) — Voice on the desktop: hold a hotkey to dictate into any app, and the "Hey Neural" wake word. · `struct VoiceConfig, impl Default for VoiceConfig, enum Activity, struct VoiceStatus, struct Voice, impl Drop for WakeLoop, on_shortcut()`

## apps/desktop/src-tauri/src/duck/
- **linux.rs** (165) — Linux: each playing stream's own volume through `pactl` (PulseAudio, or PipeWire with · `struct Streams, impl Backend for Streams`
- **mac.rs** (355) — macOS: the system output volume (Core Audio, no permission needed) and the own volume of · `struct System, impl Backend for System, apps(), struct Players, impl Backend for Players`
- **win.rs** (148) — Windows: the own volume of every other app's audio session on the default output (WASAPI · `struct Sessions, impl Backend for Sessions`

## apps/desktop/src-tauri/src/eyes/
- **init.js** (40) — Eyes harness (src/eyes): runs before the page's own scripts, in a test instance only.
- **mac.rs** (657) — The AppKit and CoreGraphics side of the harness. Only the own process and its own window: the · `struct CGImage, struct CGEvent, struct Shooter, struct Shot, impl Drop for Shot, struct Thumb, enum Mouse, struct Scroll, struct Key, key_code(), struct Views, prepare(), eval()`
- **mod.rs** (223) — Eyes and hands for agents in the real window: screenshots, frame bursts, native input events · `const SOCKET, decide(), init(), enabled(), configure(), open(), dist(), store_id(), plugin(), parse_size(), start(), struct Target`
- **proto.rs** (331) — The commands of the socket: `{"cmd": "shot" | "film" | "mouse" | "scroll" | "key" | "text" | · `crop_of(), mods(), handle(), split(), film()`

## apps/web/
- **prerender.ts** (38) — The public pages are plain HTML: `<!--page:NAME-->` in an entry HTML is replaced by the markup of that page · `prerender()`
- **vite.config.ts** (96) — One version for everything: the Cargo workspace's (scripts/set-version.mjs).

## apps/web/public/
- **install.sh** (31) — Installs or updates NeuralAgent on macOS:

## apps/web/public/app/
- **sw.js** (86) — Web remote service worker: shows "an agent needs you" pushes and opens that agent on tap.

## apps/web/src/
- **changelog.tsx** (6) — Entry of /changelog/: the page is in the HTML (prerender.ts); React takes it over. Page: site/pages/changelog…
- **download.tsx** (6) — Entry of /download/: the page is in the HTML (prerender.ts); React takes it over. Page: site/pages/download/.
- **landing.ts** (9) — Entry of `/`. The page is in the HTML already (prerender.ts, site/landing/Landing.tsx).
- **plain.ts** (5) — Entry of the public pages that are only read: features, security, imprint, privacy, terms.
- **simple.tsx** (6) — Entry of 404.html: the page is in the HTML (prerender.ts); React takes it over. Page: site/pages/notfound/.

## apps/web/src/admin/
- **Activity.tsx** (53) — `Activity()`
- **ApiKeys.tsx** (128) — `ApiKeys()`
- **App.tsx** (112) — `Screen(), App()`
- **Dashboard.tsx** (158) — `type Tab, type Period, type Go, Dashboard()`
- **Diagnostics.tsx** (93) — `Diagnostics()`
- **Downloads.tsx** (49) — `Downloads()`
- **Overview.tsx** (81) — `Overview()`
- **Reports.tsx** (273) — `Reports()`
- **Requests.tsx** (45) — `Requests(), statusTag`
- **SignIn.tsx** (61) — `SignIn()`
- **Usage.tsx** (68) — `Usage()`
- **Users.tsx** (262) — `Devices(), Users()`
- **api.test.ts** (62) — Two admin tabs share one sign-in and renew it without the relay taking one of them for a thief.
- **api.ts** (366) — Typed client for the relay's JSON API (same origin). The access token lives in memory only; · `interface User, interface Device, type DayStats, interface Count, interface Installs, interface Stats, type ReportStatus, interface Report, interface ReportAnswer, interface ReportDetail, type KeyScope, interface ApiKey, interface AuditEntry, interface Session` +11
- **charts.tsx** (53) — Counter views on Fluid Goo's Charts and Settings rows. · `DayChart(), DayKeyChart(), CountList()`
- **countries.ts** (39) — Country helpers: flag emoji from a 2-letter code and a display name. · `flag(), countryName(), countryTag, countryLabel`
- **format.ts** (23) — `bytes(), ago(), date`
- **hooks.ts** (38) — `interface Polled, usePolled()`
- **main.tsx** (18) — Dev only (stripped from the build): `?mock` fills the screens with sample data, no relay needed.
- **ui.tsx** (116) — Small shared pieces of the admin screens, all built from Fluid Goo parts. · `fail, useAction(), useConfirm(), useNarrow(), ErrorBanner(), ListSkeleton(), StatSkeletons(), prefixed()`

## apps/web/src/admin/dev/
- **mock.ts** (122) — DEV ONLY: `/admin/?mock` answers the relay's JSON API with sample data so every screen can be looked at

## apps/web/src/demo/
- **acts.ts** (71) — What a script (the landing page, the poster script) can press in the app. Every target is found by a name the… · `act()`
- **api.ts** (339) — The control API of the live demo: what the landing page (and anything else on the site) can say · `type DemoScene, SCENES, SHOWN_SCENES, DEMO_VERSION, type DemoView, type DemoActor, type DemoSignal, interface DemoSummary, interface DemoWorld, interface WorldOptions, loadWorld, type SettingsSection, type DemoRoute, type DemoAppearance` +13
- **frame.tsx** (244) — A demo frame: the real NeuralAgent app (desktop layout at >= 900 px, phone layout below) running · `bootFrame()`
- **isolate.ts** (222) — Imported first by every demo entry. The demo runs the real app on a page of the real site, so this · `interface Isolation, memoryStorage(), seedFor(), isolate()`
- **main.tsx** (12) — Entry of /demo/. The isolation comes first: the demo shares the site's origin with the real web
- **stage.tsx** (386) — The full-screen /demo/ page: a slim bar, one line saying what this is, and one frame (window · `bootStage()`

## apps/web/src/demo/daemon/
- **ansi.ts** (128) — ANSI helpers for the fake terminals: colours, boxes and wrapping. The scripted output only uses · `RESET, BOLD, DIM, ITALIC, UNDERLINE, INVERSE, ERASE_LINE, HIDE_CURSOR, SHOW_CURSOR, SNAPSHOT_HEAD, fg, bg, rgb, bgRgb` +16
- **clock.ts** (253) — The world's clock: a priority queue of timers on a virtual timeline that can be paused, sped up · `interface ClockOptions, type Cancel, class Cancelled, interface Scope, makeScope(), interface Clock, makeClock()`
- **content.ts** (513) — The files on the simulated disk: three small, believable projects plus a few ordinary folders. · `type Files, HOME, CODE, BILLING, BILLING_WORKING, BILLING_UNTRACKED, SHOP, SHOP_WORKING, DOCS, DOCS_WORKING, HOME_FILES, interface ProjectSeed, PROJECTS`
- **diff.ts** (98) — Line diffs for the fake git: a classic LCS table (files in the demo are small), unified output · `interface DiffLine, interface Hunk, diffLines(), hunks(), counts(), unified()`
- **harness.ts** (73) — Test helper (not shipped: only the tests import it): a protocol client on a world's transport. · `interface Probe, open(), snapshotOf`
- **house.ts** (193) — The small world of the website's story and of /demo/: one website everybody understands (Jetty House, a house… · `HOUSE, TWIN, JOBS, inHouse, buildHouse(), houseReply()`
- **index.ts** (150) — The fake computer as the landing page and the demo frames see it: `createWorld()` builds the world · `createWorld()`
- **neural-brain.ts** (94) — What a visitor means when they write to Neural. Pure (text and the project names in, an intent · `type Mode, type NeuralIntent, engineOf(), projectOf(), taskOf(), matchNeural()`
- **neural.test.ts** (163) — What a visitor means when they write to Neural (pure), and Neural answering, starting and stopping agents,
- **neural.ts** (473) — Neural, the orchestrator: the conversation (streamed word by word), what it noticed, its notes, · `class Neural`
- **rng.ts** (49) — A small seeded random generator (mulberry32). Everything the fake daemon invents comes from here, · `interface Rng, hash(), makeRng()`
- **scenes.ts** (339) — Building a world: the disk and the projects, a believable past (an agent that finished in · `advanceUntil(), buildScene(), startDirector()`
- **seed.ts** (197) — The starting point of the world: the disk, workspaces, profiles, the CLI catalog, settings, · `catalog, profiles, settings, limits, seedDisk(), workspaces(), neuralHistory(), freshState()`
- **server.ts** (212) — One connection of the protocol, as the daemon sees it: handshake, subscription (snapshot + events), · `class ApiErr, interface CvAttach, class Conn`
- **shell.ts** (621) — A small zsh-like shell on the fake disk: line editing, history, tab completion, pipes and enough · `class Shell`
- **sim.ts** (313) — The simulated computer: one object that holds the protocol state, the virtual clock, the disk and · `HOST, DAEMON_VERSION, FEATURES, type Listener, class Sim`
- **term.ts** (94) — A terminal of the fake computer: what it has printed (bounded), what is attached to it, and who · `type Flow, class Term`
- **units.test.ts** (197) — The small parts: random numbers, the clock, the disk, the shell and the terminal stream.
- **vfs.ts** (231) — The simulated computer's disk: a flat map of absolute paths to text files (and a few binary ones), · `interface VFile, type GitStatus, interface Repo, dirname, basename, join, normalize(), class Vfs, mimeOf()`
- **world.test.ts** (265) — The fake daemon, end to end through its Transport: node --test --experimental-strip-types

## apps/web/src/demo/daemon/agents/
- **run.ts** (1109) — A scripted agent working: beats (say, read, edit, run …) are played with realistic pacing into the · `type Beat, interface SubAgent, interface Question, class Run, class Declined`
- **scripts.ts** (310) — What the simulated agents do: short, believable tasks on the three projects, written as beats. · `type TaskFn, testOutput(), RETRY_PROMPT, webhookRetries, runbookNote, idempotencyKeys, refundEdges, clampQuantity, cartTotals, docsNext, replyTo(), type TaskEntry, TASKS, registerTask()` +1
- **spawn.ts** (171) — Creating, restarting and closing sessions: the one place that knows how a session is made of a · `interface SpawnOpts, taskFor(), promptSession(), createSession(), stopSession(), closeSession(), restartSession()`
- **style.ts** (187) — How each agent CLI looks in the terminal: bullets, result gutters, diffs, permission boxes, the · `type EngineId, interface Style, setTone(), styleOf, num, sayText(), sayLines(), toolHeader(), resultLines(), diffLines(), plural, banner(), askBox(), inputBox()` +4

## apps/web/src/demo/daemon/claude/
- **claude.test.ts** (188) — The intent matcher (pure) and a Claude session answering what a visitor types, through the protocol.
- **cv.ts** (192) — The Claude view of one session: a transcript the app renders as chat (messages, blocks), the · `CLAUDE_MODEL, ATTACH, MODELS, COMMANDS, interface SubTranscript, class CvSession`
- **intent.ts** (97) — What a visitor means when they type into a demo agent. Pure: text in, an intent out, so it can be · `type Topic, type Recipe, type TestRecipe, type Intent, topicOf(), matchIntent()`
- **skills.ts** (716) — What a demo Claude does for what the visitor typed: each intent (intent.ts) becomes a short, · `claudeReply()`

## apps/web/src/demo/daemon/handlers/
- **files.ts** (261) — Folders, files and git as the app asks for them: the folder picker, the file browser, the changes · `fsRoots(), fsList(), fsMkdir(), fileList(), fileRead(), fileSave(), fileUpload(), fileSearch(), gitChanges(), gitDiff(), worktreeWork(), worktreeMerge(), worktreeDiscard(), workspaceAdd()`
- **index.ts** (394) — The request table of the fake daemon: every `Request` kind gets an answer. Reads are answered in · `handle()`
- **misc.ts** (359) — Everything that is not a terminal, a file or a conversation: settings, profiles, tool servers, · `settingsSet(), profileSave(), profileDelete(), catalogRefresh(), mcpSave(), mcpDelete(), mcpImport(), usageReport(), discordPreview(), remoteSignIn(), remoteSignOut(), remoteEnable(), remotePair(), remoteRevoke()` +12

## apps/web/src/remote/
- **Remote.tsx** (653) — `Remote()`
- **main.tsx** (11)
- **native.ts** (174) — Inside the Android app, which loads this page from the relay: FCM push, sign-in in a Custom · `plugin, REDIRECT, signIn, apkVersion, openOutside, onActive, clipboardImage, copyText, shareFile()`
- **push.ts** (184) — Web Push for the web remote: the service worker, the subscription the relay pushes to, and · `startWorker(), pushState(), enablePush(), disablePush(), syncPush(), takeLaunchRequest(), onOpenRequest(), doneOpening(), rememberNames(), setPushSilent(), getNotifyScope(), setNotifyScope()`
- **session.ts** (61) — The web remote's account and relay link, shared by every screen. One per tab. · `ios, native, deviceName, account, link, useLink(), lastHost, REDIRECT`
- **webUpdate.ts** (23) — The web remote (and the Android shell, which loads it from the relay) runs the build that was · `webUpdate`
- **widgets.test.ts** (74)
- **widgets.ts** (111) — Home-screen widgets (Android app): a compact snapshot of the agents, handed to the native side · `interface WidgetAgent, interface WidgetLimit, interface WidgetSnapshot, widgetSnapshot(), widgetCounts(), widgetSync()`
- **words.test.ts** (16)
- **words.ts** (15) — What the server says, in words for the person who reads them, and with what to do now. · `plain(), waitWords`

## apps/web/src/site/
- **client.ts** (38) — What every public page does in the browser, and all of it on the plain ones: counts the visit, names the visi… · `start()`
- **content.ts** (45) — Shared facts and links for the marketing pages. Only things the product really does · `SITE, MAIL, GITHUB, INSTALL_CMD, AGENTS, interface FooterColumn, FRAME_NAV, FRAME_FOOTER`
- **hydrate.tsx** (12) — For the pages React takes over. What client.ts writes into the page comes after that, or React would find oth… · `hydrate`
- **render.tsx** (25) — Page name → HTML (vite plugin prerender.ts). Runs in Node: nothing here may touch the window while it renders. · `render()`

## apps/web/src/site/content/
- **agents.ts** (42) — The 13 agent CLIs exactly as crates/na-daemon/src/catalog.rs names them (order, names, vendors, commands, ins… · `interface AgentInfo, AGENT_INFO, BYO`
- **faq.ts** (63) — FAQ data. The accordion AND the FAQPage JSON-LD (static, in features/index.html) come from this one array. Af… · `interface Faq, FAQ, plain`
- **security.ts** (56) — Security section copy and facts (site-audit.md Part B7, DECISIONS D28). Exact algorithms, honest limits. · `PLAIN, CIPHER_HEX, NONCE_HEX, group4, SEAL_STEPS, FACTS, LIMITS, LEAVES`
- **spec.ts** (74) — Everything the product does, in groups of plain lines (/features/). Facts only. Neural and History are shelve… · `interface SpecGroup, SPEC`
- **static.test.ts** (71) — Run: node --experimental-strip-types --test apps/web/src/site/content/static.test.ts
- **sync-static.ts** (50) — Keeps the FAQPage data in the head of /features/ (apps/web/features/index.html) in step with content/faq.ts. · `INDEX, faqJsonLd(), synced()`

## apps/web/src/site/frame/
- **Copy.tsx** (10) — A command to take along. The button works on every page (client.ts). · `CommandLine()`
- **Device.tsx** (75) — The two objects of the site: the app's window and an iPhone, drawn around pictures of the real app. Only the … · `interface Pic, Picture(), Window(), Phone()`
- **Mark.tsx** (20) — One source for the shape: the drawer of the logo system, the same the app and its icon use. · `FrameMark()`
- **SiteFrame.tsx** (53) — The frame of every public page: the header on the page's one left edge, the page, the footer. Plain markup, n… · `SiteFrame(), Actions()`

## apps/web/src/site/landing/
- **Landing.tsx** (118) — The start page: one afternoon, from noon to the blue hour. You hand out three jobs and go outside. You think … · `Landing()`
- **film.ts** (105) — The film of the first screen: one story, filmed twice (the window and the phone), played together. It starts … · `film()`
- **light.ts** (70) — The light of the afternoon: small moments, each once, when its picture is well in view, in time and never by … · `light()`

## apps/web/src/site/pages/changelog/
- **Changelog.tsx** (120) — /changelog/: every release in plain words, from CHANGELOG.md (virtual:changelog). The newest release is open … · `Changelog()`
- **Inline.tsx** (19) — `**bold**`, `` `code` `` and `[text](https://…)` inside an entry; everything else is plain text (never HTML). · `Inline()`
- **model.ts** (56) — The changelog as the page needs it: ids, anchors, titles. Data: `virtual:changelog` (CHANGELOG.md parsed at b… · `type Release, hasItems, released, next, list, latest, idOf, ids, count, fromHash(), interface GroupMeta, GROUP, groupMeta, autoTitle()`

## apps/web/src/site/pages/download/
- **Download.tsx** (253) — /download/: the visitor's own build first (version and date from /api/releases/latest), every other build, th… · `Download()`
- **SendToComputer.tsx** (48) — "Send to my computer" for phone visitors (they cannot install the desktop app): the share sheet with the down… · `SendToComputer()`
- **platforms.ts** (75) — The builds the release manifest can contain (`/api/releases/latest` → `downloads`, keys from · `interface Kind, KINDS, listKinds(), type MacArch, useMacArch(), primaryKind(), fileName(), WEB_REMOTE`

## apps/web/src/site/pages/features/
- **Features.tsx** (60) — /features/: everything the app does, in plain lines, and the questions people ask (content/faq.ts; the same s… · `Features()`

## apps/web/src/site/pages/legal/
- **Legal.tsx** (59) — /imprint/, /privacy/, /terms/: a calm, well-set document. The wording is in content.tsx and stays as it is. · `Legal()`
- **content.tsx** (128) — The legal texts. The wording is the legal text of the site: change it only when the owner asks. · `UPDATED, interface Section, interface Doc, DOCS, ORDER, slugOf`

## apps/web/src/site/pages/notfound/
- **NotFound.tsx** (77) — 404 on the frame, like every page. The closest known page is guessed; the footer has all the others. · `NotFound()`

## apps/web/src/site/pages/security/
- **Security.tsx** (148) — /security/: the sealed-in-transit walkthrough with every exact fact, the honest limits, what leaves your comp… · `Security()`

## apps/web/src/site/pages/shared/
- **PageHead.tsx** (22) — The head every page starts with, on the page's one left edge: a title, a line under it, what can be done here. · `PageHead(), Column()`

## apps/web/src/site/ui/
- **AgentMark.tsx** (8) — An agent CLI's real mark, drawn into the page's HTML when the site is built: the same shapes as in the app · `AgentMark()`
- **hit.ts** (51) — Cookieless visit counting (docs/notes/insights.md): one anonymous beacon per page view to the · `downloadKind(), countVisits()`
- **release.ts** (70) — The visitor's system and the latest release. No React in here: the plain pages use it as it is (client.ts); t… · `interface Latest, type Os, detectOs(), OS_LABEL, isMobileOs, type ReleaseStatus, interface ReleaseState, release(), interface Cta, cta(), shortDate()`
- **useRelease.ts** (14) — release.ts for the pages React runs. The first render is the one of the static HTML: an unknown system, no re… · `useRelease()`

## crates/na-crypto/src/
- **lib.rs** (170) — NeuralAgent E2E encryption v1. The TS twin lives in `packages/crypto`. · `enum Error, type Result, b64(), unb64(), fingerprint(), struct StaticKey, struct ClientHandshake, host_accept(), host_accept_with(), struct Session`

## crates/na-crypto/tests/
- **e2e.rs** (70)
- **vectors.rs** (60) — Cross-implementation vectors. Regenerate with NA_WRITE_VECTORS=1 (only when the spec changes).

## crates/na-daemon/src/
- **ask.rs** (112) — What an agent's permission question asks, in plain words: the `attention` line of a · `ask_text()`
- **audit.rs** (160) — Audit log: what phones, browsers and the orchestrator did on this computer. · `struct Audit`
- **awake.rs** (252) — Keeps the computer from sleeping while agents work (setting `keep_awake`), and for a while also · `struct Need, struct Awake`
- **call.rs** (759) — Voice calls with Neural. The client streams echo-cancelled microphone audio; everything · `const OUT_RATE, struct Engines, struct Calls, struct CallHandle, impl Drop for CallHandle, lang_of()`
- **catalog.rs** (366) — Known agent CLIs: how to find, install, start and resume them, and how we get their status. · `enum PromptMode, enum Hooks, struct Agent, const AGENTS, agent(), detect(), parse_version()`
- **claude_view.rs** (2978) — Claude view: reads the transcript of a Claude Code session (JSONL in `~/.claude/projects`) · `struct ClaudeView, struct Tail, struct Parsed, const EFFORTS, effort_from_output(), advisor_from_output(), settings_advisor(), detect_effort(), settings_effort(), parse_line(), parse_line_in(), detect_prompt(), detect_activity(), detect_mode()` +3
- **core.rs** (2265) — The daemon's state and everything that changes it. · `const NO_SESSION, const NO_WORKSPACE, now_ms(), err(), struct Core, struct Subscription, apply(), blocking(), test_core(), test_core_in(), test_core_with()`
- **cv_action.rs** (683) — Claude view: actions the phone asks for (`Request::CvAction`), done by typing the CLI's own · `put(), pause(), menu_now(), pick_keys(), typed_field()`
- **cv_ask.rs** (882) — One answer, one request (D104). What the CLI asks gets an identity here, and every key that could · `const UNREAD, const OPEN, const CHANGED, struct Asks, about(), dialog()`
- **cv_commands.rs** (369) — Claude view: the slash commands of Claude Code (table for CLI 2.1.316) plus the user's, · `builtin(), front_matter(), read_small(), collect_commands(), collect_skills(), collect_plugins()`
- **cv_image.rs** (290) — Images in a Claude transcript (a `Read` of a picture, pasted images, screenshots from MCP · `const MAX_SEND, images_in(), index_of(), image_ref(), image_url(), dims(), serve(), fit()`
- **cv_parse.rs** (510) — Claude view: the less common transcript shapes, kept out of `claude_view::parse_line`. · `between(), tool_meta(), agent_result_text(), task_kind(), task_notification(), enum ShellLine, shell_line(), split_pasted(), hook_attachment(), stop_hook_summary(), api_error(), refusal(), enum QueueOp, queue_op()` +4
- **cv_screen.rs** (454) — Claude view: more that is read off the CLI's screen. The busy spinner (Claude Code drops · `spinner(), busy_hint(), conversation_print(), checkbox(), wants_text(), detect_menu(), input_field(), agent_waits(), fingerprint(), whole_label(), classify()`
- **cv_tasks.rs** (1014) — Claude view: the background tasks of a conversation (subagents, background shells, monitors). · `valid_agent_id(), subagent_dir(), subagent_path(), const WAKEUP, struct Tasks, struct Step, last_step(), step_label()`
- **discord.rs** (1043) — Discord Rich Presence (Settings → Discord, D72). `discord_presence` is a privacy preset (Off, · `struct Extra, gather(), resolve(), presence(), card(), compact(), duration(), model_label(), streak(), preview(), struct Discord, impl Ipc for DiscordIpcClient`
- **drivers.rs** (117) — Who drove each agent's current turn (R24): the remote device (phone, browser) that last · `enum Drive, drive_of(), struct Drivers`
- **env.rs** (226) — The environment agents run in. · `const STRIP, struct LoginEnv, default_shell()`
- **files.rs** (1192) — Files explorer (D67): list a folder, read a file in pieces, save a text file, upload into a · `const MAX_CHUNK, const DEFAULT_CHUNK, const MAX_SAVE, const MAX_UPLOAD, const MIN_FREE, struct Root, roots(), handle(), resolve(), list(), mime_of(), looks_text(), read(), save()` +8
- **fsbrowse.rs** (182) — Read-only folder browsing for picking workspaces (also from the phone). · `expand(), expand_lexical(), list(), roots(), mkdir()`
- **git.rs** (295) — Git through the `git` CLI: a summary per workspace, the changed files and their diff, and one · `const WORKTREE_DIR, git(), git_or_output(), is_repo(), summary(), parse_summary(), changes(), diff(), worktree_create(), uncommitted(), identity()`
- **glance.rs** (193) — Widget glance: a tiny summary of the agents for the phone's home-screen widgets while the app · `const MIN_GAP, const TICK, touches(), compose(), enum Poll, struct Throttle, poll()`
- **history.rs** (326) — Search over past agent conversations on this computer, so they can be resumed: Claude Code · `struct History`
- **hooks.rs** (130) — Agent hooks: `neuralagentd hook <event>` runs inside the agent's process tree and forwards · `client_main(), statusline_main(), subagent_statusline_main(), receive()`
- **host.rs** (274) — The host as seen from remote devices (D42): voice models and update checks live in the · `struct Host`
- **keeps.rs** (381) — Tests: the service never loses what belongs to the person, and says so when something went wrong.
- **layout.rs** (229) — Split-tree helpers. Clients edit layouts freely (drag, resize, close); the daemon only needs · `const MAX_PANES, new_id(), new_tab(), default_layout(), count_panes(), place_session(), clear_session(), sessions_in()`
- **limits.rs** (98) — How many files and connections the service may have open. · `const WANT, raise(), original()`
- **llm.rs** (366) — Chat with tool calls against the user's own model provider (BYOK): NeuralHub and other · `enum Msg, struct Call, struct Tool, struct Turn, struct Llm, impl Default for Llm, default_url(), needs_key(), struct Ask`
- **main.rs** (258) — neuralagentd — the NeuralAgent host daemon. · `tls_init()`
- **mcp.rs** (294) — MCP servers managed in one place and handed to every agent at launch. · `type Secrets, secrets_path(), load_secrets(), secrets_to_change(), save_secrets(), valid_id(), struct Extra, for_engine(), import()`
- **net_guard.rs** (50) — No test talks to anything but this computer: `cargo test` starts every test program under
- **neuralcore.rs** (197) — Optional connection to the user's NeuralCore (docs/notes/neuralcore.md). · `struct Config, features()`
- **orch.rs** (763) — Neural, the orchestrator: a conversation with the user's own model that starts, prompts, · `struct Orch, type Speech, enum Trigger, me(), last_part(), system_prompt(), trim()`
- **paths.rs** (85) — Where the daemon keeps its files. · `const APP_ID, struct Paths, struct DaemonInfo, write_private()`
- **permissions.rs** (441) — macOS privacy (TCC) from the service's side (D58). · `const NEEDS_FDA, struct Guards, guarded_root(), struct Gate, check(), full_disk_access()`
- **policy.rs** (130) — What a client may do without asking. · `check()`
- **preview.rs** (92) — Finds the address a dev server prints ("Local: http://localhost:5173/") in terminal output, · `find_url()`
- **profiles.rs** (168) — Built-in launch profiles and how a profile becomes a command line. · `const INSTALL_PREFIX, builtin(), install_profile(), struct Launch, launch(), const CLAUDE_EVENTS, claude_settings()`
- **pty.rs** (759) — One process in a pseudo terminal, mirrored by a headless VT emulator. · `struct Chunk, struct Spawn, enum Foreground, struct Keys, enum PtyNote, struct Pty`
- **reflow.rs** (576) — Changing the width of the mirrored screen without losing text. · `scrollback(), enum Redraws, struct Cut, history(), resize()`
- **remote.rs** (998) — Remote access: sign-in with the relay, the connection to it, and phones/browsers of the same · `const DEFAULT_RELAY, struct Remote, save_again(), start(), relay_url(), access_token(), http(), handle(), struct Callback, callback(), impl Drop for Sess`
- **running.rs** (854) — What runs in the user's sessions: in a terminal the command in front, jobs in the background and · `struct Proc, struct Job, starting(), struct Seen, terminal(), agent(), struct Running, processes()`
- **saved.rs** (341) — What the service keeps for the person on disk, and what happens when that goes wrong (D128). · `state(), copy(), keys(), to_change(), struct Saving, path()`
- **secrets.rs** (108) — Keys the user typed in (LLM providers). Windows release builds keep them in the Credential
- **server.rs** (1076) — Local WebSocket server (127.0.0.1 only, token + Origin check). · `random_token(), ct_eq(), struct App, router(), run_client(), run_channel(), struct Conn, not_understood_res(), not_understood()`
- **service.rs** (194) — The service's side of the host that keeps it running (D59). · `const RESTART, const RESUME, const HANDOVER, static SHUTDOWN, init(), host_mode(), booted_at(), before_login(), system(), restart(), watch_handover()`
- **speech.rs** (64) — Process-wide speech memory rules (D74, D75). · `const MALLOC_ENV, forget_malloc_env(), parakeet()`
- **ssh.rs** (397) — Workspaces on other computers over SSH (D87). The system `ssh` does everything, so · `quote(), validate(), list(), parse_listing(), roots(), mkdir(), resolve(), git_summary(), launch(), known_hosts(), parse_config()`
- **status_watch.rs** (753) — Keeps a Claude session's status honest against what its screen shows. · `const CALM, const ANSWERED, const SPIN, const SETTLE, const SUBAGENT_QUIET, struct Look, struct Shown, struct Watch, correct(), struct Ask, enum AskStep, ask_step(), is_ask_notification(), struct ShellWork`
- **telemetry.rs** (410) — Anonymous usage stats and problem reports (Settings → Privacy, docs/notes/insights.md). · `struct Telemetry, enabled(), os_version(), os_label(), ping_body(), start(), redact(), diagnostics(), send_report(), reports_mine()`
- **trees.rs** (1190) — The end of an agent's own folder: what is in it and nowhere else, merging it into the branch it · `struct Conflict, struct Tree, branch_of(), note(), made_here(), fork(), inspect(), nothing_lost(), merge(), discard(), remove_if_empty(), loss_words(), last_used(), size()`
- **usage.rs** (805) — Token use and cost from the CLIs' own transcripts, so it covers every conversation on this · `struct Price, price(), struct Roots, struct Usage, claude_limits(), since_day(), today()`
- **waiting.rs** (248) — "Needs your input" for the phones, through the relay: every question gets there once. · `struct Told, struct OnTheWay, struct Send, notice()`

## crates/na-daemon/src/cv_ask/
- **tests.rs** (554)

## crates/na-daemon/src/neural/
- **guard.rs** (457) — What Neural may do on its own, and what needs the user's OK (docs/notes/neural-v2.md → Safety). · `destructive(), destructive_command(), safe_command(), safe_permission(), is_no(), plain_yes()`
- **history.rs** (151) — The conversation as the model sees it: only user ↔ Neural. What Neural did in a turn is one · `const COMPACT_AT, const KEEP_VERBATIM, build(), compaction(), compaction_prompt()`
- **mod.rs** (437) — Neural v2 (D61–D64, docs/notes/neural-v2.md): the state Neural keeps besides the conversation · `mod guard, mod history, mod observe, mod pulse, mod tasks, mod tools, mod world, struct Runtime, const TASK_WAKES, load(), watch()`
- **observe.rs** (210) — Observations: what Neural noticed about agents, kept apart from the conversation. Coalescing, · `const KEEP, const STUCK_MS, push(), label(), workspace_name(), describe_prompt(), agent_text(), clip(), struct Stuck`
- **pulse.rs** (129) — When Neural speaks on its own: which observations wake it, batching and throttling. · `const BATCH_MS, const GAP_MS, const PER_HOUR, wakes(), struct Pulse`
- **tasks.rs** (127) — Neural's tasks: linking agents and status changes on agent events. Pure. · `next_id(), create(), of_agent(), get_mut(), link(), on_agent(), interrupted()`
- **tools.rs** (640) — Neural's tools: what the model can do, and the guarded code that does it. Requests go · `struct Outcome, list(), tail()`
- **world.rs** (326) — The world state: a compact picture of everything Neural should know, rendered fresh for every · `struct Ctx, short(), render()`

## crates/na-protocol/src/
- **claude.rs** (905) — Claude view: the structured conversation of a Claude Code session, read from its transcript · `enum CvRole, enum CvBlock, struct CvToolMeta, struct CvHunk, struct CvTask, struct CvTodo, struct CvPr, struct CvWorktree, struct CvQueued, struct CvImage, struct CvImageData, struct CvMessage, struct CvMeta, struct CvOption` +14
- **lib.rs** (2114) — Wire types shared by every NeuralAgent component. · `const PROTOCOL_VERSION, const DAEMON_FEATURES, const ARCHIVED, archived(), daemon_features(), type Id, type Millis, enum ClientMsg, enum ServerMsg, enum CallEvent, enum CallState, struct ClientInfo, enum ClientKind, struct HostInfo` +75
- **neural.rs** (182) — Neural's own working state (D61–D64, docs/notes/neural-v2.md): the tasks it follows up, · `struct NeuralState, enum NeuralMode, struct NeuralTask, enum NeuralTaskStatus, struct NeuralNote, struct NeuralObs, enum ObsKind, struct NeuralPending`
- **neuralcore.rs** (35) — The optional NeuralCore connection (docs/notes/neuralcore.md). A request carries one question for · `enum CoreOp`

## crates/na-relay/src/
- **admin.rs** (206) — Admin API (`/api/admin`): accounts whose email is in `ADMIN_EMAILS`. · `router(), struct Admin`
- **apikeys.rs** (250) — Scoped admin API keys and answers to problem reports (D91). · `const SCHEMA, const SCOPES, struct ApiKeyRow, struct Answer, struct Reporter, struct Scoped, struct NewKey, list_keys(), create_key(), revoke_key(), struct ReplyBody, reply(), mine()`
- **auth.rs** (686) — Sign-in (Google OIDC / GitHub OAuth, both with state + PKCE), one-time code exchange, rotating · `config(), struct StartQuery, start(), struct CallbackQuery, callback(), struct NewDevice, struct Tokens, struct Exchange, exchange(), struct RefreshBody, refresh(), logout(), me(), struct DeviceUpdate` +11
- **config.rs** (147) — Configuration from the environment (the env file on the server; never in the repository). · `struct Provider, struct Oidc, struct Smtp, struct Config`
- **db.rs** (612) — SQLite storage: accounts, provider identities, devices and anonymous stats. · `const MAX_DEVICES, enum Status, struct User, struct Device, struct Identity, enum Refresh, struct Added, struct Db`
- **geo.rs** (118) — Country of a request, for the admin statistics. Only the two-letter country code is ever · `struct Geo, const UNKNOWN, valid()`
- **glance.rs** (107) — Widget glances: a computer's tiny summary of its agents, forwarded to the account's Android · `struct Glance, allow(), forward()`
- **hub.rs** (378) — WebSocket hub: routes opaque end-to-end envelopes between online devices of the same account, · `const REPLACED, struct Hub, upgrade()`
- **insights.rs** (362) — Storage for what the admin area shows beyond accounts: anonymous installs (usage pings), · `const SCHEMA, struct Ping, struct NewReport, struct ReportRow, struct AuditRow, const REPORT_STATUSES`
- **lib.rs** (281) — NeuralAgent relay: Google/GitHub sign-in with admin approval, devices, QR pairing, admin · `mod admin, mod apikeys, mod auth, mod config, mod db, mod geo, mod glance, mod hub, mod insights, mod mail, mod push, mod releases, mod telemetry, mod util` +15
- **mail.rs** (109) — Notification mails over SMTP (Brevo). Without SMTP settings mails are only recorded. · `struct Mailer`
- **main.rs** (33) — `neuralagent-relay health`: exit 0 if the local relay answers (container health check).
- **push.rs** (501) — Push to phones and browsers when an agent needs attention: FCM (Android app) and Web Push · `enum Target, struct Push, enum Scope, enum Origin, wants(), struct Notice, encrypt()`
- **releases.rs** (404) — Releases: CI uploads the builds of a version, then publishes its manifest. The relay answers · `struct Manifest, struct Update, router(), downloads(), valid_version(), compare(), prune()`
- **telemetry.rs** (210) — Public endpoints that feed the admin area (docs/notes/insights.md): · `struct Visitor, clean(), struct PingBody, ping(), struct ReportBody, report(), struct HitBody, hit()`
- **tests.rs** (505) — Whole account flow against a real server on a local port, with the test sign-in:
- **util.rs** (134) — Small helpers: time, random tokens, hashing, short-lived in-memory maps, HTTP errors. · `now(), day(), b64u(), unb64u(), token(), hash(), s256(), ct_eq(), struct Ttl, impl Default for Ttl, struct ApiError, type ApiResult, impl From for ApiError, impl IntoResponse for ApiError`
- **web.rs** (122) — Static web pages: landing (`/`), web remote (`/app`), admin (`/admin`), changelog, brand assets. · `router()`

## crates/na-voice/examples/
- **stt_bench.rs** (69) — STT benchmark: word error rate, real-time factor and latency per model on a corpus.
- **tts_bench.rs** (88) — Text-to-speech benchmark: speed, time to first audio, and intelligibility (the speech is
- **wake_gate.rs** (176) — Does the wake word's gate (gate.rs) miss a word that was heard without it, and what does it save?
- **wake_vad.rs** (107) — Checks the wake word and the VAD against a corpus (see `stt_bench`).

## crates/na-voice/src/
- **download.rs** (209) — Voice models: what exists, what is installed, and a checked download into `<data>/models`. · `struct Spec, const PARAKEET, const WAKE, const VAD, const SUPERTONIC, const SPECS, struct ModelStatus, spec(), path(), download()`
- **gate.rs** (148) — Lets speech through and holds silence back, so the wake word's networks rest in a quiet room. · `struct Gate, impl Default for Gate`
- **lib.rs** (24) — Local speech for NeuralAgent, on top of sherpa-onnx (CPU, int8 models). · `mod download, mod gate, mod stt, mod text, mod tts, mod vad, mod wake, const SAMPLE_RATE, mod models`
- **stt.rs** (171) — Speech to text: offline models transcribe a finished utterance, streaming models also give · `enum SttKind, struct SttModel, file(), tokens(), enum Engine, struct Stt, struct Live`
- **text.rs** (107) — Text helpers: normalisation for comparisons and word error rate. · `normalize(), wer(), strip_wake(), unfinished()`
- **tts.rs** (136) — Local text to speech (sherpa-onnx): Supertonic (multilingual) and Pocket TTS (English, cloned voice). · `enum TtsKind, struct TtsModel, struct Speech, struct Tts`
- **vad.rs** (69) — Voice activity detection (Silero): cuts microphone audio into utterances. · `struct Segment, struct Vad`
- **wake.rs** (266) — Wake word ("Hey Neural") with a small streaming keyword spotter (zipformer, ~3 MB). · `const HEY_NEURAL, struct WakeConfig, impl Default for WakeConfig, struct Wake, learn(), loose_match()`

## deploy/relay/
- **geoip.sh** (20) — Monthly: fetch the free DB-IP "IP to Country Lite" table (CC BY 4.0, https://db-ip.com) into the
- **update.sh** (25) — Pull deployment (systemd timer): fetch a newer relay image, restart, keep it only if healthy,

## docs/brand/
- **build-web-icons.mjs** (133) — Regenerates every web / PWA / Discord icon from one master geometry (OG cards: scripts/site-pictures.mjs).

## packages/app/src/
- **App.tsx** (312) — `App()`
- **hud.ts** (7) — Entry for the desktop listening pill (apps/desktop/src/hud.tsx): only what the pill needs, without · `VoiceHud, DesignRoot`
- **index.ts** (20) — `App, DesignRoot, Surface, DaemonProvider, useClient, useDaemon, usePlatform, useUi, VoiceHud, HostUpdateWatcher, bindCallAudio, serviceSwitch, storedZoom, useTheme` +8

## packages/app/src/components/
- **AccountRow.tsx** (36) — The person at the foot of the desktop sidebar: portrait (Google/GitHub photo when the relay · `AccountRow()`
- **AddWorkspace.tsx** (398) — "Add workspace": a library Dialog that opens on the folders of this computer. That is what nearly · `sshLabel, sameHost, parseHost(), addWorkspaceFlow(), changeFolderFlow(), AddWorkspaceSheet()`
- **AgentCatalog.tsx** (33) — "Install agents…" from anywhere (`useCatalogSheet().setOpen(true)`) opens Settings → Agents · `AgentCatalog()`
- **AgentLogo.tsx** (57) — The mark of the CLI behind an agent profile, for every agent of the catalog, and a terminal symbol for · `interface AgentLogoProps, AgentLogo()`
- **AgentsDashboard.tsx** (187) — Desktop: the Agents page, the app's start page. It answers one question: who wants me, what are · `AgentsDashboard()`
- **BrowserPane.tsx** (300) — A page next to the agents, usually the dev server of the app an agent is building: the address row · `BrowserPane()`
- **CallAudioToggle.tsx** (26) — Earpiece / speaker switch among the call controls. Hidden where the browser cannot choose. · `CallAudioToggle()`
- **CallScreen.tsx** (68) — The in-call surface for Neural: orb, running time, what was heard and said, mute / speaker / end. · `CallScreen()`
- **ChangesSheet.tsx** (249) — What changed in a workspace, or in one agent's worktree (with merge / discard for the latter). · `showFileChange(), ChangesSheet()`
- **CoreDialog.tsx** (137) — "Ask NeuralCore": the optional link to the user's own NeuralCore (docs/notes/neuralcore.md). · `openCoreDialog, useCoreAvailable, hitsOf(), CoreDialog()`
- **Dialog.tsx** (9) — The library's dialog; when it goes and nobody has the keyboard, the pane in front takes it. · `Dialog()`
- **EmptyPane.tsx** (115) — An empty pane is a launcher: the installed agents as one list (workspace/AgentRows.tsx), and a tap · `useAgentChoices(), useNoAgent(), installer, useLastAgent, EmptyPane()`
- **EngineTile.tsx** (58) — `QuietTile(), EngineTile(), tileGlyph`
- **HistoryPage.tsx** (138) — The workspace whose folder holds `cwd` (the deepest one). · `HistoryPage()`
- **HostWatcher.tsx** (68) — `HostUpdateWatcher()`
- **KeyBar.tsx** (292) — `KeyBar()`
- **LaunchScreen.tsx** (69) — The app's side of the launch screen (lib/launch.ts): it lifts the moment the daemon state is · `LaunchScreen(), LaunchNote()`
- **NeuralPage.tsx** (525) — `NeuralPage(), useOpenSession`
- **Pane.tsx** (507) — One pane of the workspace wall: an agent's chat or terminal, a preview, the files, or the · `interface PaneProps, Pane`
- **PaneTree.tsx** (309) — The wall of one tab: its panes and the dividers between them (lib/layout.ts holds the split tree, · `interface TreeCtx, PaneTree()`
- **ReleaseNotes.tsx** (74) — Release notes from CHANGELOG.md (lib/changelog.ts) on Fluid Goo's `Changelog`: "What's new" after · `CHANGELOG_URL, toReleases(), ReleaseNotes()`
- **SettingsPage.tsx** (417) — Settings (D96), built from Fluid Goo's Settings parts. One list of sections · `SettingsPage(), PhoneSettingsRoot(), PhoneSettingsSection(), openSection, SettingsDialog()`
- **SwitchDialog.tsx** (51) — "Finish the update": the app is new, its background service is still the old one because agents · `interface SwitchActions, useSwitchService()`
- **TerminalText.tsx** (97) — The terminal's text as plain, selectable text: phones cannot select in xterm's canvas, so this · `showTerminalText, onShowTerminalText(), TerminalTextSheet()`
- **TerminalView.tsx** (530) — One xterm.js view of a daemon session. The daemon holds the real terminal; this view attaches · `isAppShortcut(), TerminalView()`
- **UpdateBadge.tsx** (85) — The running version, which becomes the Update action when a new one is out (lib/updates.ts). · `UpdateBadge()`
- **UpdateDialog.tsx** (107) — "Version X is ready": what changed since this version, Install now / Later (desktop) or Reload · `UpdateDialog()`
- **UsagePage.tsx** (342) — Usage answers three questions in this order: how much of my plan is left, when does it come back, · `UsagePage()`
- **VoiceHud.tsx** (95) — `type VoiceLevelSource, VoiceHud()`
- **WorkspaceView.tsx** (311) — The workspace (D96, the heart of the desktop app): its bar in the window toolbar (tabs and the · `WorkspaceView`
- **ZoomControl.tsx** (96) — Desktop interface size: applies the chosen size to the window's web view and handles the zoom · `ZoomControl()`

## packages/app/src/components/agents/
- **AgentList.tsx** (157) — Agents in sections ("Needs you", "Working", …), the phone's inbox and project pages and the · `interface AgentSection, AgentList()`
- **StartRows.tsx** (76) — "Start an agent", one tap, under a list of agents. In a project the rows are the installed · `StartRows()`
- **board.test.ts** (75)
- **board.ts** (71) — The desktop's Agents page: the phone's inbox (lib/inbox.ts) laid out for a big screen. Same · `interface Board, boardOf(), interface ProjectChoice, projectsOf(), shownProject, fold(), holdPlaces`
- **rows.tsx** (289) — One agent as a row, the same on the phone and on the desktop's Agents page (AgentList.tsx): the · `interface AgentRowProps, AgentRow()`
- **said.test.ts** (40)
- **said.ts** (40) — What an agent's row says under its title (agents/rows.tsx, the phone's agent screen). Pure, so · `saidLine(), workingLine(), liveWords()`
- **settle.ts** (62) — A list of agents takes its new form in one move: an answered row leaves "Needs you", the rows · `useSettle()`
- **start.test.ts** (35)
- **start.ts** (53) — One tap to start an agent (NewAgentMenu.tsx, StartRows.tsx): what was used last comes first. · `interface Last, readLast(), writeLast(), lastFirst(), agentFor(), recentProjects()`
- **useStartAgent.ts** (34) — Starts an agent in a project (in its own worktree when that is chosen) and remembers both. · `useStartAgent()`

## packages/app/src/components/ask/
- **AskExtra.tsx** (47) — What a yes would also allow ("Always allow rm commands in /work/app", "Auto-accept edits"): check marks in · `interface Extra, AskExtra()`
- **AskRoom.tsx** (30) — What stands beside the answers where a request is not all on the screen: the way to all of it, and back. · `AskRoom()`
- **Exact.tsx** (44) — A command, a path or an address in full, with what a screen would hide made visible (`exactText.ts`). · `Exact(), ExactInput()`
- **arming.test.ts** (67)
- **arming.ts** (51) — When a card that asks may be answered. A yes counts only as a fresh act on a card that has stood · `READ_MS, CALM_MS, MOVE_MS, PUSH_MS, BEAT_MS, interface Arming, arming, armedAt, press()`
- **exactText.test.ts** (82)
- **exactText.ts** (150) — The text of a request as it is, with everything visible that a screen would hide: runs of blank · `type Piece, codeOf, exact(), gapWords, plainExact, hides, openLinks`
- **identity.test.ts** (29)
- **identity.ts** (40) — Which request a card stands for. A daemon with `ask_guard` says so itself (`CvPrompt.id` covers · `digest(), interface AskIdentity, identityOf()`
- **look.ts** (203) — What of a card can be read at this moment, measured and not assumed: every line of its text · `interface Look, readable, ACTIONS, look()`
- **useAskGuard.ts** (618) — One guard around every card that answers an agent: the chat's card, the row on the Agents page, · `isMac, type Room, interface GuardHandle, interface GuardOptions, interface GuardProps, interface AskGuard, useAskGuard()`

## packages/app/src/components/claude/
- **ChatScroll.tsx** (345) — Where a conversation scrolls (main chat or a subagent's). · `interface ChatScrollHandle, interface ChatScrollProps, classicBars(), ChatScroll`
- **ClaudeView.tsx** (480) — The Claude chat over the real CLI, built from the Fluid Goo Claude Code kit: the conversation · `interface ClaudeViewProps, ClaudeView()`
- **Composer.tsx** (684) — The chat's composer: the library's `ClaudeCodeComposer`, wired to the CLI. One glass with the · `interface ComposerProps, Composer`
- **Gate.tsx** (607) — What the CLI asks right now, as ONE Gate for the composer's `gate` slot: a permission, a · `interface GateInput, interface Gate, useGate(), RequestBody()`
- **Images.tsx** (596) — Pictures in the conversation, like Claude Code desktop shows them: a rounded thumbnail under · `ImageSidContext, ImageAgentContext, interface Pic, GalleryContext, Thumb(), NoImage(), Pictures, Viewer()`
- **Markdown.tsx** (68) — Markdown as the library sets it (`Markdown` from Fluid Goo: headings, lists, task lists, · `useExternalLinks(), useLinked(), Markdown, copyText, plainText()`
- **Notices.tsx** (94) — The transcript's system lines as the library's `TranscriptNotice`: compaction, hooks, errors, · `BlockNote(), SystemEntry`
- **RunNote.tsx** (73) — What Claude does right now, beside the button that stops it: one phrase and one clock in the · `RunContext, RunNote`
- **Steps.tsx** (233) — The steps between two texts as the library's tool rows: one calm line per call (`ToolStep`: · `PermissionReceiptLine(), ToolRow, StepRun, EditRows()`
- **SubagentView.tsx** (123) — A subagent's own transcript, laid over the conversation: a bar ("‹ Conversation / Explore · `taskOfRef(), SubagentView()`
- **Subagents.tsx** (88) — Subagents in the transcript: the library's `SubagentCard` per Agent call (type, task, live · `interface AgentRef, TasksContext, AgentCards()`
- **Transcript.tsx** (473) — The conversation as the library's agent transcript: one document that reads top to bottom. · `time, useEntries(), interface Activity, Transcript`
- **actions.ts** (217) — Things the Claude view does to the CLI by typing keys into its terminal: answer menus, · `interface Keys, guarded, pressKey(), serverActions, act(), sendPrompt, runKeys(), STOP_AGENTS, interrupt, shellSteps(), memoryPrompt, inputMode(), type Armed, typedMode()` +13
- **anchor.ts** (51) — For a scroller that is not ours (the phone shell's; a pane has `readingPlace.ts`): keeps the reader's · `interface Anchor, LINES, holdLine(), moved()`
- **asks.ts** (429) — What the CLI's menu on screen means for the Gate (the composer's glass): a permission with · `interface Permission, interface AlwaysRow, alwaysRow(), asPermission(), parseTitle(), interface RequestView, interface PermissionView, fitsPlan(), believed(), fitsScreen(), askTitle(), requestView(), permissionView(), type PlanChoice` +11
- **bounded.ts** (131) — How much of a conversation the client keeps (pure; tested in `lib/cvBounded.test.ts`). · `MAX_MESSAGES, KEEP_MESSAGES, interface PastEdit, interface Past, NO_PAST, editOf(), interface Floors, trim(), untrim(), isPast(), updatePast(), withPrompt()`
- **commands.ts** (379) — The command palette's catalogue: every Claude Code slash command (CLI 2.1.316, see · `type CommandKind, interface Command, GROUPS, CATALOGUE, catalogued, mergeCommands(), scoreCommand(), searchCommands(), interface Section, paletteSections(), commandLine(), opensDialog(), pushRecent(), loadRecent()` +1
- **composerData.ts** (274) — What the Claude Code composer of the library is fed with, mapped from our data: the command · `interface CommandOption, MORE_GROUP, argumentHint(), commandOptions(), findCommand, kitControl(), shownModes(), interface ModelRow, modelValue, modelRows(), effortRows, interface ContextData, contextData(), interface UsageData` +7
- **conversationStore.ts** (168) — One live conversation, outside React: it follows the daemon as long as a chat is mounted, keeps · `interface Live, NOTHING, class LiveConversation, conversationOf()`
- **cwd.ts** (18) — What every part of one chat view shares: the session's folder and how much room there is. · `CwdContext, ShowPlaceContext, useRel(), NarrowContext, useNarrow`
- **dictationAgain.test.ts** (27)
- **draftStore.test.ts** (46)
- **draftStore.ts** (111) — The words that are not Claude's yet, per session, kept on this device over a reload: the draft, · `interface Held, interface KeptChip, interface Draft, readDraft(), writeDraft(), forgetOld(), SEEN_WITHIN, TURN_UP, settleHeld(), joinDraft`
- **entries.ts** (383) — Messages → what the transcript shows (A3 §2.4, pure; tested in `lib/cvEntries.test.ts`). · `type Step, type Piece, interface Turn, type Entry, interface EntryCache, entryCache, textOf, isStopNote, wasStopped(), isResultOnly(), NOTICE_KINDS, toEntries(), usesOf(), startsPiece()` +9
- **files.ts** (169) — Getting images from paste, drop, camera and clipboard buttons to the host's upload folder. · `MAX_SEND, MAX_PIECES, UPLOAD_PIECES, typeOf, isImage, filesOf(), pastedImages(), readClipboardFiles(), shrink(), uploadFile(), pathToken`
- **fresh.ts** (21) — A chat that is built while Claude already works (a tab or workspace mounted again, a split, the · `FRESH_MS, useFresh()`
- **glide.ts** (48) — What moves with new output glides: it is at its new place at once and travels there, drawn by the · `class Glide`
- **holdPlace.ts** (70) — Where the conversation stands after a change (pure; tested in `lib/holdPlace.test.ts`). · `interface Before, interface After, REVEAL, place()`
- **lightBudget.test.ts** (12)
- **lightBudget.ts** (47) — The AI light in a wall of working panes (round 2026-12-11, R13/R15). · `DRIFT_BUDGET, isCrowd, useCrowdedLights()`
- **metaInfo.ts** (78) — Readers for `CvMeta`, including the fields the daemon adds from the statusline payload · `type MetaX, guessWindow, interface ContextInfo, contextOf(), shortTokens(), money(), span(), tasksRunning, fastOf, queuedOf`
- **models.test.ts** (19)
- **models.ts** (81) — Claude Code's model aliases (what `/model <alias>` takes), effort levels and permission modes, with Claude's … · `MODELS, modelName(), modelAlias(), EFFORTS, DEFAULT_EFFORT, EFFORT_NOTE, interface Mode, MODES, modeOf, contextLimit, ADVISORS, advisorValue()`
- **opened.ts** (61) — Which steps the reader has open, kept by the transcript and not by the row. A row is built anew · `type Opened, OpenedContext, FoldContext, useOpened(), foldParts()`
- **pending.test.ts** (53)
- **pending.ts** (133) — A message the owner just sent, shown at once while the CLI has not written it into its · `interface Pending, NO_FILE_AFTER, SLOW_AFTER, type Stall, newestPrompt(), taken(), stallOf(), pendingMessage(), keyOf, takeOver(), interface PendingPrompt, usePendingPrompt()`
- **promptState.ts** (235) — What kind of menu the CLI shows (permission, plan approval, question, confirm, other menu) · `type PromptKind, interface PendingUse, type PromptX, isPlanPrompt(), isQuestionPrompt(), isReviewPrompt(), promptKind(), interface QOption, interface Question, questionsOf(), checkState(), interface ScreenOption, screenOptions(), currentQuestion()` +13
- **queue.ts** (81) — Messages sent while Claude works wait in the CLI's queue until the next step. The view shows · `interface Queued, bare, addQueued(), reconcile(), expire(), shownQueue(), SEND_NOW, takeBackKeys()`
- **readingPlace.ts** (267) — Keeps the words the reader has before them where they are (`holdPlace.ts` says when they may move). · `interface Parts, class ReadingPlace`
- **receipts.ts** (30) — Answers the owner gave to a permission in this client, by the tool call they were about. The · `interface PermissionReceipt, rememberReceipt(), useReceipt`
- **renderWindow.ts** (163) — Which part of a conversation is in the document (pure; tested in `lib/cvWindow.test.ts`). · `BASE, STEP, SLACK, MAX, type Row, rowsOf(), interface Unit, unitsOf(), interface TurnSlice, slice(), class RenderWindow`
- **runPhrase.test.ts** (50)
- **runPhrase.ts** (100) — What the chat's run bar says (pure, tested in `runPhrase.test.ts`). The bar is the library's · `type RunBarState, interface RunInput, runState(), callPhrase(), runStep(), clock()`
- **stickModel.ts** (197) — The decision part of "stick to the bottom" (no DOM, tested in `lib/stickModel.test.ts`). · `NEAR_END, interface Metrics, class StickModel, firstVisible(), arrived()`
- **toolText.test.ts** (25)
- **toolText.ts** (351) — Words and numbers for tool calls (pure, no React; tested in `lib/cvEntries.test.ts`): · `type Use, type Res, str, short, inputOf, type ToolMeta, interface Hunk, metaOf, toolTitle(), VERB, verbOf, toolArg(), isPathTool, isCodeArg` +21
- **tools.tsx** (156) — What a tool call shows when its row is opened, with the library's parts: a command as · `CwdContext, useRel, picsOf(), picName, resultText, outputText(), Output(), ChangeDiff(), EditBody(), Todos(), StepBody(), hasBody()`
- **transcriptData.ts** (316) — Entries → what the library's transcript parts need (pure; tested in `lib/cvKit.test.ts`). · `interface PromptTurn, promptTurns(), type TurnState, turnState(), turnFooter(), type StepLine, stepLines(), lookedTitle(), shortPath(), interface ToolLine, toolLine(), unknownTitle, wantsTo, toolMeta()` +13
- **useChatSession.ts** (436) — What a chat keeps while its composer comes and goes (a tab switched, the terminal shown): · `interface Chip, flash, refused, interface ChatSession, useChatSession()`
- **useConversation.ts** (59) — `useConversation(), interface Tasks, useTaskList()`
- **useDictation.ts** (161) — Speech to text: records on this device (16 kHz mono PCM), the host's local model transcribes. · `writeDown(), interface DictationTo, type DictationPhase, useDictation()`
- **useRunStep.ts** (42) — What Claude does right now ("Pondering", "Reading Composer.tsx", "Needs you · Question"), for a · `usePublishRunStep(), useRunStep()`
- **useStickToBottom.ts** (201) — The transcript's scroll model (A3 §2.3): follow new output only while the reader is at the end, never · `interface StickView, interface StickOptions, useStickToBottom()`
- **useTasks.ts** (97) — Background work of a session (subagents, background shells, monitors) for badges and the · `usePublishTasks(), useTasks()`
- **useWork.ts** (76) — React side of `work.ts`: one shared clock for elapsed times (ticks only while something that · `useNow(), useEndedAt(), useStripItems()`
- **viewerPlace.ts** (31) — Where a picture lies in the viewer (pure; tested in `lib/viewerPlace.test.ts`): zoom `z`, moved by `x`/`y` fr… · `interface Place, MAX_ZOOM, WHOLE, clamp, kept(), zoomed()`
- **work.ts** (263) — Background work of a conversation in one shape for every surface (pure, no React; tested in · `type WorkStatus, type WorkKind, KEEP_MS, BATCH_MS, GROUP_MIN, QUIET_MS, LOOP_LATE_MS, isLive, statusOf(), STATUS_WORD, kindOf(), loopLapsed(), isToolId, agentIdOf()` +16

## packages/app/src/components/desktop/
- **DesktopApp.tsx** (346) — The desktop window (D96): Fluid Goo's `AppShell` with a floating glass sidebar (Sidebar.tsx), · `useShownWorkspace(), DesktopApp()`
- **NeedsYou.tsx** (37) — The "needs you" capsule in the window's toolbar (D96, "calm until it is about you"). It is · `NeedsYouCapsule()`
- **PageFrame.tsx** (124) — How a page sits in the desktop window (D96). Pages call `<Page title actions …>` (from · `interface FrameHost, FrameHostContext, TitleText(), DesktopPageFrame()`
- **Palette.tsx** (135) — The command palette (⌘K), on Fluid Goo's `CommandPalette`: go to an agent by its name, start one · `interface PaletteProps, Palette()`
- **Sidebar.tsx** (335) — The desktop sidebar (D96), three parts for Fluid Goo's `AppShell`: · `SidebarHead(), interface SidebarNavProps, SidebarNav(), useAddWorkspace(), SidebarFoot()`
- **UsageNote.tsx** (52) — Said once: NeuralAgent sends anonymous usage statistics (docs/notes/insights.md). They are on unless turned o… · `UsageNote()`
- **Welcome.tsx** (31) — Before there is a project: one step, the same on the first screen and on the Agents page (nothing jumps betwe… · `Welcome()`
- **attention.test.ts** (183)
- **attention.ts** (166) — Who wants you, and what a navigation row says about it (D96). Pure, so it is unit-tested; · `AGENT_ROW, type RowMark, rowMark(), rowOnScreen(), sortWorkspaces, interface AgentRow, byStart, agentRows(), agentNumbers(), focusedAgent(), visibleSessions(), failureKey, interface Attention, attention()` +4
- **settling.ts** (38) — While the window's layout settles (the sidebar slides in or out, the window is resized, a tab, a · `settle(), useSettling()`
- **shortcuts.ts** (105) — The window's own keyboard shortcuts (the workspace has more: WorkspaceView handles its keys in · `interface WindowKeys, useWindowKeys(), useTypedToPane()`
- **sidebarState.ts** (96) — Whether the desktop sidebar is on screen, and how. Two cases: · `NARROW, interface SidebarState, useSidebarState(), useSidebarOver()`
- **slide.ts** (110) — The sidebar comes or goes: everything beside it moves once, from where it is (D113, D118). · `SLIDE_MS, SLIDE_EASE, sliding, onSlide, useSidebarSlide()`
- **toastPlace.test.ts** (52)
- **toastPlace.ts** (213) — Where the toast stack sits in the desktop window (A1 of the 2026-12-10 audit): never on a pane's · `type ToastPlace, interface Box, interface Scene, interface Placement, placeToasts(), whenPointerIsOff(), useToastPlace()`

## packages/app/src/components/files/
- **CodeView.tsx** (47) — Files explorer (D68): text and code with line numbers and light highlighting (highlight.ts), in · `CodeView`
- **Crumbs.tsx** (46) — "project › src › components": each part goes back up to that folder. Always one line: what has no room · `crumbsFor(), Crumbs()`
- **FileIcon.tsx** (19) — Files explorer: the git mark after a name, in words ("Modified", "New"; on a folder, what changed · `GitMark()`
- **FileViewer.tsx** (572) — Files explorer (D68): one open file. Code and text with line numbers (CodeView, which stays smooth · `type ViewerChrome, FileViewer()`
- **FilesPane.tsx** (208) — Files explorer (D67), desktop: a pane next to the agents. One row of controls (back, the path down · `FilesPane()`
- **FolderView.tsx** (432) — Files explorer: one folder. A filter field (and a name search through everything below) and the view · `interface FolderViewProps, FolderView()`
- **PhoneFiles.tsx** (88) — Files explorer (D67), phones: each folder and each file is its own page in the router · `FilesFolderPage(), FilePage()`
- **actions.tsx** (134) — Files explorer: what you can do with a file or folder (the right-click / touch-and-hold menu and · `type Fetch, interface FileActions, useFileActions()`
- **api.ts** (125) — Files explorer (D67): the daemon calls. Files travel in pieces (`file_read` / `file_upload`, · `listFolder, searchFiles, readPiece, saveText, class Aborted, readWhole(), uploadInto(), giveToDevice()`
- **drafts.test.ts** (74)
- **drafts.ts** (106) — Text typed into a file and not saved yet. It belongs to the file, not to the viewer that is open: going · `interface Draft, MOST_KEPT, draftKey, pathOfDraft, readKept(), writeKept(), useDrafts, outText`
- **highlight.ts** (191) — A small syntax highlighter for the file viewer: comments, strings, numbers, keywords, types, · `type TokenClass, interface Token, type Line, MAX_HIGHLIGHT, highlight()`
- **hooks.ts** (366) — Files explorer: loading a folder (kept per path, so going back shows it at once and refreshes · `useFolderReady(), interface FolderState, useFolder(), useFilesStamp, useFolderFollows(), useFileSearch(), interface OpenFile, interface FileState, useFile()`
- **model.test.ts** (79)
- **model.ts** (316) — Files explorer (D67): the pure parts. What kind of file this is, how to sort a folder, the · `type FileKind, PREVIEW_BYTES, MAX_TEXT, MAX_MEDIA, CHUNK, langOf(), kindOf(), type DiskLook, diskMoved(), type SortKey, interface Sort, sortEntries(), filterEntries(), interface Crumb` +25
- **prefs.ts** (29) — Files explorer (D67): how this device likes its folders shown (sort, hidden files, wrapping). · `useFilePrefs`
- **send.ts** (57) — Files explorer (D68): "Send to agent" puts a file's path into an agent's next message. A Claude · `takeInsert(), putInDraft(), agentsFor(), sendPathTo()`
- **support.ts** (10) — Files explorer (D68): whether the computer's service knows the `file_*` requests. It lists · `useFilesSupported()`
- **upload.ts** (98) — Sending a file to the computer in pieces: the Files explorer's uploads (api.ts `uploadInto`) and · `uploadWords, UPLOAD_RATE, class UploadStopped, isLost, interface Piece, interface SendOptions, sendInPieces()`

## packages/app/src/components/neural/
- **NeuralBits.tsx** (102) — Pieces of the Neural conversation that are not plain chat: what Neural said on its own, · `ProactiveHeader(), PendingCards(), AwayCard()`
- **NeuralPanel.tsx** (177) — What Neural knows and owns, beside the conversation: how proactive it is, its tasks, what it · `NeuralPanel(), neuralReq()`

## packages/app/src/components/phone/
- **AgentLayer.tsx** (220) — An agent's screen over the tabs: it comes in from the trailing edge, leaves the way it came, and · `useAgentLayer()`
- **AgentScreen.tsx** (397) — Phones: one agent, full screen (D96). Written as "a bar, then content" inside the shell: · `type AgentBody, AgentScreen()`
- **AgentsInbox.tsx** (83) — Phones: the Agents tab, the app's home. Every agent across all projects, sorted by what it needs · `useInbox(), AgentsInbox()`
- **ConnectionBanner.tsx** (61) — Phones: when the computer has been out of reach for a few seconds, one calm notice says why · `useConnectionWords(), ConnectionNotice(), OfflineContext, useOffline`
- **NewAgentMenu.tsx** (105) — Phones: "+" on Agents and on a project's page. A menu that pours out of the "+" (Fluid Goo's · `NewAgentMenu()`
- **PhoneApp.tsx** (366) — Phones (D96): Fluid Goo's MobileShell with two spaces, chosen by the phone router's route · `PhoneApp()`
- **PhonePageFrame.tsx** (55) — The phone's page frame (D96): what `<Page>` from @neuralagent/ui becomes on a phone. One title · `PhonePageFrame()`
- **ProjectsPage.tsx** (241) — Phones: the Projects tab (every project folder on the computer, its state at a glance) and one · `ProjectsPage(), ProjectPage()`
- **Waiting.tsx** (18) — Phones: before the computer's state is in (cold start, reconnect, "Continue anyway" on the launch · `useHasState, Waiting()`
- **overlay.ts** (9) — Fluid Goo's sheets and alerts do not know the phone router: registered here, Android's Back · `useBackCloses`
- **quickAnswer.ts** (62) — What a waiting agent asks, small enough to answer from a list. A yes/no request becomes · `interface QuickAnswer, quickAnswer(), promptQuestion()`
- **screenCorners.ts** (133) — The phone's screen-edge light follows the real screen corners (R18). The radius comes from, in · `MAX_CORNER, ownCorner(), autoCorner, autoApplies, effectiveCorner(), applyCorner(), setOwnCorner(), startScreenCorners(), useScreenCorners()`

## packages/app/src/components/settings/
- **AboutPanel.tsx** (248) — Settings → About and updates: which version runs, whether a newer one is out, what is new, and · `AboutPanel()`
- **AgentsPanel.tsx** (182) — Settings → Agents: which agent New agent starts, how Claude agents open (chat or · `rememberInstallTarget(), AgentsPanel()`
- **AppearancePanel.tsx** (220) — Settings → Appearance: light or dark, the accent, how clear the glass is and how much of the · `modeLabel, backgroundDetail, AppearancePanel()`
- **CallsPanel.tsx** (118) — Settings → Calls: how Neural sounds in a call (voice and pace, kept by the computer) and, on a · `CallsPanel()`
- **DictationHistory.tsx** (119) — Settings → Voice → Recent dictations (D85): the last dictations of the computer, so a text is · `useVoiceStatus(), DictationHistory()`
- **DiscordPanel.tsx** (206) — Settings → Discord (D72): a privacy preset, what each part of the card shows, and a live preview · `DiscordPanel()`
- **KeyText.tsx** (11) — A computer's key to compare by eye: groups of four, four to a line, the same on both screens. · `KeyText()`
- **LeftFolders.tsx** (177) — Settings → Workspaces: the folders agents worked in on their own (git worktrees NeuralAgent made) that no · `LeftFolders()`
- **LookChoices.tsx** (90) — Settings → Appearance: the two choices that are pure taste, in pictures. "Light around agents" (when a pane's · `LightChoice(), AllowChoice()`
- **McpPanel.tsx** (268) — Settings → MCP servers: the servers every agent started here gets. Secret values live in the · `McpPanel(), mcpDetail()`
- **NeuralPanel.tsx** (126) — Settings → Neural: which model Neural, the orchestrator, runs on. Bring your own key: it goes · `PROVIDERS, NeuralPanel()`
- **NotificationsPanel.tsx** (217) — Settings → Notifications: when an agent finishes, needs you or fails, this device plays a · `useAlertsSummary(), NotificationsPanel()`
- **PictureChoice.tsx** (60) — A setting that is a matter of taste: a few choices side by side, each a small picture of what it does, as mac… · `interface PictureOption, PictureChoice()`
- **PrivacyPanel.tsx** (204) — Settings → Privacy and support (docs/notes/insights.md): the anonymous usage ping (on unless · `PrivacyPanel(), ReportForm()`
- **ProfilesPanel.tsx** (154) — Settings → Profiles: your own launch profiles (an agent CLI with extra arguments, for example · `profileDetail(), profileKey, ProfilesPanel()`
- **RemotePanel.tsx** (349) — Settings → Remote access (on the computer): invite-only sign-in, then the switch, "Add phone", · `RemotePanel()`
- **ScreenCorners.tsx** (92) — Settings → Appearance → Screen corners (phones only): the radius of the screen-edge light. Auto · `hasScreenCorners, ScreenCorners()`
- **SystemPanel.tsx** (475) — Settings → System (D58-D60): the computer's permissions, how NeuralAgent starts, whether the · `toSetUp, SystemPanel(), ServiceDetail()`
- **VoicePanel.tsx** (303) — Settings → Voice: dictation, the wake word and the voice models of the computer. On the · `VoicePanel()`
- **WallpaperPicker.tsx** (42) — Settings → Appearance → Background: "None" (the window's own light, the default) and the nine · `WallpaperPicker()`
- **WorkspacesPanel.tsx** (126) — Settings → Workspaces: rename, approve and remove project folders, from any device. An approved · `WorkspacesPanel(), WorkspaceDetail()`
- **YourReports.tsx** (68) — Settings → Privacy and support → "Your reports": the problem reports sent from this account and · `YourReports()`
- **coming.test.ts** (26)
- **coming.ts** (17) — Changes sent and not yet answered, per computer. · `sendPatch()`
- **kit.tsx** (207) — Small shared pieces of the Settings sections: the daemon's settings with a setter, error toasts, · `fail, useSettings(), interface Ask, useConfirm(), Value(), Path(), PathLine(), Tile(), Controls(), Block(), Fold(), Actions(), Stack(), SwitchRow()` +2
- **nav.ts** (13) — Lets a settings page open a detail page above itself (phones: pushed; desktop: right column), · `interface SettingsNav, SettingsNavCtx, useSettingsNav`
- **path.test.ts** (22)
- **path.ts** (15) — Paths and command lines in Settings rows (kit.tsx Path): pure, tested in path.test.ts. · `tildePath(), pathPieces()`
- **searchIndex.test.ts** (97)
- **searchIndex.ts** (156) — What Settings search knows: every section (title, group, extra words) and the rows inside them · `type GroupId, GROUPS, interface SectionMeta, SECTIONS, interface IndexRow, ROWS, matches(), interface SearchResult, searchSettings(), powerRowsMissing, awakeWaitingShows, awakeWaitingNote, sectionMeta`
- **sections.tsx** (175) — The sections of Settings: which exist on this device, what each shows in the list (symbol, a · `interface Detail, interface SectionDef, interface SectionGroup, useSections()`
- **warm.ts** (56) — What the sections of Settings ask the computer. Asked as soon as Settings opens (`warmSettings`), so a section · `KEPT, askStatus, askHost, askAudit, askDiscord, warmSettings()`

## packages/app/src/components/settings/discord/
- **pictures.ts** (10) — The pictures of Discord's card, as the Discord application has them. · `logo, BADGES`

## packages/app/src/components/status/
- **AgentStatus.tsx** (38) — An agent's status, said once and the same way everywhere (D96): Fluid Goo's `SessionStatus` · `interface AgentStatusProps, AgentStatus()`

## packages/app/src/components/tour/
- **AppTour.tsx** (149) — One tour on the real screen: Fluid Goo's `Tour` with steps from lib/tours.ts. It first makes the · `type TourEnd, AppTour()`
- **NotesSheet.tsx** (101) — The frame for release notes and the update offer: a `Dialog` on the desktop (it stacks above the · `interface NotesAction, NotesSheet()`
- **StartMoments.tsx** (194) — What the app shows by itself after a start, one thing at a time: the launch screen lifts, then · `StartMoments()`
- **focusRings.test.ts** (26)
- **focusRings.ts** (71) — Focus rings are for the keyboard (the owner's W4 and the audit's A3): after a click or a tap, and · `isTextTarget(), isKeyboardUse(), installFocusRings()`
- **moments.ts** (6) — What the start moments show right now, for the other overlays that must wait their turn (the · `useStartMoment`
- **screen.ts** (100) — The tour's eyes and hands on the real screen: is a target visible, is something modal up, and · `isVisible(), visibleEl(), onScreen, modalUp, type Prepared, prepare(), settle()`

## packages/app/src/components/trees/
- **TreeQuestions.tsx** (100) — The questions about an agent's own folder, one at a time: it is closed with work in it, that work · `TreeQuestions()`
- **TreeRow.tsx** (72) — A finished agent has work in its own folder: one calm row over the prompt bar, with what is in it · `useTreeRow()`
- **tree.ts** (160) — An agent's own folder (its git worktree) at the end of its work: what is in it, and the three · `type TreeAsk, useTreeAsk, useTreeWork(), lookAt, mergeInTurn, useTreeAnswers(), useCloseAsk()`

## packages/app/src/components/usage/
- **usage.test.ts** (112)
- **usage.ts** (165) — The Usage page's numbers (UsagePage.tsx): the plan limits per agent CLI as the Claude Code kit's · `ENGINES, engineName, modelName(), agentTime(), windowLabel(), interface EngineLimits, limitsByEngine(), resetsIn(), ago(), ZERO, tokenSum, interface Totals, totalsOf(), interface Group` +9

## packages/app/src/components/workspace/
- **AgentRows.tsx** (79) — The one list you start an agent from: in an empty pane (EmptyPane.tsx) and in "New tab" · `AgentRows(), numberOf()`
- **ClaudeViewSwitch.tsx** (76) — Chat or terminal for Claude agents (D96: chat first, the terminal one click away). The app-wide · `useClaudeChat(), setAgentChat(), agentShowsChat(), useAgentChat(), ClaudeViewSwitch()`
- **KeptWorkspaces.tsx** (94) — The workspaces of the window (R19): the one on the stage, the one being built behind it (stage.ts), the · `KeptWorkspaces()`
- **NewTab.tsx** (75) — "New tab" (⌘T, the tab strip's "+", a tab's menu): a small dialog that asks what the tab starts · `NewTabDialog()`
- **PaneDrag.tsx** (109) — Dragging a pane by its header: onto another pane's middle the two change places, onto one of its edges the · `startPaneDrag(), DragGhost()`
- **RenameTab.tsx** (22) — "Rename tab…": one field. · `RenameTabDialog()`
- **WorkspaceBar.tsx** (364) — The workspace's part of the window toolbar (DesktopApp's slot, via <InToolbar>): · `TAB_PREFIX, WorkspaceBar(), TipText()`
- **agents.test.ts** (40)
- **agents.ts** (69) — Which agent a new pane offers first (the launcher in an empty pane and the toolbar's "New agent" · `lastUsedProfile(), orderAgents(), dedupeAgents(), choiceDetails()`
- **crashReason.test.ts** (24)
- **crashReason.ts** (18) — `crashReason()`
- **face.test.ts** (27)
- **face.ts** (50) — An agent's two faces, its chat and its terminal. The chat stays while its terminal draws its first screen (el… · `interface FaceState, faceOf(), interface Face, useFace()`
- **held.ts** (113) — What is inside a pane while the pane's frame moves (wallMotion.ts, desktop/slide.ts). · `interface Size, interface Mover, sizeOf, holdDuring(), seekEnd(), startWhenPainted()`
- **islandOverride.ts** (36) — Phones: a layer inside the agent screen (the subagent view) can take over the screen's navigation · `interface IslandOverride, IslandOverrideContext, useIslandOverride()`
- **keptTabs.test.ts** (55) — Workspace A: tabs a (4 agents), b (2), c (9), d (1); shows b. Workspace B: tabs x (2), y (3); shows y.
- **keptTabs.ts** (74) — Which tabs stay mounted behind the one in front (R3), across workspaces (R19): the ones visited · `interface View, interface KeepLimits, interface WsTabs, keptViews(), visit()`
- **keys.ts** (29) — The workspace's keyboard shortcuts, once: WorkspaceView handles them (capture phase, so they win · `KEYS, type KeyName, combo, shortcut`
- **onScreen.ts** (9) — Somebody can see this pane: its wall is the one in front and the window is on screen. · `useOnScreen()`
- **paneChrome.ts** (17) — A pane whose content has a toolbar of its own (the browser's address row, the files' path) has · `interface PaneChrome, HEAD_CONTROLS`
- **paneMenu.tsx** (122) — What you can do with one pane, in one place: the pane header's "…" menu. Closing a running · `usePaneSession(), paneTitle(), LayoutIcon, SplitRightIcon, SplitDownIcon, EvenIcon, GridIcon(), paneMenu()`
- **requests.test.ts** (19)
- **requests.ts** (24) — Something outside the workspace asks it to do something (the palette: "New Codex", "Split right"; a chat: a l… · `type WorkspaceAction, REQUEST_MS, useWorkspaceRequest, requestInWorkspace, takeRequest()`
- **seen.test.ts** (41)
- **seen.ts** (47) — "Done" means finished and not looked at yet (D97). A desktop pane that shows a finished agent · `SEEN_AFTER, interface SeenSession, seenKey, lookedAt(), track(), due(), idOfKey`
- **selection.ts** (47) — A selection stays in the pane it began in. All panes are siblings in one document (D115), so a drag that runs… · `useSelectionInPane()`
- **stage.ts** (50) — Which place is on screen (D114: arrive whole). A click moves the selection at once; the place it asks · `isWhole(), useOpened, useStage()`
- **stageRule.test.ts** (32)
- **stageRule.ts** (25) — The rule of the stage (stage.ts), on its own so that it can be tested without a page. · `interface Place, samePlace, PATIENCE, START_PATIENCE, changesNow()`
- **twins.test.ts** (13)
- **twins.ts** (19) — Panes whose agents share a name (two agents nobody named: both are called "Gemini", A14 of the · `twinNumbers()`
- **useSeen.ts** (31) — Sends `session_seen` for finished agents you have looked at (D97; the rules and timing are in · `useSeen()`
- **useWorkspace.ts** (302) — The workspace's data and everything you can do to it, apart from how it looks (WorkspaceView, · `interface PaneActions, type Ask, type TabStart, sessionsOf, useWorkspaceSessions(), useWorkspace(), type WorkspaceApi`
- **wallMotion.ts** (108) — How the wall moves: every frame goes from where it is seen to its new place, once, all together. · `MOVE_MS, interface Move, wallAtRest, canMove, hold(), class WallMotion`
- **wallShown.ts** (34) — Is this wall on screen? (R19) Kept tabs and kept workspaces stay mounted behind the one in · `class WallFlag, WallShownContext, useWallShown()`
- **warm.ts** (45) — What the next click will need is ready before it comes (D114), so the first time is like the tenth: · `useAimed, aim(), useIdleCount()`
- **webglBudget.test.ts** (13)
- **webglBudget.ts** (15) — WebGL contexts are limited per page. In a wall with more agents than that, the first ones in · `WEBGL_MAX, overWebgl()`
- **windowState.ts** (42) — Whether this window is on screen and in use: the AI light of a pane rests while the window is · `interface WindowState, windowState, useWindowState`
- **wsSessions.test.ts** (23)
- **wsSessions.ts** (25) — The sessions of one workspace, as one object that only changes when one of them does (R19, · `type Sessions, pickSessions()`
- **wsUi.ts** (36) — What the workspace on screen is in the middle of (not saved): the pane whose title is being · `interface PaneDrag, useWsUi`

## packages/app/src/lib/
- **agentReason.test.ts** (43)
- **agentReason.ts** (63) — Readable status lines for agent rows (Agents inbox, Neural, the dashboard): a failed agent says · `isNoiseLine(), humanError()`
- **agentui.test.ts** (31)
- **agentui.ts** (101) — Small shared helpers for the agent-facing pages (Neural, Agents, History): · `plainText(), NOTICE, agentSays(), shortAgo(), clock, dayLabel(), byDay(), useNow()`
- **alertText.test.ts** (36)
- **alertText.ts** (53) — What a system notification about an agent says (lib/alerts.ts, App.tsx): the agent's name as the · `type AlertKind, ALERT_TEXT, BODY_MAX, clipText(), interface AlertSession, alertNotice()`
- **alerts.ts** (81) — How this device tells you that an agent finished, needs your input or stopped with an error: · `ALERT_TEXT, alertNotice, type AlertMode, useAlerts, setAlertSound(), setAlertMode(), wantsSound, wantsNotify, chime()`
- **archive.ts** (14) — Shelved features (D98, the owner's call on 2026-12-09): Neural (the orchestrator's page), · `ARCHIVED, type ArchivedFeature, isArchived`
- **boxes.test.ts** (76)
- **boxes.ts** (147) — Where every pane of a tab stands: the split tree (lib/layout.ts) as boxes on one flat wall. · `interface Span, interface Box, interface Seam, WHOLE, ALONE, layOut(), css, interface Px, interface Units, px, roomPx, fold(), belowBar(), nearest()` +1
- **buttonOrder.test.ts** (89) — Where the yes stands is one choice of the person, "Allow button" (D125, D129): a habit must not hit the wrong
- **call.ts** (533) — A call with Neural. The daemon does the listening and the speaking (local speech models); · `useCall, callLevel, interface CallStart, startCall(), endCall(), muteCall(), holdCall(), resumeCall(), interruptCall(), useCallWarm(), playPreview()`
- **callState.test.ts** (59)
- **callState.ts** (93) — Pure rules of a call with Neural (no DOM; tested in `callState.test.ts`): what the call screen · `ANSWER_TIMEOUT_MS, READY_TIMEOUT_MS, OFFLINE_TIMEOUT_MS, AUDIO_START_MS, WAKE_IDLE_MS, wakeIdle, type CallNotice, type CallHold, callSubtitle(), runningTime(), canCall, type CallPlace, micErrorText(), errorNote()` +2
- **callaudio.ts** (97) — Where a call with Neural is heard: at the ear (quiet, default) or on the loudspeaker. · `type CallRoute, interface CallAudioApi, useCallRoute, bindCallAudio(), setCallRoute(), useBindCallAudio(), useCanPickRoute(), probeWebOutputs(), applyWebRoute()`
- **changelog.test.ts** (48)
- **changelog.ts** (90) — Release notes for the update dialog and Settings → Updates. The data is CHANGELOG.md parsed by · `compareVersions(), notesBetween(), notesFromMarkdown(), dialogNotes(), type InlinePart, inlineParts()`
- **clearCells.test.ts** (35)
- **clearCells.ts** (45) — xterm's WebGL renderer keeps the dim and italic flags in the same number as a cell's background, · `clearCells()`
- **clipboard.ts** (104) — The one clipboard path for the whole app (desktop, web remote, Android). Writing: the native · `setClipboardPlatform(), writeClipboard(), copyWithToast(), copyFromProgram(), readClipboardText()`
- **containerUnits.test.ts** (12)
- **containerUnits.ts** (27) — Container queries at another interface size (desktop). WebKit compares a container whose width comes from its · `ROOT_PX, pxToRem, containerUnits`
- **cover.ts** (31) — A layer that covers what is under it (a picture, a subagent's transcript, the terminal): the keyboard goes · `useCover()`
- **cvBounded.test.ts** (173) — Message `i` of a long run: every 100th is a prompt, then text, a call and its result in turn.
- **cvComposer.test.ts** (298) — Composer and controls logic of the Claude view: command catalogue, prompt kinds and keys, queue, rewind.
- **cvEntries.test.ts** (181)
- **cvImages.test.ts** (55)
- **cvImages.ts** (119) — Images in the Claude view (a `Read` of a picture, pasted images, MCP screenshots). The daemon · `REMOTE_EDGE, edgeFor, interface Loaded, b64ToBlob(), NO_PICTURE, fromData, class ImageCache, fitBox(), sourceOf(), withoutSources, saveName(), kb`
- **cvKit.test.ts** (357) — The chat's pure mapping onto the Fluid Goo Claude Code kit: transcript rows, asks, composer data.
- **cvOpened.test.ts** (27)
- **cvWindow.test.ts** (78)
- **cvWork.test.ts** (113) — Background work of a Claude conversation: status, ids, summary, fade, tree (components/claude/work.ts).
- **dictations.test.ts** (24)
- **dictations.ts** (14) — Formatting for the kept dictations (D85, `components/settings/DictationHistory.tsx`). · `dictationTime(), wordCount`
- **discord.test.ts** (38)
- **discord.ts** (90) — Settings → Discord (D72): the privacy presets, the stats each part of the card can show, and how · `PRESETS, STATS, statLabel, DEFAULT_OPTIONS, presetOptions(), currentOptions(), customize(), presenceLabel, elapsed(), partyText`
- **files.test.ts** (115)
- **findAgents.test.ts** (25)
- **findAgents.ts** (46) — Agent CLIs somebody installs outside the app (a terminal, Homebrew, a vendor's installer) are found by · `findAgents(), newOnes, useFindAgents(), useLookForAgents()`
- **format.ts** (27) — 1234 -> "1.2k", 1_200_000 -> "1.2M". · `compact(), totalTokens, money(), duration()`
- **frameBatch.test.ts** (156)
- **frameBatch.ts** (150) — One React notification per frame for a burst of store changes (R20). · `interface FrameClock, interface FrameHost, sharedFrame(), windowFrame, BATCH_MAX_MS, frameBatched()`
- **handover.test.ts** (66)
- **handover.ts** (61) — A window made narrow (or wide again) changes shells: the desktop's (lib/store.ts `workspace`, the · `interface DeskPlace, phonePlaceOf(), deskPlaceOf()`
- **holdPlace.test.ts** (84) — A view of 500 px at the end of 2000 px of words.
- **host.ts** (142) — The host computer as seen from any client (D42). Voice models and update checks are daemon · `onHostNotice(), useHostModels(), interface HostVoice, useHostVoice(), interface HostUpdateView, useHostUpdate, checkHostUpdate(), installHostUpdate(), watchHostUpdate()`
- **inbox.test.ts** (58)
- **inbox.ts** (57) — The phone's Agents inbox: every agent across all projects, sorted by what it needs from you. · `type InboxItem, interface Inbox, isAgent(), openLine(), sectionOf(), buildInbox()`
- **kept.test.ts** (27)
- **kept.ts** (40) — The last answer the computer gave to a question, kept for this run: a page that asks it again stands there · `recall(), keep(), useKept()`
- **keyLayer.test.ts** (20)
- **keyLayer.ts** (19) — Which layer has the keyboard, from what is open (lib/keyboard.ts asks the page). On its own so that it can be… · `type KeyLayer, keysOf()`
- **keyboard.ts** (185) — Who has the keyboard. A pane that comes to the front takes it (its prompt bar, its terminal, the · `layerWithKeys, closeMenus(), walkingTabs, keysTaken, whenKeysFree(), questionGone(), wentTo(), byTab, isThere, writingNow, focusField(), onlyRead, typeEarly(), typedEarly` +6
- **last.ts** (9) — `findLastIndex` / `findLast`, which the oldest WebViews we run in do not have. · `lastIndex(), last()`
- **launch.ts** (128) — The launch screen: one element (#na-launch, lib/launchFrame.ts) that is on screen from the first · `type LaunchPhase, MIN_MS, GRACE_MS, launch, useLaunch()`
- **launchFrame.test.ts** (66)
- **launchFrame.ts** (60) — The launch screen's first frame, written into every app entry page (desktop index.html and · `MARK_PX, SCHEME_ACCENT, DESIGN_ACCENTS, THEME_SCRIPT, MARK_LAYERS, LAUNCH_MARKUP, LAUNCH_MARKER, launchFrame()`
- **layout.test.ts** (248)
- **layout.ts** (354) — Pure layout-tree edits. The client changes the tree and sends `layout_set`; the daemon only · `MAX_PANES, newId, freeTabTitle(), newTab(), panes(), activeTab(), updateTab(), splitPane(), removePane(), setContent(), setSizes(), swapPanes(), inUse, usePane` +19
- **mic-worklet.js** (39) — Microphone for calls with Neural: mono, downsampled to 16 kHz, 40 ms PCM16 frames,
- **modalUp.test.ts** (30) — An agent's question sits on the page: it must not keep a tour or the news from starting (tours.ts `isWindow`).
- **nav.tsx** (55) — The app's pages, once (D96): the desktop sidebar, the command palette and the phone's tabs all · `PAGE, HOME, LEGACY_HOME, type PhoneTab, interface PageDef, ALL_PAGES, PAGES, PHONE_TABS, onAgentsPage, pageOf`
- **neural.test.ts** (43)
- **neural.ts** (158) — "Hey Neural" was heard, and there is nobody to talk to. · `NO_CALL, EMPTY_NEURAL, neuralOf(), neuralNotices(), neuralNoticesMemo(), TASK_WORD, taskWord(), taskActivity(), OBS_WORD, obsActivity(), obsDetail(), type Away, awayOf(), awayLine()` +1
- **notifyScope.test.ts** (25)
- **notifyScope.ts** (43) — Which agents this phone or browser alerts about (R24, Settings → Notifications): by default · `type NotifyScope, NOTIFY_SCOPES, alertsFor(), storedScope(), rememberScope()`
- **oneDesign.test.ts** (20) — There is one design (D96): nothing picks between two halves any more, and no twin file is left.
- **openAgent.ts** (73) — "Open this agent", one function for every place that has an agent to show (the Agents list, · `openAgentOnDesktop(), useOpenAgent(), cachedAgent(), rememberAgents()`
- **osc52.test.ts** (30)
- **osc52.ts** (34) — OSC 52: a program in the terminal puts text on the clipboard (`ESC ] 52 ; c ; <base64> BEL`). · `OSC52_MAX, parseOsc52()`
- **pages.ts** (14) — Reserved ids in `useUi().workspace`; any other value is a workspace id. The pages themselves: nav.tsx. · `PAGE, type PageId`
- **phoneAnswer.test.ts** (69)
- **phoneRoute.test.ts** (378) — A browser history in memory: pushState/replaceState are instant, go/back land later (as in browsers).
- **phoneRoute.ts** (538) — Phone navigation: four tabs (Agents, Neural, Projects, Settings), a stack of pages per tab, all · `type Tab, TABS, HOME, type Route, interface Nav, routeKey(), navKey, sameNav, hashOf(), parseHash(), entriesOf(), validNav(), interface PhoneNavState, usePhoneNav` +6
- **platform.ts** (213) — What the desktop's listening pill shows during a "Hey Neural" call. · `type HudCallState, type PushState, interface Platform, type PermissionState, interface SystemPermission, type ServiceStart, interface SystemAutostart, interface SystemStatus, interface SystemApi, interface UpdateInfo, interface UpdateApi, interface ChangelogEntry, interface ServiceSwitch, interface ServiceSwitchApi` +1
- **previewBridge.test.ts** (44)
- **previewBridge.ts** (65) — What the page in a preview pane says to the app (apps/desktop/src-tauri/src/preview.js runs in it), · `interface PageKey, type PageSays, pageSays(), interface Way, wayFrom, went(), isLocal, hostOf(), answers`
- **profiles.test.ts** (9)
- **profiles.ts** (54) — What can start right now: the terminal, custom profiles, and built-in agents whose CLI is installed. · `launchable(), splitArgs(), joinArgs(), builderAgents(), codingAgents(), installable`
- **remember.ts** (18) — How a page was left (a list unfolded, a filter, details shown), for as long as the app runs: pages are taken · `useRemembered()`
- **remoteWords.test.ts** (17)
- **remoteWords.ts** (18) — What Settings → Remote access says about the way to this computer, from the state the service reports. · `relayLost, reachText()`
- **reportDraft.test.ts** (15)
- **reportDraft.ts** (30) — The problem report somebody is writing (Settings → Privacy and support): it stays until it is sent, whatever · `interface ReportDraft, EMPTY, useReportDraft, contactOk, wholeReport()`
- **reports.ts** (35) — "Your reports" (D91): the signed-in account's own problem reports with the answers they got. · `interface ReportAnswer, interface MyReport, reportsSupported, reportsMine(), reportDate()`
- **runIsland.test.ts** (30)
- **runIsland.ts** (25) — The run island over an agent's screen on the phone (AgentScreen.tsx): what it says, and when it is there. · `runOf(), islandShown`
- **serviceSwitch.test.ts** (156)
- **serviceSwitch.ts** (146) — After an app update the background service of the old version keeps running, because the agents · `interface SwitchCost, switchCost(), runs, unsure, costsNothing, commandList(), costLines(), waitNote(), serviceSwitch()`
- **settingsRoute.test.ts** (83)
- **settingsRoute.ts** (126) — Which Settings section to show next, and (desktop) whether Settings is open. Anything can open · `SETTINGS_PAGE, MOVED_TO_SETTINGS, SECTION_IDS, type SectionId, interface SettingsTarget, SECTION_MOVED, resolveSection(), useSettingsRoute, requestSettingsSection(), takeSettingsSection(), takeSettingsAnchor(), openSettings(), closeSettings(), matchesQuery()` +2
- **shellSlots.tsx** (48) — Places a shell offers to the page inside it (D96). A page does not know which shell it sits · `interface ShellSlots, ShellSlotsProvider(), HeadSlot, HeadNote, useShellSlots, InToolbar(), Docked()`
- **sounds.test.ts** (34)
- **sounds.ts** (164) — The alert sounds (Settings → Notifications → Sound): three sets to choose from, each with its own · `type SoundId, type SoundKind, SOUNDS, DEFAULT_SOUND, interface Note, SCORES, scoreLength, isSound, playSound()`
- **speaker.test.ts** (49) — An audio context as WebKit has it: `suspend` needs 100 ms, and until then `resume` says "running" and does no…
- **speaker.ts** (64) — The page's audio output, open only around a sound (tested in `speaker.test.ts`). Between two sounds it · `class Speaker`
- **status.ts** (42) — `STATUS, type ShownState, sessionStateOf, mostUrgent(), since(), activityOf()`
- **stickModel.test.ts** (167)
- **store.tsx** (91) — `DaemonProvider(), useClient(), usePlatform(), useDaemon(), useUi, useCatalogSheet, useChanges`
- **termKeys.test.ts** (27)
- **termKeys.ts** (29) — The phone terminal key bar's keys (KeyBar.tsx): escape sequences a phone keyboard lacks, and · `SEQ, ctrlSeq(), CTRL_LETTERS`
- **termtext.test.ts** (48) — Rows as xterm stores them: fixed width, `+` prefix = soft-wrapped continuation of the row above.
- **termtext.ts** (71) — Plain text out of an xterm.js buffer, for copying: rows that xterm soft-wrapped are joined back · `interface TextLine, interface TextBuffer, MAX_TEXT, bufferLines(), capLines(), interface TerminalText, terminalText()`
- **textDir.test.ts** (12)
- **textDir.ts** (6) — The side a text starts on, from its first letter outside code. (The browser's `dir="auto"` would ask the firs… · `textDir()`
- **theme.ts** (148) — Themes: a colour scheme (ground, surfaces, ink; data-scheme) plus an accent (data-accent) and an · `type Scheme, type Accent, type Appearance, APPEARANCES, SCHEMES, ACCENTS, useTheme, accentOf, THEME_EVENT, resolvedAppearance(), syncThemeColor(), startTheme()`
- **time.ts** (11) — "5 min ago", "3 h ago", or the date for anything older than a month. · `ago()`
- **tours.test.ts** (104)
- **tours.ts** (183) — The tours: coach marks that point at the real screen (Fluid Goo's `Tour`), by `data-tour` · `type Shell, type TourAction, interface TourStepDef, interface TourDef, WELCOME, TOURS, tourFor(), tourRefs(), actionsFor(), tourReady(), interface TourStepShown, fillText(), stepsOnScreen(), isWindow()`
- **treeWords.test.ts** (65)
- **treeWords.ts** (73) — What is said about an agent's own folder (its git worktree): what is in it, and what of it is nowhere else. · `nothingLost, isFinished, stillRuns, goesOn, hasWork, filesWords, stateWords(), lossWords, discardText(), discardAsk(), mergeWords, solveWords, leftWords(), notOpen` +2
- **trouble.test.ts** (12)
- **trouble.ts** (43) — Something went wrong with what the computer keeps for you (its saved state could not be read, or · `useTrouble()`
- **troubleWords.ts** (6) — The first sentence, and the rest as the quieter line under it. · `inTwo()`
- **typeFirst.ts** (12) — Whether a form may put the cursor in its first field when it opens. Not on phones and touch · `useTypeFirst()`
- **updateNotice.ts** (16) — "A new version is available" comes from three checks (this app or web build, the Android APK, · `updateNotice()`
- **updates.ts** (256) — Update state for the version label / Update button (UpdateBadge), the update dialog (UpdateDialog) · `FIRST_CHECK_MS, EVERY_MS, FOCUS_GAP_MS, interface Offer, interface UpdateState, useUpdates(), checkNow(), openUpdateDialog(), closeUpdateDialog(), applyUpdate(), loadChangelog(), retryChangelog(), useUpdateWatch()`
- **upload.test.ts** (108)
- **viewerPlace.test.ts** (20)
- **voice.ts** (82) — Desktop voice (dictation, wake word); mirrors `apps/desktop/src-tauri/src/voice.rs`. · `interface VoiceConfig, interface DuckApp, DUCK_LEVELS, type VoiceActivity, interface VoiceModel, interface Dictation, interface VoiceStatus, interface VoiceApi, HOTKEYS, megabytes`
- **voiceMeter.test.ts** (30)
- **voiceMeter.ts** (37) — Motion for the voice pill's level bars: the daemon-side mic sends a 0..1 loudness ~25 times a · `METER_REST, METER_STALE_MS, approach(), barProfile(), listeningHeight(), writingHeight()`
- **whatsNew.test.ts** (142)
- **whatsNew.ts** (184) — What the app shows by itself right after a start: the welcome tour on a first run, and · `interface Seen, interface TourRef, type StartMoment, hasFeatures(), startMoment(), needsNotes(), settles(), parseSeen(), firstRun(), tourDone(), readSeen(), markVersionSeen(), markFirstRun(), markTourSeen()` +1
- **workspaceWords.test.ts** (10)
- **workspaceWords.ts** (7) — What removing a workspace does, before it is done: agents that run there end (the daemon closes their session… · `removalText()`
- **worktree.ts** (9) — Extra `session_start` fields: agents (not shells) in a git workspace get their own worktree when that is swit… · `useWorktreeStart()`
- **zoom.test.ts** (35)
- **zoom.ts** (63) — Interface size (desktop): the whole window's web view is scaled (Tauri `setZoom`), like a · `ZOOM_STEPS, ZOOM_MIN, ZOOM_MAX, clampZoom(), stepZoom(), zoomLabel, storedZoom(), useZoom, zoomKey()`

## packages/crypto/src/
- **index.test.ts** (107)
- **index.ts** (222) — NeuralAgent E2E encryption v1 (WebCrypto only). Twin of crates/na-crypto. · `b64(), unb64(), toHex(), fingerprint(), generateStaticKey(), exportPublic(), importPrivateRaw(), interface DerivedKeys, deriveKeys(), class Session, interface ClientHello, clientStart(), hostAccept()`

## packages/protocol/src/
- **apply.test.ts** (47)
- **apply.ts** (63) — Messages kept in the conversation with Neural (`KEEP` in crates/na-daemon/src/orch.rs). · `apply()`
- **client.test.ts** (441) — A transport the test plays the daemon on.
- **client.ts** (887) — `PROTOCOL_VERSION, CV_FEATURES, interface Transport, type Connect, type ConnStatus, PING_EVERY, PING_TIMEOUT, WAKE_TIMEOUT, SEND_STALL, SLOW_UPLINK, drainedBy, REQUEST_WAIT, MAX_MESSAGE, MAX_TYPED` +8
- **cv.test.ts** (35)
- **cv.ts** (65) — A client's copy of a Claude session's conversation (or of one subagent's, see `attachCv`). · `interface Conversation, emptyConversation, fromAttach(), prepend(), applyCv(), sortTasks(), taskForTool()`
- **index.ts** (5) — `apply`
- **ownLayouts.test.ts** (71)
- **ownLayouts.ts** (69) — What makes two layouts the same. The daemon's copy may order its keys another way, and it keeps sizes as · `inPlace(), class OwnLayouts`

## packages/remote/src/
- **index.ts** (830) — Remote client for phones and browsers: the account at the relay, pairing, the relay · `localStore, interface KeyStore, memoryStore(), memoryKeyStore(), webKeyStore(), type AccountStatus, interface RelayUser, interface RelayDevice, class RemoteError, interface AccountOptions, class RemoteAccount, type LinkStatus, RELAY_PING_EVERY, RELAY_PING_TIMEOUT` +4
- **link.test.ts** (132) — Stands in for the browser's WebSocket; the test plays the relay.
- **shared.test.ts** (80) — The tab whose turn it is sees what the tab before it wrote, also when localStorage is late.
- **shared.ts** (84) — What the tabs of one browser share: small values in localStorage, and taking turns with them. · `interface Store, exclusive(), localStore()`
- **tabs.test.ts** (337) — Several tabs of one browser share one sign-in: they stay signed in while they renew it in turn or at

## packages/ui/ui/
- **index.ts** (26) — Everything, for projects that install the whole library. Copy-in projects · `useWallpaperUrl, wallpaperTile`

## packages/ui/ui/components/ai/
- **Ask.tsx** (40) — Yes and no, the same way everywhere (D125): in the agents list, in a Claude chat, on Neural's cards, on · `useYesSide, useInstead(), AllowDeny()`
- **AssistantOrb.tsx** (24) — Luna's presence in chat: the voice orb, driven by assistant state. · `AssistantOrb()`
- **Composer.tsx** (308) — Composer, SendButton and ComposerDock. · `type Attachment, interface ComposerHandle, interface ComposerProps, Composer(), SendButton(), ComposerDock()`
- **ConfirmCard.tsx** (55) — ConfirmCard: Fluid Goo's `PermissionPrompt`, controlled. · `type Decision, interface ConfirmCardProps, ConfirmCard()`
- **EmptyChatHero.tsx** (41) — EmptyChatHero: Fluid Goo's `ChatGreeting`. · `interface EmptyChatHeroProps, EmptyChatHero()`
- **Message.tsx** (111) — Messages: Fluid Goo's `ChatMessage`, `ChatAction` and `Divider`. · `interface UserBubbleProps, interface AssistantMessageProps, type Feedback, interface MessageActionsProps, UserBubble(), AssistantMessage(), MessageActions(), ChatDivider()`
- **Sources.tsx** (90) — Sources. Fluid Goo has no citation part, so these are built from its · `interface Source, SourceIcon(), Citation(), SourceCards(), SourceStack()`
- **StreamingText.tsx** (39) — StreamingText: Fluid Goo's `Markdown` (full chat markdown, dangling · `interface StreamingTextProps, StreamingText()`
- **Suggestions.tsx** (64) — Suggestions, after Fluid Goo's ChatGreeting capsules. · `interface Suggestion, interface SuggestionGridProps, SuggestionGrid()`
- **Thinking.tsx** (39) — ThinkingIndicator. · `type ThinkingVariant, ThinkingIndicator()`
- **VoiceOverlay.tsx** (177) — Voice mode (the call screen): the assistant's orb in the middle, a status word under it, and · `type VoiceState, interface VoiceOverlayProps, VoiceOverlay(), interface VoiceControlProps, VoiceControl()`
- **Waveform.tsx** (94) — Voice level as bars. With `stream` (a MediaStream from getUserMedia) the · `Waveform(), requestMic()`
- **index.ts** (14)
- **stream.ts** (98) — Streaming helpers. Networks deliver tokens in bursts (a worker batches · `releaseStep(), toWordEnd(), useSmoothText(), useStable(), useLinger(), useElapsed()`

## packages/ui/ui/components/core/
- **Activity.tsx** (59) — ActivityMark. Fluid Goo has no activity mark, so it is built from · `type Activity, ACTIVITY_LABEL, ACTIVITY_RANK, topActivity(), ActivityMark()`
- **Answers.tsx** (11) — Two buttons that belong together, in the order the person chose (lib/yesFirst.ts). · `Answers()`
- **Avatar.tsx** (29) — Avatar and AvatarStack: Fluid Goo's `Avatar` and `AvatarGroup`. · `Avatar(), AvatarStack()`
- **Button.tsx** (78) — Button and IconButton: Fluid Goo's `Button`, same props as ours. · `type ButtonVariant, type ButtonSize, interface ButtonProps, type IconButtonVariant, Button(), IconButton()`
- **Chips.tsx** (74) — Chips, ToggleChip and Pill. · `interface ChipOption, type Tone, TONE, Chips(), ToggleChip(), Pill()`
- **Feedback.tsx** (97) — States. · `Empty(), Callout(), StatusDot(), Spinner(), Skeleton(), SkeletonText(), SkeletonRow(), SkeletonList(), Kbd()`
- **Field.tsx** (82) — Inputs. · `inputClass, Field(), Input(), TextArea(), SearchField()`
- **List.tsx** (132) — Inset grouped list, after Fluid Goo's `SettingsGroup` / `SettingRow`. · `type SysColor, interface RowProps, IconTile(), List(), Row()`
- **Segmented.tsx** (42) — Segmented control: Fluid Goo's `SegmentedControl` (the liquid drop · `interface SegmentedOption, Segmented()`
- **Stat.tsx** (41) — Figures, from Fluid Goo's `Stat` parts. · `Stat(), Trend()`
- **Switch.tsx** (65) — Switch and Check. · `Switch(), Check()`
- **fluidKit.ts** (58) — Shared bits of core/: how our tones and system colours map · `FLUID_TONE, FLUID_TONE_COLOR, FLUID_TONE_TEXT, FLUID_SYS, fgTint`
- **index.ts** (12)

## packages/ui/ui/components/effects/
- **Ambient.tsx** (29) — Ambient: nothing. The place light at the top of a page came · `type AmbientMotion, interface AmbientProps, Ambient()`
- **Logo.tsx** (77) — The NeuralAgent logo from the Neural logo system "Impuls" (~/Documents/neuralmarke, frame · `markeStufe, markeSvg(), MarkDefs(), LogoMark(), Wordmark()`
- **LogoLoader.tsx** (27) — The NeuralAgent logo at work (logo system "Impuls", state `arbeitet`): the blue impulse runs · `LogoLoader()`
- **RevealText.tsx** (51) — Lines that rise out of a mask, as if set: for page titles and the one · `RevealText()`
- **Shimmer.tsx** (17) — "Working…" label with a light sweeping across it (see `.shimmer` in · `Shimmer()`
- **VoiceOrb.tsx** (74) — Voice orb: a small glass sphere with light swirling inside. Small, it is a · `interface VoiceOrbProps, VoiceOrb()`
- **index.ts** (7)

## packages/ui/ui/components/layout/
- **Page.tsx** (169) — Page, Section and BackButton, our screen frame. · `interface PageProps, PageFrameContext, Page(), BackButton(), FluidPage(), Section()`
- **index.ts** (2)

## packages/ui/ui/components/overlays/
- **ActionSheet.tsx** (115) — ActionSheet and ActionRows. Fluid Goo has no action sheet, so this is · `ActionSheet(), ActionRows()`
- **ConfirmButton.tsx** (109) — ConfirmButton, same props and states as ours (idle → armed → busy → · `ConfirmButton()`
- **ConfirmSheet.tsx** (55) — ConfirmSheet: Fluid Goo's alert `Dialog`, same props as ours. · `ConfirmSheet()`
- **Disclosure.tsx** (115) — Disclosure and InlinePicker, same props as ours. · `interface PickerOption, Disclosure(), InlinePicker()`
- **Menu.tsx** (165) — Menu: Fluid Goo's pull-down (`fg-popover fg-list`), same props as ours. · `interface MenuEntry, menuKeys(), Menu()`
- **MenuList.tsx** (94) — Menu rows: Fluid Goo's menu list (`fg-list`), same props as ours. · `menuHeight(), MENU_SURFACE, MenuItems()`
- **PromptDialog.tsx** (76) — One line of text to type, such as a new name. As fluid-goo's own, but it stays open and says why · `PromptDialog()`
- **Sheet.tsx** (230) — Sheet: Fluid Goo's Drawer and Dialog, same props as ours. · `interface SheetProps, Sheet()`
- **Toast.tsx** (102) — Toasts (D96): the app's way to raise one, on Fluid Goo's one toast stack. `FluidApp` (DesignRoot) · `type ToastTone, interface ToastOptions, interface ToastHandle, toast, Toaster()`
- **fluidParts.tsx** (55) — Shared pieces of the fluid overlays. Not exported from the package. · `usePresence(), FgPortal(), FgClose()`
- **geometry.ts** (30) — Overlays position themselves with `position: fixed`. Inside a transformed · `interface Box, frameOf(), toLocal(), pointToLocal()`
- **index.ts** (11)

## packages/ui/ui/fluid/
- **DesignRoot.tsx** (42) — Root of the app (D96): Fluid Goo's `FluidApp`. It carries the theme (from our light/dark · `DesignRoot()`
- **Wallpaper.tsx** (47) — The wallpaper behind the window and the phone (R9), drawn as the first child of `FluidApp`: · `wallpaperTile, useWallpaperUrl(), Wallpaper()`

## packages/ui/ui/lib/
- **agentMarks.test.ts** (52) — Agents of the catalog that show the terminal symbol, each with its reason (no usable mark, not allowed, …).
- **agentMarks.ts** (159) — The real marks of the agent CLIs, as plain data: paths on a 24-unit grid and their colours. No React and no · `type MarkColor, interface MarkShape, interface AgentMark, AGENT_MARKS, type AgentMarkId, agentMarkId(), type MarkTone, markFill(), agentMarkSvg()`
- **aiLight.ts** (21) — The AI light for this surface (design.ts): what was chosen in Settings, else the default of the desktop or · `useLight(), useAiLight()`
- **chrome.test.ts** (47)
- **chrome.ts** (64) — Pure rules behind the phone chrome (keyboard, hide-on-scroll, toasts), kept free of · `type KeyboardPlatform, interface ViewportSample, interface KeyboardState, KB_MIN, keyboardState(), detectPlatform(), neighbour()`
- **cn.ts** (5) — Joins class names, skipping falsy values. No merging: components never need to override their own classes. · `cn()`
- **design.test.ts** (62)
- **design.ts** (166) — The look of the app (D96). NeuralAgent is drawn with Fluid Goo (the `fluid-goo` package); the · `FLUID_ACCENTS, type FluidAccent, fluidAccentColor, type RunBarLight, type EdgeLight, interface AiLight, RUN_BAR_LIGHTS, EDGE_LIGHTS, AI_LIGHT_DEFAULT, AI_LIGHT_PHONE, AI_LIGHT_OFF, RUN_BAR_OF, type ChosenLight, aiLightOf()` +11
- **focus-trap.ts** (63) — Keyboard focus for sheets, dialogs and menus: Tab stays inside while open, · `focusableIn(), useFocusTrap()`
- **haptics.ts** (18) — One haptics API. Web: navigator.vibrate (Android Chrome; iOS ignores it). · `type Haptic, haptic()`
- **holdPresses.test.ts** (33) — A click as the window hears it: `inside` a dialog or not, by hand (detail 1) or by a key (0).
- **holdPresses.ts** (24) — The buttons of an open dialog changed sides (the choice was made in another window): a click on its way to · `HOLD_MS, holdPresses()`
- **hooks.ts** (40) — `useKeyboard, keyboardNow, DESKTOP, useMediaQuery(), useDesktop, useFinePointer, useReducedMotion, useKeyboardOpen(), useLatest(), MOD_KEY`
- **keyboard.ts** (97) — The on-screen keyboard, once for the whole app (C3): one listener set feeds a tiny store, · `keyboardNow, useKeyboard()`
- **layers.test.ts** (14)
- **layers.ts** (96) — Overlay stack for sheets, menus, context menus, search, lightboxes. · `closedOnTop(), isTopLayer, openLayerCount, useLayer()`
- **motion.ts** (60) — Motion vocabulary. The dashboard grew 14 hand-typed spring pairs; they all · `SPRING, squashFor(), type SpringName, EASE, rise(), prefersReducedMotion()`
- **navigation.tsx** (132) — Phone navigation: where "back" goes, and how pages move. · `interface NavBack, NavBackProvider, useNavBack(), PUSH, NavPage()`
- **neuralmarke.ts** (140) — Kopie des Zeichners aus ~/Documents/neuralmarke (src/marke.mjs, Logo-System „Impuls“), nur mit Typen. · `FARBEN, ZUSTAENDE, type Zustand, type Stufe, type Geruest, type SvgOpt, STUFEN, stufeFuer, geometrie(), zeitplan(), CSS, svg(), HUB, AGENT`
- **surface.tsx** (105) — Surface: where overlays portal to and which layout mode applies. · `type LayoutMode, Surface(), useLayoutMode(), usePortalTarget(), surfaceHeight(), useSurfaceHeight(), useKeyboardInset(), ShellProvider, useShell()`
- **tokens.ts** (103) — JS side of the tokens, for canvases, SVG and inline styles that cannot use · `color, GLOW, TAG_COLORS, SERIES, AMBIENT, type AmbientName, AMBIENT_POSE, SIGNALS, type Signal, PLACES, type Place, ACCENTS, type Accent, GLASS_LEVELS` +6
- **wallpaper.test.ts** (16)
- **wallpaper.ts** (63) — The wallpaper behind the window (R9): nine design renders from the Fluid Goo library (Blender, · `WALLPAPERS, type WallpaperId, wallpaperOf, wallpaper, useWallpaper, setWallpaper()`
- **yesFirst.ts** (43) — Where the yes stands, in every dialog, form, sheet, permission card, the Agents page and the phone (D125, D12… · `type YesSide, inOrder, putInstead()`

## scripts/
- **android-dev.sh** (16) — Local relay (test sign-in; real FCM if NA_FCM_SERVICE_ACCOUNT names a service account file) and a throwaway d…
- **changelog.d.mts** (20) — Types for scripts/changelog.mjs (imported by apps/web/vite.config.ts). · `interface ChangelogGroup, interface ChangelogRelease, CHANGELOG, GROUPS, parseChangelog(), readChangelog(), findRelease(), releaseMarkdown(), cutRelease()`
- **changelog.mjs** (124) — CHANGELOG.md as data. Used by the web build (changelog.json + the /changelog page), the release · `CHANGELOG, GROUPS, parseChangelog(), readChangelog, findRelease, releaseMarkdown(), cutRelease()`
- **changelog.test.mjs** (51) — node --test scripts/changelog.test.mjs (part of `pnpm test`)
- **check-docs.mjs** (101) — Docs guard: keeps the agent-facing docs pointing at things that exist.
- **check-public.mjs** (144) — What a public repo must not carry, and must not promise (part of `pnpm check:docs`, runs in CI): · `privateThings(), shelvedNames(), shelvedInCode(), ownRunners(), check()`
- **check-public.test.mjs** (101) — The probes of check-public.mjs: what it must find, and harmless text it must leave alone.
- **check-tokens.mjs** (52) — Design contract check: app code uses design tokens only (packages/ui/DESIGN-CONTRACT.md).
- **codemap.mjs** (120) — Generates docs/CODEMAP.md: one line per code file with its purpose (first doc comment) and its
- **daemon-smoke.mjs** (124) — End-to-end smoke test for neuralagentd over its local WebSocket.
- **desktop-start.mjs** (88) — Does the Linux desktop app start and show its window? Runs in CI on a virtual screen:
- **e2e-remote.ts** (587) — End-to-end test of remote access: a local relay (test login), a daemon that signs in to it,
- **gen-protocol-index.mjs** (11) — Writes packages/protocol/src/gen/index.ts re-exporting every ts-rs generated type.
- **macos-permissions.sh** (154) — NeuralAgent and macOS permissions (TCC), from a terminal. See docs/notes/system-integration.md. · `pane_url(), json_get(), signature(), status(), check(), setup()`
- **release-collect.mjs** (64) — Release CI: picks one platform's build outputs, gives them stable names and writes the part of
- **release-publish.mjs** (59) — Release CI: uploads every collected file to the relay and then publishes the merged manifest.
- **set-version.mjs** (50) — Sets the release version everywhere it lives: the Cargo workspace (daemon, desktop app, relay;
- **site-pictures.mjs** (432) — Every picture and film of the website, rendered from the real app (its /demo/ frame) and the demo's own site …
- **stage-daemon.mjs** (19) — Copies the release daemon to where the Tauri bundle picks it up as a sidecar

## scripts/dev/
- **call-test.mjs** (148) — Synthetic call against the daemon: streams 16 kHz wavs as a microphone would (real time),
- **call-web.mjs** (193) — Call start timeline in a real browser: taps "Call Neural" N times and prints, per call, when
- **chat-scroll.mjs** (280) — Does a long chat hold still under the reader? The built desktop UI against the made-up daemon of
- **conn-repro.mts** (210) — Repro harness for the phone's "Reconnecting to the daemon…": local relay (test login) + throwaway
- **daemon.mjs** (128) — Talk to a test daemon from the command line (requests, sessions, Neural, usage).
- **env.mjs** (124) — A throwaway test environment for UI work: a test daemon (own NEURALAGENT_HOME) + the desktop
- **eyes.mjs** (534) — Eyes and hands for agents in the REAL app window on macOS (apps/desktop/src-tauri/src/eyes, · `homeOf, ui(), build(), parseAction(), parseKey(), attach(), sheet(), startApp(), stopApp(), notNew(), up(), down(), restart(), firsts()`
- **fake-cli.sh** (9) — Stand-in agent CLI for screenshots: ignores its args and gives a plain shell, so the daemon
- **fake-llm.mjs** (78) — Fake OpenAI-compatible streaming chat endpoint, so Neural answers without a real model.
- **install-local.sh** (44) — Installs a locally built NeuralAgent.app over /Applications and restarts app + daemon. · `pid()`
- **launch.mjs** (177) — Frame series of the launch sequence (a cold start) on each surface, to check that it is one
- **lib.mjs** (302) — Shared helpers for the dev/test tools in scripts/dev: repo paths, a safe test-daemon home, · `ROOT, DEV, sleep, DEFAULT_HOME, DEFAULT_VITE_PORT, realDataDir(), testHome(), daemonBin, relayBin, daemonInfo, readState, waitForFile(), connect(), redact` +17
- **montage.mjs** (12) — One labelled contact sheet from many screenshots (cheaper to review than many images).
- **neural-e2e.mjs** (202) — End-to-end check of Neural v2 against a test daemon and the scripted fake LLM (no model quota).
- **neural-smoke.mjs** (96) — Short smoke test of Neural v2 with a REAL model (costs a few cents). The test daemon must have
- **open-files.mjs** (124) — How many files and connections does the service keep open, and do they go away again?
- **perf.mjs** (487) — Does the app get slower the longer it is open? This makes the time visible without waiting for it:
- **phone-check.mjs** (127) — Click tests of the phone app: the web remote in WebKit (iPhone) and Chromium (Android), by finger, against a
- **phone-usb.sh** (77) — The phone UI of a test instance on a real Android phone over USB, without the relay: the phone's · `say(), die(), json(), up(), start(), stop()`
- **prod.mjs** (40) — The desktop production build (dev.html entry) served with the app's own CSP header, so the
- **seed.mjs** (109) — Demo data for screenshots in a test daemon: four workspaces, stand-in Claude/Codex/Gemini · `SPINNER, seed()`
- **shot.mjs** (158) — Screenshot driver for the desktop UI (dev.html) against a test daemon, at standard sizes in
- **subagent-fixture.mjs** (153) — Fake Claude Code conversation with background work, for the subagent screens (D65): a main · `IDS, writeFixture(), live()`
- **test-app.sh** (200) — A second, real NeuralAgent next to the installed one: "NeuralAgent Test" (identifier · `die(), say(), json(), comm_of(), alive(), protected(), app_exe(), verify(), term(), app_pid(), cmd_build(), cmd_start(), cmd_stop(), show()` +1
- **ui-check.mjs** (52) — The UI check of CI, and of a change before it is done: starts its own environment, opens every
- **web-push.mjs** (132) — Web Push in Chromium: the web remote (/app) against a local relay (test sign-in) + daemon, with
- **web-remote.mjs** (134) — The web remote (/app, also what the Android app loads) in a browser against a local relay
- **web-tabs.mjs** (209) — Two tabs of one browser stay signed in: the web remote (/app) and the admin area against a local relay
- **wv.mjs** (21) — Evaluate JS in the Android app's WebView over raw CDP and print the result + recent console.

## scripts/dev/ask/
- **check.mjs** (1817) — Attacks on a yes to an agent: everything here once let something run that nobody had read, or
- **cli.mjs** (186) — Stand-in for the Claude CLI: draws its dialogs like the real one, fires the real hooks, and
- **kit.mjs** (277) — The stage for the checks of a yes: a test daemon with stand-in Claude sessions (cli.mjs), the UI · `connect, sleep, HOME, PORT, alone(), stage(), extra(), end(), frozen(), ctl, logs(), waitLog(), answers, yes` +21
- **pdf.mjs** (64) — A PDF of a project whose link leads to a page that wants the whole window: the file has to come back, and the
- **real.mjs** (246) — The dialogs of the REAL Claude Code CLI against the card's rules, without an account: the installed

## scripts/dev/eyes/
- **bar.mjs** (62) — The prompt bar and its card as the eyes' checks use them (checks/prompt, pickers, permission). · `sleep, standIn, stageOf, inBar, words, focused, typesOn(), chat(), clear(), gone, picture, paste, inBackground()`
- **check.mjs** (165) — Click tests in the real Mac window: every fault that was found there once stays found.
- **inside.mjs** (12) — For click tests: states of the computer that a test cannot (or must not) really bring about: an account, an · `inside, ask, say`
- **metrics.mjs** (127) — Numbers from a film: what moved, flashed, jumped or came late. Pure functions (tested). · `tiles(), changes(), flashes(), jumps(), longest, measure(), compare()`
- **metrics.test.mjs** (40)
- **page.js** (221) — Runs inside the app's page (sent with `eval`): finding elements, watching boxes, the audit.
- **stage.mjs** (87) — Fills a test home with stand-in agents (no model, no account): workspaces with one agent and a
- **talk.mjs** (169) — Writes into an agent's transcript on the stage, as the CLI would: words, steps, pictures, subagents. · `writer(), png(), LOOK, ROW, still, leap, rises, way, chat(), there(), press(), scrollTo()`

## scripts/dev/eyes/checks/
- **about.mjs** (127) — About and updates: release notes, an update that comes, fails and goes on, the way back into the tour. · `cases`
- **agents.mjs** (365) — The Agents page: who asks is answered here. A row that was away can be answered when it comes · `cases`
- **changes.mjs** (152) — The changes drawer: from the bar and from a file, its diffs, refresh, and an agent's own worktree. · `cases`
- **chat.mjs** (415) — Reading a chat: nothing the reader did not ask for moves the words before them. · `cases`
- **files.mjs** (597) — The Files pane: a folder like Finder's, a file beside or in place of it, the editor that loses · `choose(), cases`
- **firstrun.mjs** (215) — The first minutes: the tour over a filled window, the welcome screen without a project, and a service that do… · `cases`
- **keys.mjs** (326) — Who has the keyboard: what is on top, and always what is seen. A shortcut never reaches a pane that is covere… · `cases`
- **palette.mjs** (162) — The command palette (cmd+K): comes up whole, finds, goes there, and leaves nothing behind. · `cases`
- **panes.mjs** (417) — The wall: split, close, zoom, divider, dragging a pane. A pane is one thing: it is never built again, · `FRONT, tiles, focused, rest, onceTogether(), go, cases`
- **permission.mjs** (466) — What Claude asks, on the bar: a tool, a change, a plan, questions, the CLI's own menus, tight places. · `cases`
- **pickers.mjs** (269) — What the prompt bar opens: the `/` and `@` lists, mode, model, context, usage, tasks, rewind. · `cases`
- **pictures.mjs** (224) — Pictures in the chat, the viewer over it, and the switch between chat and terminal. · `cases`
- **preview.mjs** (196) — The preview: a page beside the agents, from a server of our own. · `cases`
- **prompt.mjs** (272) — The prompt bar: typing, drafts, attachments, dictation, the queue. · `cases`
- **settings.mjs** (611) — Settings: the window and every section in it but Voice (voice.mjs) and About (about.mjs). · `title, isOpen, open(), shut(), rests, says, question, answered, pick, yes, press, cases`
- **shell.mjs** (483) — The window: start, the first time of every place, sidebar and narrow window, interface size, light and dark. · `PLACE, wholeAllTheWay(), rest, FLOAT, leaves(), inPlace, comesAsOne(), cases`
- **sidebar.mjs** (309) — The sidebar: pages, workspaces and their agents, the menus of its rows, search, Add workspace, the account. · `cases`
- **steps.mjs** (281) — What Claude did: rows that open under the line that was pressed, runs that fold, subagents and what they wrot… · `cases`
- **tabs.mjs** (225) — The workspace's bar: tabs, their dialogs and menus, Layout, New agent, the branch. · `AGENT, STOP, inPane, calm, whole, cases`
- **terminal.mjs** (137) — The terminal: its menu, its text, the keyboard, what a new size does. · `cases`
- **trees.mjs** (143) — The end of an agent's own folder (its git worktree): the row over the prompt bar, the question when it · `cases`
- **usage.mjs** (120) — The Usage page: what is left of the plan, the cost, the rankings, the token table. The figures come · `cases`
- **voice.mjs** (152) — Voice: the section, the recent dictations, and the call screen that "Hey Neural" opens. · `cases`
- **workspaces.mjs** (141) — Adding a workspace: folders, a new folder, another computer; removing one. (Nothing real is reached.) · `cases`

## scripts/dev/macos/
- **build.sh** (14) — Builds the macOS input/window helpers into scripts/dev/macos/bin (git-ignored).
- **click.swift** (11) — Clicks at screen point x y (top-left origin), optionally moving there first for hover.
- **hold.swift** (16) — Holds Option+Space for N seconds (posts real key events, like a user would). · `key()`
- **holdf5.swift** (8) — Holds F5 for 2 s (the alternative dictation shortcut).
- **move.swift** (5) — Moves the mouse to screen point x y (hover tests).
- **sink.swift** (19) — A plain text window that takes focus, then writes what was typed into it to a file and quits.
- **winid.swift** (9) — Prints the window id(s) of an app by owner name, for `screencapture -x -o -l <id>`.

## scripts/dev/perf/
- **build.mjs** (13) — The desktop UI built once into a folder, for tools that serve it themselves (perf.mjs, chat-scroll.mjs). · `buildUi()`
- **daemon.mjs** (347) — A synthetic daemon for performance runs: it speaks the client protocol (packages/protocol) over a · `class Conversation, makeState(), class FakeDaemon`
- **webview.mjs** (51) — Starts perf/webview.swift (compiled on first use) and talks to it. · `memoryOf(), openWebView()`
- **webview.swift** (51) — The system's own WebView (what the Mac app runs in) without an inspector, for `perf.mjs memory`.

## scripts/dev/phone/
- **checks.mjs** (796) — What the phone has to do, by finger. See phone-check.mjs for how a case is written. · `cases`
- **device.mjs** (217) — A phone in a browser: WebKit as an iPhone (home screen app), Chromium as an Android phone. Taps are trusted t… · `class Phone`
- **env.mjs** (144) — What a phone needs to have something to talk to: a relay with the test sign-in, a test daemon that is signed … · `HOME, buildRemote(), up(), down()`
- **shots.mjs** (94) — Every surface of the phone as a picture, for the eye: `phone-check.mjs shots <dir> --size … --scheme dark,lig… · `shots()`

## scripts/dev/scenes/
- **alerts.mjs** (26) — Settings → Notifications: sound, notification, both or nothing for this device.
- **atwork.mjs** (255) — The app at work: workspaces whose panes hold believable content (long chats, a Codex screen, a dev · `makeWork()`
- **browser.mjs** (58) — The browser pane (BrowserPane.tsx, Fluid Goo's BrowserFrame): an empty pane's "Preview", then a
- **call.mjs** (22) — Call Neural in the browser with a fake microphone and log the call states.
- **changes.mjs** (68) — The changes sheet (components/ChangesSheet.tsx): a workspace's git changes in the kit's
- **claude-images.mjs** (91) — Pictures in the Claude view: a Read of an image, an MCP screenshot, two reads folded into a
- **claude-kit.mjs** (104) — The Claude Code kit parts that follow what the CLI wrote, from a recorded-shape transcript (no · `scene()`
- **claude-live.mjs** (129) — The Claude chat against a REAL Claude CLI: what shows, and when, after a message is sent. · `scene()`
- **claude-pin.mjs** (153) — Does the Claude chat stay pinned to the bottom when you send? Against a REAL Claude CLI (see · `scene()`
- **claude-states.mjs** (674) — The Claude chat view in every live state, so a redesign can be judged with moving data. · `scene()`
- **claude-upload.mjs** (89) — A big chat attachment goes in pieces (feature `upload_pieces`): the chip fills with the · `scene()`
- **desk-lights.mjs** (69) — The macOS window buttons over the sidebar head (W10), checked without a real window.
- **desk-round.mjs** (358) — The desktop details of the 2026-12-10 audit (research-local/round-2026-12-10/audit.md), one step
- **files.mjs** (233) — Files explorer (components/files): a project's folder, code, Markdown, a big log, a picture and
- **fluid-claude.mjs** (137) — The Claude view with a bit of everything (stage 2 of the fluid design, D94): the owner's
- **home.mjs** (6) — The start page after load. Usage: node scripts/dev/shot.mjs home
- **nav.mjs** (71) — Navigation chrome: Settings (with Remote access and MCP servers inside; phones: the Settings
- **neural.mjs** (41) — Neural v2 (D61–D64): the conversation with proactive reports and an Allow / Deny card, the
- **pages.mjs** (60) — Tour of the main pages. Seed first (env.mjs up --seed [--llm]).
- **phone.mjs** (67) — Phone shell (components/phone): the four tabs, the pages the phone router pushes, an agent's
- **settings.mjs** (78) — Settings: the section list (desktop: the dialog with its list; phones: the Settings tab), search,
- **subagents.mjs** (130) — Subagents and background work in the Claude view (D65): cards in the transcript, the
- **system.mjs** (44) — Settings → System (D58-D60): permissions, the guided setup, autostart, long tasks and the service.
- **termtext.mjs** (66) — The terminal's text as plain text (TerminalText.tsx, a Fluid Goo Drawer): from a terminal pane's
- **tour.mjs** (351) — The welcome tour and "What's new" (components/tour, lib/tours.ts, lib/whatsNew.ts).
- **workspace-feel.mjs** (251) — What a still of the workspace cannot show (W4, W5, W7 of research-local/round-2026-12-10):
- **workspace-flow.mjs** (232) — The workspace, driven by hand: split, the launcher of an empty pane, zoom, a divider drag, swap
- **workspace-hosted.mjs** (82) — Panes whose content has its own toolbar (W8, W9): a preview (the address row is the pane's
- **workspace-wall.mjs** (186) — A wall of N panes (default 16) in a workspace of its own ("wall-N"), mixed chat and terminal · `makeWall(), openWorkspace(), frames()`
- **workspace.mjs** (65) — The workspace view: split panes (Gemini + Claude), the focused pane, a pane's Chat/Terminal
- **ws-menu.mjs** (55) — Desktop sidebar workspaces: the right-click menu, renaming in place, moving a workspace and the
- **zoom.mjs** (38) — Interface size (desktop): the setting in Settings → Appearance and the "120%" that shows while

## scripts/net/
- **cargo-run.sh** (8) — Cargo starts every program through this (.cargo/config.toml): test programs run under the network
- **guard.mjs** (80) — The network guard: no test talks to anything but this computer. Runs a command, lets it reach
- **guard.test.mjs** (91) — The guard itself: an attempt to leave makes a run red although the code hides the error and ends
- **self.mjs** (11) — `import "./net/self.mjs"` as a script's first import: the script runs under the network guard, however
