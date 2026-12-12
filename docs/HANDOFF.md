# Handoff

Current state for a fresh session. Start with [../AGENTS.md](../AGENTS.md) (rules, routine), then
[CODEMAP.md](CODEMAP.md) to find files. Progress and the owner's checklist: [STATUS.md](STATUS.md);
plan: [PLAN.md](PLAN.md); decisions: [DECISIONS.md](DECISIONS.md). Older handoffs:
[archive/HANDOFF-2026-10-30.md](archive/HANDOFF-2026-10-30.md) and git history of this file.

## Website rebuild on Fluid Goo 0.20 (2026-12-12)
Done (committed on main): landing, features, security, download, changelog, legal, 404 and the admin
rebuilt on the site kit (D102, [notes/website.md](notes/website.md)); the old site foundation is deleted.
**The owner approved the new site (2026-12-12): deploy it with the joint 0.7.1 release + deploy.**
- fluid-goo 0.20.0 is published on npm (2026-12-12); `apps/web`, `packages/app`, `packages/ui` depend on it,
  the lockfile is committed, the TEMP tarball override is gone (`apps/web` builds from a clean checkout).
- Open: the running live frame does not restyle when the theme is switched after boot (reload needed);
  the admin was only tested with `/admin/?mock`, not against a real relay; the Features posters are small
  on desktop; "Neural" remains in the changelog history and the privacy wording by design.

## After 0.7.0, 2026-12-11 night (done locally, not pushed/released)
**Next release: 0.7.1 (owner's choice). Release AND deploy only together, once every session is done
(owner: "alles später, absprechen, wenn alle fertig sind").** Blocker: the website-rebuild session
("Nural Agent Landingpage im Fluid-Goo-Stil") has apps/web on fluid-goo 0.20 (TEMP override in
pnpm-workspace.yaml/pnpm-lock.yaml, uncommitted; never commit them); it publishes 0.20.0 to npm and commits the
lockfile at the end of its round, and the new site must not go live before the owner has seen it. Before 0.7.1:
ask that session (SendMessage) whether it is done; then release from main and deploy. If the site is still not
approved, build the deploy from a worktree with `git checkout 3e0cda2 -- apps/web`, but first re-apply this
round's apps/web changes (`git log 3e0cda2..main -- apps/web/src/remote apps/web/app`, e.g. 3c3b548 widgets
snapshot in Remote.tsx). The app packages were checked on npm 0.19.0 in a clean worktree (typecheck, 347 tests,
tokens) and the test app was built from it.

Items R18–R24 of `research-local/round-2026-12-11/issues.md`, lane reports `G`–`L`, decisions D101,
commits `445f9c9..HEAD`. Checked in the browser, the test app and the Android emulator only (Pixel
launcher, API 36): not in the owner's real window, not on a real phone.
- R18 screen corners: own setting (Auto + radius) + native Android corner; Auto fixed.
- R19 switching: kept workspaces (12 agents / 6 tabs / 3 workspaces), fresh panes in final state.
- R20 lag: frame-batched store, spinner ticks throttled in the daemon, claude-view word-only updates
  (about 4x less traffic). Visible-window GPU numbers in the real WKWebView not measured.
- R23 widgets: four Android variants, glance data messages, app snapshot. Glances only reach phones with
  notifications on; Plan limits opens the app home; not seen on other launchers.
- R24 notifications: only agents driven from that phone (mine/all/none), `by` from the daemon.
- Also: stale "needs you" fixed (ask tracking per asker/tool, idle reminder); the owner's daemon was still
  0.6.0 because the app swaps the service only when no agent runs (restart in Settings → System).
- Landing, admin and site pages were rebuilt on Fluid Goo 0.20 in the same stretch (see git log).

Needs to ship: **relay deploy** (notify scope, `PUT /api/me/notify`, glance forwarding, web remote UI);
**desktop release** (`by`, glances, spinner throttle, status fix, kept workspaces); **APK** (widgets,
native screen corner; old APKs keep working with the guess). Any mix of old and new is safe.

Open:
- R21/R22 (composer light as a big blurred rectangle, wrong radius on two lines) did not reproduce in
  the browser; only in the real WKWebView. Suspect: the SVG mask is not repainted after a resize.
- `Composer`/`Transcript` memo needs stable `useChatSession`/`useGate` first; `App.tsx` and
  `DesktopApp.tsx` still subscribe to the whole state.
- Library asks (fluid-goo): `useGooUnion` forces layout every render; a light already on at mount should
  not pour; re-measure when `--fg-ai-radius` changes; WebView counted as standalone.
- Suggestion: show "service is older than the app" with a restart button.
- WARNING: another session (landing round) has an uncommitted TEMP override in `pnpm-workspace.yaml` and
  `pnpm-lock.yaml` to a local fluid-goo 0.20 tgz. Never commit those two files (nor `ci.yml`).

## Released 0.7.0 (2026-12-11)
Both fix rounds below and the whole Fluid Goo redesign shipped as **0.7.0**: tag `v0.7.0`, release run
48859898980 green on all platforms, `/api/releases/latest` = 0.7.0; relay + website deployed from a clean
v0.7.0 worktree (build `0.7.0+mxje0nob`, rollback tag `neuralagent-relay:prev` = 0.6.0). Pre-release review
(`research-local/round-2026-12-11/release-review.md`): ship; low items left: `SessionSeen` has no policy rule,
two writers on one upload part file, same-millisecond attachment rename overwrites, abandoned uploads not
audited. Not done: a real `/loop` run. Fluid Goo branch `neuralagent-redesign-fixes` (17 commits) not merged or
published (owner: later, the app runs on npm 0.19.0). Left uncommitted on purpose (not ours, owner said
leave them): `.github/workflows/ci.yml`, `scripts/dev/phone-usb.sh`.

