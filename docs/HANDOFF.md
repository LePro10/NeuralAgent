# Handoff

Current state for a fresh session. Start with [../AGENTS.md](../AGENTS.md) (rules, routine), then
[CODEMAP.md](CODEMAP.md) to find files. Progress and the owner's checklist: [STATUS.md](STATUS.md);
plan: [PLAN.md](PLAN.md); decisions: [DECISIONS.md](DECISIONS.md). Older handoffs:
[archive/HANDOFF-2026-10-30.md](archive/HANDOFF-2026-10-30.md),
[archive/HANDOFF-2026-12-25.md](archive/HANDOFF-2026-12-25.md) and git history of this file.

## Round of 2026-12-25: speed, glass, app, chat, website (branch `round-app-0221`)
Nothing of it is pushed, released or deployed. Reports (git-ignored, on the owner's Mac):
`research-local/round-2026-12-25/`. Decisions D104-D111; user notes under `[Unreleased]`.

**Done**
- Speed: bounded chats, shared frame, finished animations freed, wake word gate, terminal fixes
  ([notes/performance.md](notes/performance.md)).
- Window, sidebar, palette, Agents page, phone, Settings, Files, Usage; new prompt bar and chat (D105,
  [notes/claude-view.md](notes/claude-view.md)).
- Real glass on the Mac (D107), fluid-goo 0.22.1 from npm; one logo (D109).
- Safe yes, first version (D104, `scripts/dev/ask/check.mjs`).
- Website rebuilt as one stage (D108, [notes/website.md](notes/website.md)).

**Open**
- [ ] **Permission card** (another branch, waits for it): the second attack found ways a card's text can
  be hidden or covered while it can still be allowed, a half-typed message becoming the answer, a yes
  lost when the CLI stalls, and early presses restarting the wait; the waiting times are being tuned.
  Two points are also in 0.7.1: what "Always allow" covers is not shown in full, and a plan approval can
  switch on a wider mode than its label says. Details: `ask/findings2.md`. Check the changelog line and
  D104 again after the merge.
- [ ] **Final posters** (after the last visible app change): `site-posters.mjs`, `site-og.mjs`, look, build
  (steps in notes/website.md). The stills in the repo may still show the old chat.
- [ ] Then delete `apps/web/public/demo/desk-grid-dark.webp` (README no longer uses it) and update the
  share card text in `apps/web/admin/index.html`.
- [ ] Website deploy and app release (ask the owner for the version number).
- [ ] Smaller: a waiting question is only quoted for Claude's menus; a pane under 100 px hides its name
  behind header buttons; the site's CSS overrides of kit classes; `docs/brand/build-web-icons.mjs` still
  builds the old "N".

**Nobody has checked**
A real phone (and its keyboard, sound on iPhone); a full day in the owner's own app; the look of the real
glass in the built app (only a spike and computed values), macOS before 26; Windows; Linux; Safari itself
(only Playwright WebKit); the menu bar icon, the Android splash and the narrow window in the built app;
real speech and a real IME; wake word with a real voice; "Send now" and rewind against the real CLI;
agents without hooks with the real Codex or Gemini; speed measurements again on the final merge.

## Still open from older rounds (details in the archive)
- `.github/workflows/ci.yml` change waits for a token with the `workflow` scope (see 0.5.3).
- Marketing: rotate the keys once pasted in chat, find out why installs stop, pick the launch angle.
- Run a real `/loop`; look at the traffic lights and AI light in the real window; pick a sound set.

## NeuralCore link, Autopilot removed (2026-12-19, branch `core`)
Done: Autopilot, connectors (Discord/GitHub/feed/web-api/browser) and the Chrome extension deleted (D103);
optional NeuralCore link in the daemon (`neuralcore.rs`, request `core_query`, feature `neuralcore`, palette
"Ask NeuralCore…", `components/CoreDialog.tsx`); relay provider "Continue with Neural" (generic OIDC, env
`NEURAL_OIDC_*`), buttons only where the sign-in list names it. Docs: [notes/neuralcore.md](notes/neuralcore.md).
Not done: phone UI for the Core dialog; "Continue with Neural" never run against a real issuer; the daemon on the
owner's Mac has no Core configured yet (needs `neuralcore.json` or env, then a daemon restart).

## After 0.7.0, 2026-12-11 night (released as 0.7.1)
**Released and deployed as 0.7.1 on 2026-12-12** together with the website rebuild (tag `v0.7.1`; relay +
website live, build `0.7.1+mxjrwvzh`, rollback tag `neuralagent-relay:prev` = 0.7.0). Checks before: typecheck,
tests, tokens, docs, full cargo suite (`app_host_ends_on_stop` flaked once again, then 3/3 green), web build.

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