## Owner's fix round, 2026-12-11 (done, released in 0.7.0)
Material (git-ignored): `research-local/round-2026-12-11/` (`issues.md` R1–R17, lane reports
`A`–`F`, shots, `B/calm.mjs` measurement scene). Decisions: D100. Commits `8e9e680..HEAD`.
- **Done**: R1/R2 AI light = library default, run bar and thinking line in chat panes, phone island
  shows the step; R3 calm tab/workspace switch (kept tabs: 4 tabs / 12 terminals); R4 New tab dialog
  and richer empty pane; R5 no text selection on right-click, menu under the tab; R6 no scrollbar
  flash in menus (menuFit); R7 centred pages; R8 Add workspace lists folders in the dialog; R9 nine
  optional wallpapers; R10 monochrome Settings glyphs; R11 palette keeps its size; R12 no scrollbars
  while the shell animates.
- **Checked**: browser only (headless WebKit, Vite dev build), not the real Tauri window:
  `pnpm typecheck`, `pnpm test`, `lint:tokens` green; scenes `workspace-flow`, `workspace-feel`
  (new-tab step now picks "Empty tab"), `claude-states`; frame numbers in `B-report.md`.
- **Open**: real WKWebView (overlay bars may flash once when `data-na-settling` ends: then use
  opacity only), NSOpenPanel button, real Claude turn and "Done" end of a run, phone, a wall of
  working panes, Windows. A workspace switch still remounts its view (100–140 ms; keep the last
  workspace mounted is the next step). Run bar on error has no Retry. `AddWorkspace.tsx` and
  `NeuralPage.tsx` still use coloured icon tiles. Two web tests ("only N events in 40 s") are
  timing-flaky under load.
- **Part 2 (R13-R17, commits `1f1734a..HEAD`)**: the AI light never depends on focus; Settings →
  Appearance → AI light has run bar / message field / pane edge on their own (all on by default,
  old value migrates); the working pane's edge, its spinner ring and the run bar wear the
  Intelligence colours; run bar spacing and top fade (R16); more than 4 working panes: resting
  ones keep the light, drift stands still (`claude/lightBudget.ts`, `DRIFT_BUDGET`); chat panes no
  longer re-render on every daemon event (`lib/shellSlots.tsx`, 9 panes 243 -> 18 renders/s);
  R17 traffic lights x 24 / y 33, sidebar head padding 29. Decisions: D100 amendment.
  Checked: headless WebKit scenes and fps (`E/measure.mjs`), Accessibility positions of the real
  test window for the traffic lights (no real screenshot: no screen-recording grant).
  Open: real-window look at the lights and the traffic lights; owner decision whether the drift may
  stand still in big walls (else raise `DRIFT_BUDGET`, about 40 fps at 9 panes in headless WebKit).
- **Fluid Goo gaps** (fix upstream, no release without the owner): AppShell frame does not clip
  the sliding column; Tabs/NavList/AppShell labels are selectable; `.fg-list__drop` adds scroll
  overflow; CommandPalette's SourceMorph resize should be optional; GlassGroup animates buttons
  removed before the first paint; no `AgentRunBanner` export; `AgentMessage` has no empty
  thinking mode; FluidApp has no background prop (wallpaper is a layer).

## Owner's fix round, 2026-12-10/11 (done, released in 0.7.0)
The owner tried the redesign and dictated 21 screenshots of problems; an auditor found 35 more.
Everything is in `research-local/round-2026-12-10/` (git-ignored): `issues.md` (owner's IDs W1–W11,
C1–C5, S1–S6, P1–P5), `audit.md` (A1–A35), lane reports `W`, `C`, `S`, `P`, `T`, `D2`, `P2`
`-report.md` with before/after shots. Decisions: D99. About 75 local commits since `725f318`.
- **Done** (the orchestrator looked at after-shots of W1–W3, W6, W11, A1, A2, C4, S6, P2, P3,
  P5; the rest per the lane reports): panes as sidebar tiles (no blue frame, glass capsule controls, concentric
  lights), launcher without prompt field and with real logos (`components/AgentLogo.tsx`), no
  pointer focus rings, menus without scrollbars, toasts that never cover controls, Settings
  corners and opening lag, Usage loading, Discord card, Agents list light, phone popovers and
  dialogs, phone terminal prompt field + short key row, the phone's black box, the chat: sent
  message at once, stays pinned to the bottom, every pane has its composer, question card with
  the composer as one piece, failures say why. Uploads in pieces up to 1 GB (files and chat
  attachments, cancel deletes the part file), checked with 300 MB.
- **Partly / open**: C3 kit parity: advisor, ultracode, Ctrl+B/T, `/rename`, `/loop` and workflows
  in the tray are wired (loops/workflows checked with recorded transcript shapes only; tray Stop
  only shows a message); not wired: `/resume` picker, `/btw`, Changes panel, kit settings panel
  (would write the global Claude config). A12: the kit's mode/model pickers stay bottom sheets on
  touch (no prop). Tab switch still has one ~75 ms frame (WorkspaceView mounts the chat of the
  tab); going back to a 9-pane workspace 139–164 ms. A22 (blank terminal on the phone) not
  reproduced, mitigated. While offline, the palette's "Add workspace…" and ⌘N still offer.
  Phone push stays generic (bodies are not sealed; sealing needs relay + both clients).
- **Owner decisions pending**: pick a sound set (Glass default, Drop, Bell; WAVs in `S/sounds/`);
  W10 traffic lights (`trafficLightPosition {x:21, y:30}`) must be checked in the real window.
- **Not seen**: a real phone, the PWA, Android WebView, a macOS notification banner, the sounds.
- **Caution**: lane C's `/advisor` test rewrote the owner's `~/.claude/settings.json` (model,
  advisorModel; restored to "opus"/"fable" from reads, no earlier copy). Real-CLI tests must never
  run config-writing commands and must diff that file before/after. Test daemons used to post to
  the owner's real Discord (now off in seeds and the owner's test homes).
- **Test instances**: the test app "NeuralAgent Test" (`scripts/dev/test-app.sh
  build|start|stop|status`, home `/tmp/na-testapp`, guards in `test_instance.rs`; stopping it ends
  its agents); browser env `/tmp/na-live` on :1490 (clean env, real agents); the owner's demo
  env `/tmp/na-demo` on :1470. Phone over USB: `scripts/dev/phone-usb.sh start` (Vite :1420 +
  `adb reverse`, page opened on the phone; no relay). Phone fixes reach real phones only with a
  website deploy; the daemon parts with an app release (ask the owner for the version).
- **Phone pinning**: checked at 390 px with a real CLI (7 sends, no jump button; a send from
  higher up brings the view down). Each send starts about 155 px above the end and glides down.
- **Before a deploy or release**: review lane C's edits outside its lane (`core.rs`, `policy.rs`,
  `audit.rs`) and the chat upload path (any file type up to 1 GB from a remote device; how the
  upload id becomes a file name); run the web build and `pnpm --filter @neuralagent/web test`;
  run a real `/loop` (the changelog promises it, only recorded shapes were checked).
- **Requests nobody picked up**: ClaudeView's terminal mode should pass `glass={!phone}` to
  TerminalView; `lib/agentReason.ts` `isNoiseLine` lets wrapped hook calls through
  ("o/Documents/…/neuralagentd h"); `launch.mjs`, `web-remote.mjs`, `web-push.mjs`,
  `conn-repro.mts` should start daemons with `cleanEnv`; the phone should use TerminalView's new
  `onReady` instead of its DOM watcher; move `installFocusRings()` from `StartMoments.tsx` into
  `App.tsx` or `lib/`; keep a failed agent's hook error on the session (without Neural nothing
  says why it failed).
- **Test app note**: its service copy lives in `~/Library/Caches/dev.neuralhub.neuralagent.test/`
  (in `~/Documents` macOS asked for Documents access after every rebuild and the service hung in
  dyld's `open()` until someone clicked).
- **Flaky**: `apps/desktop/src-tauri/src/service.rs` `app_host_ends_on_stop` failed once in four
  full runs (not touched this round).
- Fluid Goo gaps found (fix on the library branch, release only with the owner's go): Dialog
  clips at 34 px under 20 px glass, desktop menus capped at 360 px, square right-click ring, the
  light cannot read a `min()` radius, pickers forced to sheets on touch, tray rows without Stop,
  code editor ring on any focus, SessionList blocks Esc in row menus, error pulse replays on mount.

## Redesign on Fluid Goo (D96), in progress (started 2026-12-09)
The owner's order: autonomous, no time limit, across usage limits; keep this section current and
carry on (no `/clear` stop). Plan, principles, build rules: [notes/redesign.md](notes/redesign.md).
Maps for this round (git-ignored): `research-local/redesign/library-map.md` (Fluid Goo 0.19 for a
consumer), `research-local/redesign/app-map.md` (every screen, navigation, data, test tooling).
Reference pictures: `research-local/redesign/ref/library/` (the library's mockups: the acceptance
bar, compare side by side) and `ref/before/` (the app before).
Owner's answers (2026-12-09): library bugs are fixed in `~/Documents/fluid-goo` on a branch, npm
release only with their go; scope = the apps (desktop, phone remote, Android), landing page later;
agents may commit locally (no push, no release); never touch the running installed app.
**State on 2026-12-09 (evening): every screen in scope is rebuilt and checked in test browsers;
nothing is pushed, released or deployed.** Not seen by anyone yet: the real Tauri window, a real
phone, the installed PWA (see "What is left" below). `/admin` and the website (landing page, demo
stage) are not migrated: they are the next round, and they keep the remaining old `@neuralagent/ui`
parts and `lib/theme.ts` schemes alive.
The bullets A to R below are the build agents' reports. Fixed since they were written: the phone
nav bar spacer, the composer's light, `useUi().sidebarPinned`, `session_seen` from the pane and
the phone, the `.cv-scroll` scene selector, the serif face and the `--cv-*` tokens, the native
window colours.

- Done in 1 (orchestrator): admin, demo and HUD on the Fluid root (`146b3fd`); the seams
  (`e823a1b`: `components/desktop/DesktopApp.tsx` split from `App.tsx`, `lib/nav.tsx`,
  `components/status/AgentStatus.tsx`, `PageFrameContext` in `ui/components/layout/Page.tsx`);
  shell slots `lib/shellSlots.tsx` and the pane-wall findings (`0d1eb82`); chat is the default view
  for Claude agents (`5cfe1e7`); scene `claude-states`.
- **A desktop shell: done** (`2b43e95`, `components/desktop/**`): `AppShell`, sidebar on
  `NavList`, toolbar owned by the page, needs-you capsule (`attention.ts`, tested), palette, page
  frame. Its css import in `styles/app.css` is still uncommitted (shared with B and D). Left over
  from its report: `tauri.conf.json` `trafficLightPosition` about x 20 / y 22 (check in the real
  window); `FluidTabStrip` needs to shrink (stopgap in `desktop.css`); `AddWorkspaceSheet` renders
  broken top left; `NeuralPage` has its own head and two glass warnings; `SettingsPage` sticky
  column still counts with `--safe-top + 72px`; `lib/layout.ts` `frontTabFor` does not clear
  `zoomed`; `useUi().sidebarPinned` is unused; panes have 8 px margin, the toolbar 24 px.
- **B phone shell: done** (`6fe6e27`, `components/phone/**`): one `MobileShell` with two spaces
  (tabs with a `PaneStack` per tab; an agent space without the tab bar, because the library binds
  the dock to the root pane), inbox with answers in place, `AgentScreen.tsx`, `lib/phoneRoute.ts`.
  Not checked on a real phone. Left over from its report: `desktop.css` has an unlayered generic
  `.na-page`; the chat shows its own "This session has ended." next to the shell's banner;
  `NeuralPage` glass warnings; stale comments in `ClaudeViewSwitch.tsx` and `claude/PromptCard.ts`;
  unused `HomeFolderRow` in `files/HomeAccess.tsx`.
- **D Claude chat on the kit: done** (`b559dd0`, `components/claude/**`): kit composer, Gate for
  asks, `focused` prop, docked on the phone. Not played against a real CLI (every `cv_action`
  path, dictation, uploads). Left over: `phone.css` `.fg-navbar-spacer` measures 0 px in a long
  conversation, the first rows lie under the bar (try `flex: none`); `scenes/claude-images.mjs`
  still uses `.cv-scroll`; dead: `--claude-serif` in ui `tokens.css`, the
  `@fontsource-variable/source-serif-4` dependency, `--cv-*` in `files/code.css`, ui `claude.css`.
- **S Settings: done** (`82db3ef`, `components/settings/**`, `SettingsPage.tsx`): library
  `Dialog` with section list on the desktop (Cmd+,), root list + routes on the phone, search, old
  ids mapped (`SECTION_MOVED`), AI light pref (`useAiLight` in `ui/lib/design.ts`, default
  alerts), default view for Claude agents, About with `requestTour()`. Not checked: signed-in
  Remote, local voice, reports, the Tauri webview. Left over: `claude/Composer.tsx` should pass
  `light={focused && ai.composer}`; `lib/theme.ts` still carries `scheme`/`accent`/`SCHEMES`
  (delete with the THEME_SCRIPT parts); `shot.mjs` `more("Remote access")` is stale on phones.
- **STOPPED AT THE ACCOUNT'S WEEKLY USAGE LIMIT (2026-12-09, resets Sat 2026-12-12 20:00
  Zurich).** Two build agents died mid-work; their trees typecheck and the tests pass (263), but
  nobody has looked at the result. Pick up here:
  - **W workspace and panes: checked by the orchestrator** (`8846e2e`): scene `workspace-flow`
    (28 checks: split, swap by drag, edge drop, rename, Chat | Terminal per pane, close confirm,
    new agent, stopped/crashed, add-workspace dialog, narrow bar) passes in WebKit dark and
    Chromium light with a clean console; `workspace-wall` with 16 panes looks right (only
    needs-you panes lit orange, failed red hairline, one composer). Not done: frame times in a
    wall of 16, `session_seen` against a new daemon, the empty chat's greeting is cut in small
    tiles, the pane light does not read the Settings light choice yet (check `Pane.tsx`).
  - **T tour and What's new: done** (`ffefa94`; `lib/tours.ts`, `components/tour/**`,
    `StartMoments` mounted in `App.tsx`, `UpdateDialog`/`ReleaseNotes` on the library, scene
    `tour` with one case per run). Left over: Settings' `stepAside`/`resumeSettings` can go;
    `lib/updates.ts` "Update failed" toast repeats the dialog's banner; `sidebarState.ts` should
    export a show-sidebar function (the tour clicks the toggle); the What's-new glass dialog lets
    a busy page show through in light mode. The tour's release is tied to the next version
    number: check `lib/tours.ts` `since` values at release time.
- **P Agents and Usage: done** (`4597ea1`, `components/agents/**`, `components/usage/**`; the
  phone's list shares `agents/rows.tsx`). Left over: New agent takes `builderAgents` from the
  shelved `lib/autopilot` (move it); `.na-ask*` css still lives in `phone.css`; Usage error and
  empty states and Codex limits were not on screen.
- **R remaining screens: done** (`f0456f2`): files, changes drawer, folder picker, browser pane,
  one toaster (mounted by `DesignRoot`), web remote sign-in, launch colours, voice HUD capsule.
  Left over: `VoiceOverlay` still on lucide/`Shimmer`/Tailwind values; `hud.html` still has
  `data-accent`; the remote's `DevicePage` uses the old `Page`; `docs/notes/launch.md` still
  describes lights and bloom; native splash colours should follow `#f5f5f7` / `#0e0e10`
  (`tauri.conf.json`, `src-tauri/src/lib.rs`, Android `launch.xml`/`colors.xml`/`launch_mark_*`);
  `scripts/dev/web-remote.mjs` phone step times out looking for the old tab.
- **Every screen in scope is rebuilt.** Checked on 2026-12-09 after that:
  - **The built page under the app's CSP is clean**: `scripts/dev/prod.mjs` serves the desktop
    production build with the CSP of `tauri.conf.json`; scenes workspace, pages, settings, tour,
    files, changes, browser, toasts, fluid-claude, claude-states, termtext (desk) and phone ran
    with no blocked resource and no page error. It serves the `dev.html` entry; `index.html`
    and `hud.html` of the real build have one inline script (the launch frame's, there since
    0.6.0, allowed by its hash) and no `<style>` element, so Tauri 2.12 leaves `style-src`
    alone (`tauri/src/manager/mod.rs`: nonces only for `<style>` elements in the page).
  - **The real Tauri window was not started, on purpose.** A second start with the app id
    `dev.neuralhub.neuralagent` goes through the single-instance socket
    (`/tmp/dev_neuralhub_neuralagent_si.sock`) to the owner's running app, a fresh home registers
    the default dictation hotkey next to the installed app's, and this session's environment
    carries the real daemon's `NEURALAGENT_*` variables. Nobody can look at a native window from
    here anyway. **For the owner (2 minutes, by eye):** traffic lights against the sidebar head
    (`trafficLightPosition` is not set; the desktop agent guessed x 20 / y 22), the drag region,
    the voice HUD window, the window colour before the page paints. A separate start needs
    another identifier (`tauri build --debug --no-bundle --config '{"identifier":"…smoke"}'`:
    untested, nobody ran it), a
    `/tmp` `NEURALAGENT_HOME` with dictation off, and the inherited `NEURALAGENT_*` unset.
  - **Stage 5 (old code out), done as far as this round goes.** Removed from `@neuralagent/ui`:
    55 component files nothing outside the library reached (the old `AppShell`, `Sidebar`, `Dock`,
    `Island`, `TabBar`, `CommandPalette`, the charts, `ToolCallCard`, `QuestionCard`, `ModelPill`,
    `Glass`, `AuroraField`, `Odometer`, `AgentTrace`, `ParticleOrb` and more, each with its
    `.fluid` twin), `styles/claude.css` (`--cv-*`), `--claude-serif` and the Source Serif
    package, `phoneToasts`, `useUi().sidebarPinned`. How they were found: names imported from
    the library by `packages/app`, `apps/**` and `scripts`, followed through the library's own
    imports; then the compiler, the tests, both builds and the scenes on a fresh seed confirmed
    it. (A bundler module graph is useless for this: barrels keep everything "reached".)
    What stays, and why: 83 library files still used by the shelved pages (Neural, Autopilot,
    History), the call UI, the site, the demo and `/admin`; the css of the removed components in
    `packages/ui/ui/styles/` (nobody checked which rules are dead); `lib/theme.ts` schemes and
    `THEME_SCRIPT`'s scheme part, because the website demo's look picker
    (`apps/web/src/demo/api.ts`, `stage.tsx`, `frame.tsx`, `isolate.ts`) drives them: remove them in the landing-page
    round. Live screens take from the old library only helpers (`toast`, `useLayoutMode`,
    `haptic`, layers, the design bridge, `Page` as the frame bridge) and `ContextMenu` in
    `TerminalView` (it has the screen preview).
  What is left, in this order:
  1. The owner's look at the real window (above), then `trafficLightPosition` if needed.
  2. Frame times in a wall of 16 panes: measured on the production build in WebKit (the Mac
     app's engine), `shot.mjs workspace-wall n=16 measure`: median 14 ms in every case with the
     default light; with the light on "always", 24 ms median while the outer divider is dragged
     (the heaviest case, by choice of the user). Headless Chromium renders in software (17 to
     33 ms even with the light off), so Android and the web remote still need a look on a device.
  3. **A real Claude CLI.** Done on 2026-12-09 against Claude Code 2.1.340 (haiku profile in a
     test daemon, `CLAUDE_CONFIG_DIR` under `/tmp`): the status check. The first version failed
     it (every working agent became idle after 8 s, see D97); fixed and run again: a 30 s
     streaming answer stays "working" and ends "done", a Bash call that is silent for 25 s stays
     "working" (the spinner row runs), a short answer stays "done", Esc in the
     middle gives "idle" after about 9 s, `session_seen` turns "done" to "idle". A permission
     question (mode set to default with `cv_action` `set_mode`, a Write): "waiting" after 1 s
     and it stays, `answer` 1 gives "working" then "done" and the file exists; closed with
     `interrupt` instead it becomes "idle" after 9 s and no file is written. Seen in the UI
     with that real session: the chat is the default view, the Gate shows the question with
     its diff, Allow on the phone's inbox row answers it and the row turns to "Ready". Two
     things to polish from those pictures: in a small tile (about 210 px wide) the Gate is cut
     at the bottom and the composer's buttons peek out under it; at 360 px the composer's mode
     chip is cut to "M…". **Still open with a real CLI:** the question tool, queue, rewind,
     stop of a background task, a CLI whose statusline hides the footer hint, a turn Claude
     starts by itself. Note: the
     CLI under a `/tmp` config folder says "API Usage Billing" (it bills the API key of the
     environment, not the subscription); keep such runs few and on haiku.
  4. A pass on a real phone (S25) and the installed PWA.
- The dev daemon `target/debug/neuralagentd` was rebuilt on 2026-12-09 with D97/D98:
  `session_seen` and the screen check work live (checked against `/tmp/na-redesign-ui`).
- **Shelved (D98, the owner on 2026-12-09): Neural, Autopilot, History.** Hidden by
  `lib/archive.ts` and the daemon's `ARCHIVED`; do not redesign them and spend no more time on
  them. Their old pages (`NeuralPage.tsx`, `components/autopilot/**`, `HistoryPage.tsx`) keep
  old `@neuralagent/ui` parts alive: the stage-5 deletion must leave what they import or move it
  with them. Settings hides the sections Neural and Calls; Voice (dictation, wake word) stays, and
  the wake word "Hey Neural" still starts a call to the shelved Neural (not tried). No live
  screen links to the hidden sections; an old link falls back to the first section.
- Status fix (D97, `a9aaa1a`, `d2e5023`): the daemon checks a Claude session's status against its
  screen (`status_watch.rs`), `session_seen` turns done to idle; the pane (desktop) and the
  agent screen (phone) send it (`workspace/useSeen.ts`). Scene `claude-states` prints `SPINNER`
  (`scripts/dev/seed.mjs`) in its "working" states, or they end after 8 s.
- **Library fixes are on a branch, not released** (2026-12-09): worktree
  `~/Documents/fluid-goo-na-fixes`, branch `neuralagent-redesign-fixes`, 17 commits on `cd6f61c`,
  nothing pushed or published; the main checkout is untouched (checked). Everything else here is
  the build agent's report, not re-run: typecheck and build pass there; checked in the library's
  docs (Chromium, some WebKit), not in this app, not on a phone.
  Fixed: the `NavigationBar` spacer (0 px), `SessionList` tap after a swipe, `Banner` overflow and
  symbol position, the glass warning during a fade, `Tour` following a moving target. Added:
  `TabBar` `onReselect`, `NavList` `rowProps`/`onAction`/`sectionProps`, `SessionList`
  `statusLabels` and item `footer`, `AppShell` `contentLayout="fill"`, `Dialog` `size="xl"` (880),
  `Toaster` `align`/`offset`, symbols `PinIcon`, `PinSlashIcon`, `AirplaneIcon`,
  `SelectionPinInOutIcon` (the last two drawn without a reference: the owner should look).
  For existing users: a `Banner` with a margin is narrower by it, its symbol moves 0.5 to 2 px.
  **After a release** this app can drop: `phone.css` `.fg-navbar-spacer` and the `.na-ask`
  preview rule (use `footer`), `agents/rows.tsx` `useSwipeTap`, the follow part of
  `tour/AppTour.tsx` `useFollow`, the re-tap logic in `phone/PhoneApp.tsx` `tabLink`,
  `desktop/Sidebar.tsx` `rowOf`/`onContextMenu`/`onKeyDown` and its `data-tour` effect,
  the `.fg-shell__content` rule in `desktop.css`, the desktop rule in `styles/toasts.css`, and
  the lucide `Plane`/`TextSelect` icons. Still open in the list below: the dock bound to the
  root pane, a `Dialog` sidebar frame, forced reduced motion, `FluidApp` `light`, drawer
  breakpoints, `Dialog` body padding and WebKit blur, a nav row's `detail`, island glass under
  the keyboard, the follow engine with `display: contents`.
- Fluid Goo gaps found so far (fix upstream on a branch, release only with the owner's go):
  `NavList` rows take no handlers/attributes (context menu, title, rename, drag) and there is no
  action row; `AppShell` has no content column without padding/scroll, drawer breakpoint only
  860/600, `sidebarShortcut` cannot spare terminals; `Page` fade-in by opacity triggers the
  library's own glass warning; `Banner` `width: 100%` plus margin overflows; symbols missing:
  pin outline, `pin.slash`, aeroplane, select-text. Settings: `Dialog` has no size above 640 px and
  no sidebar frame, its body carries padding and a mask; WebKit draws no backdrop blur under a
  bar inside a `Dialog`; a nav row's `detail` overlaps a long label and cannot carry a control;
  reduced motion cannot be forced; `FluidApp` takes no `light`, there is no light preview part. Phone: the dock is bound to the root pane and
  the tab bar cannot hide while a pane is pushed; `SessionList` swallows the tap after a touch
  swipe, clamps the preview without an action slot, no status label override; `TabBar` has no
  re-tap event; under 44 px: `Chip` 36, `Drawer` close 30, `SessionList` more button 30x28;
  `Banner` inline puts the icon at the top next to a tall action; the island's glass goes flat
  under the shell's keyboard clip-path; the follow engine stops when the scroller's child is
  `display: contents`.
- Next: the Agents page and Usage (stage 3), stage 4 the remaining pages and overlays, stage 5 deletion of the neural
  halves and the final pass (real Tauri window with a `/tmp` home, 360 px, one live Claude CLI).
Test processes of this round (stop only these): app env `/tmp/na-redesign-ui` on :1461
(`CLAUDE_CONFIG_DIR=/tmp/na-redesign-claude`), the agents' envs above, the Fluid Goo
docs dev server on :5187 (mockups; `research-local/redesign/shoot-docs.mjs` screenshots them).
Open: the disk of this Mac is nearly full (0.8 GB free at one point; never build into a second
target folder); `fluid-goo@0.19.0` sits in `minimumReleaseAgeExclude`; the launch frame still paints the old
ground colours; `FluidApp` and `syncThemeColor()` both write the theme-color meta (pick one);
chat as the default view needs one live pass with a real Claude CLI (haiku profile).

## Marketing analysis (2026-11-16)
Report (German, git-ignored): `research-local/marketing-analyse.md`; plan in five phases:
`research-local/marketing-plan.md` (owner's order: free reach first, then learn from the new users; no user mails, no paid
notarization). Post drafts for the owner: `research-local/posts/launch-drafts.md`. Findings: never launched (no
public post), GitHub repo description says "(private)", remote is invite-only, macOS not notarized,
name collision with getneuralagent.com. Owner's goal: many daily users and a community, not
revenue; the remote stays invite-only, no paywall test.
**Relay + website deployed 2026-11-16:** build `0.6.0+mwj79p5z`, rollback image
`neuralagent-relay:prev` = `0.6.0+mwfhjxqm`; health, `/changelog/`, `/app/`, `/admin/` checked, a
reports-only key gets 403 on `/api/admin/stats`. GitHub repo description, homepage and topics set.
**Done, uncommitted:** key scope `stats:read` for `GET /api/admin/stats` (D95:
`apikeys.rs`, `admin.rs`, test in `tests.rs`, admin `ApiKeys.tsx`); new `README.md` top (pitch,
download, picture, features). `cargo test -p na-relay`, web typecheck, `check:docs` pass.
Also uncommitted and **not deployed yet**: `apps/web/index.html` meta descriptions no longer mention
teams. Funnel numbers read on 2026-11-16 (report, section 8): one Reddit post brought about 80
outside visitors, about 15 % clicked download, about 4 outside installs, none active after a week.
**Next:** owner rotates the two keys pasted in chat and stores a new one in the keychain (service
`neuralagent-admin-api`); find out why installs stop (first-run test on Windows, Linux build:
7 downloads, 0 installs); add the Discord invite
(owner sends the link) to site and README, pick the launch angle. The name stays (owner, 2026-11-16).

## Released 0.5.2 (2026-11-02)
Tag `v0.5.2` = `mobile-overhaul` `7e4921f` (`main` not moved, as before). CI release run
41494519192 green; `/api/releases/latest` serves 0.5.2. Relay + website deployed: build
`0.5.2+mvzkram1`, rollback image `neuralagent-relay:prev` = `0.5.1+mvzcn8r8`; health, `/changelog/`,
`/app/` checked. Contents: dictation history (D85: `apps/desktop/src-tauri/src/dictations.rs`,
`components/settings/DictationHistory.tsx`, `voice.history*` host_ui ops), "Hey Neural" → call,
chime, HUD hang-up, guided learn, loose wake path (D84, D86), paste screenshots, terminal size owner
(D83), no double frame.
**Not tried in the real app yet:** wake → call, preroll timing, idle hang-up, chime, HUD hang-up
click, guided learn, loose path on a real voice, the dictation history with real dictations.
Owner idea, not started: Luna (projectWebsite) should keep "Pasted text" cards in its draft
(a long paste was lost on reload, which motivated D85).

## Released 0.6.0: Fluid design (D94) (2026-11-13)
Tag `v0.6.0`: a second design built on the npm package `fluid-goo` (pinned 0.11.0). Settings →
Appearance → Design switches between NeuralAgent (default, unchanged) and Fluid Goo; the window
reloads. How it works, rules, what is done and the open list:
[notes/fluid-design.md](notes/fluid-design.md). Try it without the installed app:
`node scripts/dev/env.mjs up --seed`, then the dev URL with `&design=fluid` in the hash.
**Next:** the open list in the note (remaining screens, live-data states, a real phone).
`pnpm-workspace.yaml` has a `minimumReleaseAgeExclude` entry for `fluid-goo@0.11.0` (it was
published the day it was added).
Relay + website deployed: build `0.6.0+mwfhjxqm`, rollback image `neuralagent-relay:prev` =
`0.5.6+mw24azcs`; health, `/changelog`, `/app/` checked. CI release run 43510238116.

## Released + deployed 0.5.6 (2026-11-04)
Tag `v0.5.6` = `main` `d98c758`: only `fix/macos-quit-stops-daemon` (`177746f`, D93: normal Quit
on macOS stops app, service and watchdog; "Quit (agents keep running)" and boot service unchanged).
CI release run 41832943817. Relay build `0.5.6+mw24azcs`, rollback `neuralagent-relay:prev` =
`0.5.5+mw1zlmvd`. Not in this release: the restart-after-update button (not approved) and the
uncommitted `.github/workflows/ci.yml` change in the main checkout (left untouched).
Not yet tried in the real app: Quit from Dock / Cmd+Q actually ending the service.

## Released + deployed 0.5.5 (2026-11-04)
D92: connector tool schemas normalized (`connectors/schema.rs`, `Connector.warnings`), pilot tools
`build_connector`/`connector_status`, `PilotMessage.connector_id` -> live card in chat
(`LiveConnector.tsx`), chat keeps scroll, `ErrorNotice`. Relay build `0.5.5+mw1zlmvd`. Not yet
tried with a live model: the pilot building a connector from chat.

## Released + deployed 0.5.4 (2026-11-04)
Tag `v0.5.4` = `main` `9e47e38`: connector builds recover (snapshot in `connectors/.backup/`,
reset/restore/retry, `node --check` step, "Build stopped" card), agent picker per connector,
default agent in Settings -> Agents (`settings.default_profile`), Discord connector 1.1.0. Relay +
website deployed: build `0.5.4+mw1v18o8`, rollback image `neuralagent-relay:prev` = 0.5.3 build.
Note: the safety classifier of the agent can refuse some connector requests (e.g. a Discord
"admin/nuke" bot); that is not bypassed. Users can still put own code in the folder + "Check again".

## Released 0.5.3 (2026-11-04)
Tag `v0.5.3` = `main` `9b5308b` (Autopilot D87-D89/D91, SSH workspaces D90, Teams removed). CI
release run 41792783678 green; `/api/releases/latest` serves 0.5.3. `mobile-overhaul` was
fast-forwarded into `main` and deleted: **work on `main` from now on.**
**Pending:** `.github/workflows/ci.yml` drops the removed "Swarm end-to-end test" step; it is
uncommitted because the gh token lacks the `workflow` scope (run `gh auth refresh -h github.com -s
workflow` on a machine with a browser, then commit + push it). Until then the CI job fails at that
step (the release workflow is independent).

## Autopilot built, relay + website deployed (2026-11-03)
**Deployed 2026-11-03** (with the SSH workspaces of the other session): relay build
`0.5.2+mw17iga8`, rollback image `neuralagent-relay:prev` = `0.5.2+mvzkram1`. Health, `/app/`,
`/admin/`, changelog checked; `/api/me/reports`, `/api/admin/keys` answer 401 without auth.
Deploy note: rsync `git ls-files --cached --others --exclude-standard` filtered to existing files
(new files are untracked; a deleted tracked file makes rsync skip files). Desktop/Android get
Autopilot and SSH only with the next release (ask the owner for the version number).
Working copy on `mobile-overhaul` (another session's SSH workspaces, D90, is in the same copy).
Spec: [notes/autopilot.md](notes/autopilot.md); decisions D87 (autopilot per project, separate from
Neural), D88 (Teams/swarms removed), D89 (connectors = MCP + manifest, generated UI, Chrome
extension), D91 (report answers, scoped admin API keys). Code: `crates/na-protocol/src/autopilot.rs`,
`crates/na-daemon/src/{autopilot,connectors}/`, `connectors/` (built-ins discord/github/feed/web-api,
`_lib`, `_template`, `examples/neuralagent-admin`), `apps/browser-extension/`,
`packages/app/src/components/autopilot/`, relay `apikeys.rs` + reply/`/api/me/reports`, admin
`ApiKeys.tsx`, Settings → Your reports, push type `report` (sw.js, Android `PushService`).
Verified: cargo test (workspace), typecheck, pnpm test, lint:tokens, check:docs, `pnpm
test:connectors` (33), extension tests (6); UI against a real test daemon in light/dark, phone/desk
(`scripts/dev/scenes/autopilot.mjs`, montages `research-local/ap-final/`).
**Not tried yet:** a real model turn (no key in test daemons: setup interview, triage, tools,
suggestions), Discord/GitHub with real tokens, the extension in a real Chrome, a connector built by
an agent, relay changes deployed (`cargo test -p na-relay --features test-login` for integration
tests), the Android build with the new push channel. Relay push `report` opens the app home, not
Settings → Your reports directly. Owner must decide on commit/deploy.

## Where we are (2026-11-02)
- Released: 0.5.2 (see above). Earlier: 0.5.1 `046401c`.
- **Deployed but NOT committed** (working copy on `mobile-overhaul`; relay build `0.5.1+mvzcn8r8`,
  rollback image `neuralagent-relay:prev` = `0.5.1+mvy9yr2p`), D83:
  - Dark glass surfaces draw one edge, no double frame (`packages/ui/ui/styles/effects.css`
    `.glass.rim`, `Sidebar.tsx` without extra inset highlight).
  - Shared PTY size (`packages/app/src/components/TerminalView.tsx`): the device in use owns it, other
    views adopt the daemon's `session.cols/rows` and claim it back on input. Two-browser check script:
    `research-local/termtest/run.mjs`.
  - Ctrl+V pastes in the terminal on Windows/Linux; screenshots via `pastedImages()`
    (`packages/app/src/components/claude/files.ts`) in terminal, Claude composer, key bar.
  - Files: CHANGELOG (Unreleased), DECISIONS D83, CODEMAP, KeyBar, TerminalView, claude/Composer,
    claude/files, ui ai/Composer, Sidebar, effects.css. Desktop/Android get it with the next release
    (ask the owner for the version number).
- Open from this round: owner to decide on the commit; try on a real Windows PC + phone; light mode
  keeps border + white rim (two fine lines) on purpose.

## Open issues
- Website: not tried on real iOS Safari, a real Android phone or Firefox; relay soft 404 (unknown
  paths answer 200 with the 404 page) and 307 for bare directories; 900-1179 px mouse windows
  show the stage window at 0.55-0.80 scale; lucide icons in many small chunks. Details:
  [notes/website.md](notes/website.md) "Open points".
- App strings still say "New swarm" in places where the site says Teams;
  `useDaemon((c) => c.state?.swarms ?? [])` re-renders while state is empty; TerminalView makes one
  WebGL context per pane (the demo turns WebGL 2 off).
- Not run on real systems: LaunchAgent/LaunchDaemon install, `tccutil`, osascript admin,
  Windows S4U, systemd/linger; `LSEnvironment` (memory) not checked with a signed build.
- Without Full Disk Access a fresh install cannot start agents in ~/Documents from the phone until
  the Mac answered once (fixB trade-off). `CLAUDE_CONFIG_DIR` inside Documents is not guarded.
- Ducking: Mac calls lower only Music/Spotify; two NeuralAgent apps ducking at once can leave the
  inner original.
- Subagents: stopping shells/monitors not tried live; `MAX_TASKS` 200; fan-out grouping is a time
  heuristic. `notes/claude-view.md` and `notes/mobile-overhaul.md` still describe the older Tasks
  sheet.
- Neural: proactive reports are not spoken during a call; on phones the team sheet opens over the
  panel sheet. Discord: "lines changed", "turns finished today", a second button not built.
- Memory plan items not done: P4, P5, P7, P8 ([notes/performance.md](notes/performance.md)).
- review4: boot LaunchDaemon log may be root-owned; a logout leaves the daemon without its host
  until it restarts.
- From before: overhaul actions not run against a live CLI (`answer_question`, rewind, `set_mode`,
  `stop_agents`, `send_queued_now`); relay on .96 deployed by hand until the GHCR read token
  exists; only one daemon may use a copy of `remote-credentials.json` (D43).

## How to run
- Everything for interactive checks (test daemon + UI in a browser, screenshots, web remote,
  Neural/call/swarm kits, Android WebView, macOS input helpers, update test):
  [../scripts/dev/README.md](../scripts/dev/README.md).
- Tests: `cargo test --workspace`; `pnpm typecheck && pnpm test && pnpm lint:tokens && pnpm check:docs`;
  website/demo: `pnpm --filter @neuralagent/web test`. Remote E2E: `cargo build -p na-daemon &&
  cargo build -p na-relay --features test-login && node --experimental-strip-types
  scripts/e2e-remote.ts`; Neural v2 (fake model): `scripts/dev/neural-e2e.mjs` (header).
- Website dev: `pnpm --filter @neuralagent/web exec vite --port 5191` → `/`, `/demo/`
  (`/api/releases/latest` is 502 without a local relay; that is expected).
- `pnpm dev` (Tauri dev; set `NEURALAGENT_HOME=/tmp/na-dev` to keep test state separate).
- Android emulator: `export JAVA_HOME=/opt/homebrew/opt/openjdk@21
  ANDROID_HOME=/opt/homebrew/share/android-commandlinetools`; start AVD `na36` headless
  (`$ANDROID_HOME/emulator/emulator -avd na36 -no-window -gpu swiftshader_indirect`); local relay
  (test login, FCM) + daemon via `scripts/android-dev.sh` (relay on :8095); `adb reverse tcp:8095
  tcp:8095` (WebCrypto needs localhost, not 10.0.2.2); build with
  `cd apps/android && NA_REMOTE_URL=http://localhost:8095/app/ npx cap sync android && cd android
  && ./gradlew assembleDebug`, then `adb install -r`. Run `npx cap sync android` again without
  the variable afterwards.
- Release: [RELEASING.md](RELEASING.md). Relay/website deploy: skill `deploy-web`.
