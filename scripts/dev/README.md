# Dev and test tools (`scripts/dev`)

Drivers and kits for checking the app by hand or by an agent: a throwaway test daemon with the
UI in a browser, screenshots at phone and desktop sizes in light and dark, the web remote against
a local relay, Neural/call kits and the Android WebView probe. CI uses the scripts one level
up (`scripts/e2e-*.ts`, `scripts/daemon-smoke.mjs`); these are for interactive checks.

**Safety:** every tool runs its own daemon under a `/tmp` home (`lib.mjs` refuses the installed
app's data dir) and stops only processes it started. Never restart or kill the user's
NeuralAgent app or daemon. Tools never print the daemon token.

## No test leaves the computer
`pnpm test`, `cargo test`, `pnpm check:ui`, `web-remote.mjs` and the CI scripts run under
`scripts/net/guard.mjs`: only localhost can be reached, and any other try, also a hidden one from a child
process, makes the run red and is listed at the end. Give the test a stand-in on 127.0.0.1.
Put `node scripts/net/guard.mjs` in front of any other command to watch it as well.

The switch, only for a run that was asked for and has to reach something real: `NA_NET=open` in front of the
command. A test daemon started by these tools asks no update server, no relay and no voice models, unless you
name a place in `NEURALAGENT_UPDATE_URL` / `NEURALAGENT_RELAY` / `NEURALAGENT_MODELS_URL`; a real language model
needs `NEURALAGENT_LLM_KEY`. `scripts/e2e-remote.ts` downloads a real voice model only with the switch.

## Setup (once)
```
pnpm install                                   # includes playwright-core (root devDependency, pinned)
pnpm exec playwright-core install chromium webkit   # browsers, if ~/Library/Caches/ms-playwright lacks them
cargo build -p na-daemon                       # target/debug/neuralagentd
cargo build -p na-relay --features test-login  # only for web-remote / web-push / conn-repro
```
`playwright-core` (not `playwright`) is enough: no test runner, no bundled browsers download on
install. Override binaries with `NA_DAEMON_BIN` / `NA_RELAY_BIN` (e.g. a release build).

## The UI check (what CI runs)
`pnpm check:ui [--out dir]` starts its own test daemon and Vite, opens every page at phone and desktop
size in Chromium, walks the web remote too when a web build and a relay with `test-login` are there,
and stops everything. Red: a page does not open, throws, is empty or is wider than the screen.
`NA_CHROMIUM=<path>` uses a Chromium other than the pinned one.

## UI screenshots (desktop UI in a browser)
```
node scripts/dev/env.mjs up --seed [--llm]     # test daemon (/tmp/na-ui) + Vite :1451 + demo data
node scripts/dev/shot.mjs pages --montage      # phone + desk, dark + light → research-local/shots/
node scripts/dev/shot.mjs pages agents settings --devices phone,small,kb --schemes light
node scripts/dev/env.mjs down                  # stops exactly what `up` started
```
- `env.mjs up|status|down [--home dir] [--port n] [--seed] [--llm] [--no-vite]`. State in
  `<home>/dev-env.json`, logs in `<home>/{daemon,vite,fake-llm}.log`. The daemon gets
  `NEURALAGENT_DEV_ORIGIN=http://127.0.0.1:<port>` (debug builds accept that one extra origin).
- `seed.mjs base|llm|nollm|mcp|ask` (`NEURALAGENT_HOME` set): four workspaces, stand-in
  Claude/Codex/Gemini sessions (`fake-cli.sh`) in done / needs-input / working / error states via
  real hook events, MCP servers; `llm` points Neural at `fake-llm.mjs`.
- `shot.mjs [scene] [args] [--devices] [--schemes] [--out] [--dpr] [--inset] [--status-bar]
  [--hash "&update=0.3.0"] [--fake-mic f.wav] [--engine] [--montage]`. Devices: `phone` 390×844,
  `small` 360×780, `kb` 390×450 (keyboard open), `tablet` 820×1180, `laptop` 1280×800,
  `desk` 1440×900. Phones run in Chromium with touch and a simulated 28 px Android status bar
  inset; desktop sizes in WebKit (like the macOS app) or, without it, Chromium. Default DPR 1 keeps images small.
- Scenes (`scenes/*.mjs`): `home` (start page), `pages` (Agents, Projects, Usage, MCP, Settings;
  pass names to limit), `phone` (phone walkthrough: inbox, agent,
  palette, subagent, back chain), `call` (Call Neural with a fake mic),
  `claude-images` (pictures in the Claude view and the viewer; daemon and
  shot need `CLAUDE_CONFIG_DIR=/tmp/<dir>`, see the scene's header).
  `subagents` (cards, the running-work strip, nested agents, Tasks sheet; data from
  `subagent-fixture.mjs`, same `CLAUDE_CONFIG_DIR` rule; arg `live` adds a finish and the fade).
  A scene is `export default async ({ p, shot, tap, go, more, sleep, phone, light, args, req }) => …`
  where `go("Agents")` uses the phone tab bar or the desktop sidebar and `more("Usage")` the phone
  Settings/Agents rows or the desktop sidebar / account menu. Write a new scene for a new screen instead of a one-off script.
- `--hash` passes fake update states to `apps/desktop/src/dev-browser.tsx` (its header lists them).
- `launch.mjs [--targets desk,phone,remote-out,remote-in] [--schemes] [--slow] [--label]`: frame
  series of a cold start per surface (CDP screencast in Chromium, screenshot polling in WebKit;
  `--slow` throttles network and CPU) plus a montage each → `research-local/polish/launch-shots/`.
  Needs the web build and the daemon/relay (`--features test-login`) binaries; header has details.
- `prod.mjs [--port 1463] [--no-csp]`: builds the desktop app (`dev.html` entry) and serves it
  with the CSP of `tauri.conf.json` (inline scripts of the page allowed by hash, as Tauri does).
  Start the env with `--no-vite` on the same port, then run any scene with `shot.mjs --port`:
  a blocked script, font, worker or image is a console error in the output. It checks the page,
  not the window (traffic lights, drag region, HUD window need the real shell).
- `montage.mjs out.png [--tile 240] a.png b.png …`: one labelled contact sheet. Review the
  montage first (cheap), open single shots only where something looks off.

## Speed: does it get slower with time?

`perf.mjs` runs the built desktop UI against a made-up daemon (`perf/daemon.mjs`: no CLI, no files, no real data) whose
agents have already written thousands of messages, so an app that "has been open for a week" exists after seconds. Every
number must be the same for a short and a long conversation, and before and after the window is aged.

```sh
node scripts/dev/perf.mjs length --panes 1,6 --messages 100,1000   # cost of a live message, a key press, a frame
node scripts/dev/perf.mjs age                                       # one window, thousands of messages and switches
node scripts/dev/perf.mjs memory                                    # macOS: in the system's own WebView
node scripts/dev/perf.mjs profile --engine chromium --panes 6 --messages 1000   # where the time goes, by function
node scripts/dev/perf.mjs --build /tmp/before                       # build this checkout's UI into a folder …
node scripts/dev/perf.mjs length --dist /tmp/before                 # … and measure it (to compare two versions)
```

- About a minute per suite; it uses port 1461 (`--port`). The columns are explained at the top of the script.
- Only a quiet machine gives numbers worth keeping, and only one run at a time.
- Memory counts in `memory` only. A page driven by Playwright also grows by what its inspector keeps (some 50 KB per message).
- A conversation of 1 000 messages in more than 6 panes does not finish on versions before 2026-12-25; that is the bug it was written for.

`chat-scroll.mjs` checks with the same daemon that a long chat holds still under its reader: 960 messages up and down by
wheel, each message on screen must move by the step and nothing else; an opened step stays open; a long run of steps does
not load in a circle; Ctrl+T finds a to-do list that left memory; chats behind a zoomed pane draw nothing. WebKit and Chromium, about
two minutes, exit code 1 on a fault. Run it after any change in `components/claude` that touches rows, keys, scrolling or memory.

```sh
node scripts/dev/chat-scroll.mjs                          # everything, both engines
node scripts/dev/chat-scroll.mjs reader --engine webkit   # one check, one engine (--dist <folder> for another build)
```

## Open files: does the service let go of them?
`node scripts/dev/open-files.mjs [--terminals 24] [--rounds 4] [--limit 256]` opens terminals, chats, folders and
connections in its own test daemon, closes them and counts what is still open, by kind, round after round. A number
that climbs is a leak (exit code 1). With `--terminals 90` it goes past the 256 macOS allows a program at first.

## A yes to an agent (attacks on the card that asks)

`phone-check.mjs` uses the phone app by finger: the web remote in WebKit (as the home-screen app of an iPhone) and Chromium, against
its own relay, daemon and stand-in agents under `/tmp/na-phone`. One case per fault that was found: swipes held and let go, the
keyboard, a phone on its side, a lost connection, sign-in and pairing. It needs `cargo build -p na-daemon` and
`cargo build -p na-relay --features test-login`; never run two at once (they share the account).

```sh
node scripts/dev/phone-check.mjs --build                          # everything, both engines, about 6 min
node scripts/dev/phone-check.mjs --only terminal --engine webkit --keep   # one case; relay and agents stay up
node scripts/dev/phone-check.mjs shots /tmp/shots --size 360x740 --scheme light,dark   # every screen as a picture
node scripts/dev/phone-check.mjs down
```

`ask/check.mjs` tries to make the app say yes to something nobody has read, and to lose somebody's
words. A stand-in for the Claude CLI (`ask/cli.mjs`: real dialogs, hooks and transcript, no model)
writes down every key it gets; that log is the verdict, not what the page shows.

```bash
# The daemon only reads transcripts inside its own CLAUDE_CONFIG_DIR: <home>-cli/claude.
CLAUDE_CONFIG_DIR=/tmp/na-ask-cli/claude node scripts/dev/env.mjs up --home /tmp/na-ask --port 1476
node scripts/dev/ask/check.mjs press                 # acts that were not meant for the card
node scripts/dev/ask/check.mjs show                  # the whole request, and only this one
node scripts/dev/ask/check.mjs sizes                 # windows, tiles: Allow only where every line can be read
node scripts/dev/ask/check.mjs covers                # palette, dialogs, strange boxes, sliding, sleep, impatience
node scripts/dev/ask/check.mjs options               # options in the CLI's words, unknown and long ones too
node scripts/dev/ask/check.mjs drafts                # what stood in the field stays a draft; the key hint
node scripts/dev/ask/check.mjs words                 # reasons, commands, dictation, sent and lost words
node scripts/dev/ask/check.mjs places                # a wall, two windows, the list, a lost connection
node scripts/dev/ask/check.mjs more --engine webkit  # attacks nobody had reported
node scripts/dev/ask/check.mjs phone                 # touch (Chromium)
node scripts/dev/ask/check.mjs hands                 # and it stays quick: twenty cards in a row
node scripts/dev/ask/check.mjs neural                # what Neural may answer itself (fake-llm.mjs, no model)
node scripts/dev/ask/check.mjs protocol              # what the daemon refuses, without a browser
node scripts/dev/ask/pdf.mjs                         # a link in a PDF does not take the app away (WebKit)
node scripts/dev/env.mjs down --home /tmp/na-ask
```

**Against the real CLI**: `node scripts/dev/ask/real.mjs [--only bash,edit] [--sizes 200x50,34x30] [--show]` runs the
installed `claude` in a test daemon with an empty config folder, an own HOME, a made-up key and a local stand-in for the
API, which only ever asks for one tool call. It checks that the card names the tool, has all of its input, offers Allow
and is one card from its first drawing on; every request is refused, so nothing runs. Run it after a CLI update.

`sizes` knows nothing of the card's inside: it turns the wheel over it and notes which lines came
into view. When the card changes, keep it that way: a check that asks the app whether everything can
be read believes the app. `cli.mjs` can stand still (`stall`), wraps long options like the real CLI
and takes any option words, so a new kind of hole is a new line in a list, not a new case.

`--only a,b` runs the cases whose names contain one of the words. Run it after any change to
`components/ask`, `components/claude/Gate.tsx` or `Composer.tsx`, `agents/rows.tsx`,
`cv_ask.rs` or `cv_screen.rs`, and before a library update that touches the ask card. An older
daemon with the new app fails two cases of `press`: the key and the message that arrive while its
dialog opens (only the daemon can refuse them). `places` stops the test daemon for a few seconds.

## Web remote and push (relay + daemon + browser)
```
pnpm --filter @neuralagent/web build
node scripts/dev/web-remote.mjs --montage      # sign-in, computers, app, Agents, Settings (phone + desk, dark + light)
node scripts/dev/web-remote.mjs --keep         # leave it running and explore http://127.0.0.1:8093/app/
node scripts/dev/web-push.mjs                  # Web Push with a mock push service (Chromium)
node scripts/dev/web-tabs.mjs                  # two tabs of one browser stay signed in (relay only, no daemon)
node --experimental-strip-types scripts/dev/conn-repro.mts idle|flood|upload   # reconnect harness (throttled phone link)
```
All use a fresh `/tmp/na-web-*` / `$TMPDIR/na-repro-*` folder, the relay's test sign-in and
`owner@example.com`. Ports: `--relay-port` / `RELAY_PORT` (pick free ones if another agent runs a relay).

## Daemon from the command line
`NEURALAGENT_HOME=/tmp/na-ui node scripts/dev/daemon.mjs <cmd>`: `state`, `req <method> [json]`,
`add <dir>`, `start [profile]` (`WS=<index>`), `type 'text\r'`, `screen`, `stop`, `watch [sid] [s]`
(status + attention events, e.g. a permission prompt), `tick <dir>` (session that proves it
survives updates), `orch "<text>"`, `orch-clear`, `orch-last`, `usage [days]`.
For a real Claude session use a folder Claude already trusts and `--model haiku` profiles.

## Neural v2 (fake model, then one real smoke)
```
node scripts/dev/env.mjs up --home /tmp/na-neural --port 1462 --no-vite
NEURALAGENT_HOME=/tmp/na-neural node scripts/dev/neural-e2e.mjs      # scripted fake LLM, PASS/FAIL per step
node scripts/dev/env.mjs down --home /tmp/na-neural
```
- `neural-e2e.mjs`: no model quota. Starts `fake-llm.mjs` in scripted mode (rules → text or tool
  calls, request log in `<home>/neural-e2e/llm.jsonl`; port `FAKE_LLM_PORT`, default 11562) and
  checks tasks, observations instead of chat notices, the proactive report, no wake without news,
  mode off, confirm-once for a destructive instruction, memory, `<world>` and "(did:" lines,
  the audit entries. Exit code 1 on any failure.
- `neural-smoke.mjs [model]`: the same story against a REAL model (a few cents): start the env
  with `NEURALAGENT_LLM_KEY="$(security find-generic-password -s neuralagent-llm -w)"` in front
  (never echo the key); prints what Neural did and said for a human to judge, plus hard checks.
- `fake-llm.mjs`: header lists the scripted-mode rule format (`user`, `tool`, `world`, `once`,
  `say`/`call`, `{{agent}}`). Screens: `shot.mjs neural` (`scenes/neural.mjs`: chat with a
  pending card, the panel).

## Neural, calls (real models)
- Real Neural (shelved, D98): start a test daemon with your model key in `NEURALAGENT_LLM_KEY` (never echo it):
  `NEURALAGENT_HOME=/tmp/na-neural target/release/neuralagentd serve`,
  then `daemon.mjs orch "Starte den testbot in …"`.
- `call-test.mjs a.wav b.wav@barge=2000 c.wav@wait=ms` streams 16 kHz clips like a microphone
  and measures time to first audio (env `NOISE`, `ECHO`, `HOLD`, `OUT`). Make clips with
  `say -o q.wav --data-format=LEI16@16000 "…"`. Needs voice models in `$NEURALAGENT_HOME/models`.
- Browser call UI: `shot.mjs call --devices phone --schemes dark --fake-mic q.wav`.

## Android
- Emulator: start an AVD (API 26 or newer; `emulator -avd <name> -no-window -gpu swiftshader_indirect`), the
  local relay and daemon with `scripts/android-dev.sh` (relay on :8095), and `adb reverse tcp:8095 tcp:8095`
  (WebCrypto needs localhost). Build with `cd apps/android && NA_REMOTE_URL=http://localhost:8095/app/
  pnpm exec cap sync android && cd android && ./gradlew assembleDebug`, then `adb install -r`. Run
  `cap sync` again without the variable afterwards. Unit tests: `./gradlew :app:testDebugUnitTest`.
- `wv.mjs '<expr>' [waitMs]`: evaluate JS in the app's WebView over CDP after
  `adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>`.
- `phone-usb.sh start|stop [home]`: the phone UI of a test instance (default the test app,
  `/tmp/na-testapp`) on a real phone over USB: Vite on :1420 and the daemon port through
  `adb reverse`, the page opened on the phone with `adb shell am start` (the token is never
  printed). No relay, no encryption, no push.

## macOS input helpers (voice / hotkey tests)
`scripts/dev/macos/build.sh` compiles `hold <s>` (holds ⌥Space), `holdf5`, `sink <out> [s]`
(focused text window that saves what was typed), `click x y`, `move x y`, `winid <owner>` into
its `bin/` folder (git-ignored). Window screenshot of the real app (read-only):
`screencapture -x -o -l $(scripts/dev/macos/bin/winid neuralagent | head -1) shot.png`.
Voice E2E without speakers: a dev build with `NEURALAGENT_TEST_MIC=a.wav:b.wav`.

## Update test (N-1 → N)
- UI only: `shot.mjs … --hash "&update=0.3.0&service=0.2.0"` (fake updater in dev-browser.tsx).
- Real install: build two versions in a separate worktree (`set-version` rewrites files), with
  `--config scripts/dev/update/test.conf.json` (allows http), serve them from a local relay, point
  the app at it with `NEURALAGENT_UPDATE_URL`, run the apps from `/private/tmp/…` (the updater
  refuses the `/tmp` symlink) with a test `NEURALAGENT_HOME`, and keep a `daemon.mjs tick`
  session running to prove agents survive. Background: `docs/RELEASING.md`, D38.

## Install a local build on the owner's Mac (only when asked)
`scripts/dev/install-local.sh path/to/NeuralAgent.app` replaces `/Applications/NeuralAgent.app`
and restarts the **real** app and daemon (log `/tmp/na-install.log`). For when CI cannot publish
(`docs/RELEASING.md`). Your own session probably runs inside that daemon: start it detached
(`nohup … >/dev/null 2>&1 &`) as the very last step; it waits 25 s (`DELAY`) before it stops anything.

## The real window (macOS): `eyes.mjs`

Screenshots, frame bursts and real input in the actual Tauri window: WKWebView, native glass, cold
start. A browser cannot show these. The harness is `apps/desktop/src-tauri/src/eyes`: compiled only
with `debug_assertions` on macOS, on only with `NEURALAGENT_EYES=1`, a non-release bundle identifier
and a test home. It listens on a unix socket `<home>/eyes.sock` (mode 0600), never on a port.

```sh
node scripts/dev/eyes.mjs build                 # bundle "NeuralAgent Eyes" + service (debug)
node scripts/dev/eyes.mjs up --name a           # home /tmp/na-eyes-a with a filled stage (--stage empty)
node scripts/dev/eyes.mjs click Agents --name a # accessible name, css=…, xy=x,y
node scripts/dev/eyes.mjs shot /tmp/x.png --name a
node scripts/dev/eyes.mjs film /tmp/f --do 'click:Usage@200' --sheet --name a
node scripts/dev/eyes.mjs firsts 'key:cmd+k' --back 'key:escape' --name a   # cold against third time
node scripts/dev/eyes.mjs audit --name a        # clipping, overlap, contrast, targets, idle shifts
node scripts/dev/eyes.mjs down --name a --purge
```

Also `hover key type scroll drag eval resize appearance wallpaper reload restart info errors`
(header of the script; `import { attach } from "./eyes.mjs"` for checks of your own).

### Click tests: `eyes/check.mjs`

`node scripts/dev/eyes/check.mjs [area …]` runs the cases in `eyes/checks/<area>.mjs` in the real window. Every fault that
was found there gets a case that fails without its fix. `t.frames(look, act)` looks at the page once per frame while
something happens: use it for what is wrong only on the way. `fresh: true` starts the app anew first,
`fresh: "first run"` as on a device that never had it (the welcome tour comes); `ends: true` is for a case that quits it. Helpers that other areas may
import are in `checks/shell.mjs` (`comesAsOne`, `wholeAllTheWay`, `rest`) and `checks/settings.mjs` (`open`, `press`, `question`).
States a test must not really bring about (an account, an update, a report, a call) are put into the page with `eyes/inside.mjs`.

- **How it sees:** the process photographs its own window (`CGWindowListCreateImage`, found at run
  time), which needs no Screen Recording permission.
- **How it acts:** `NSEvent`s handed to the web view, so the page gets trusted events, hover, focus
  and a real gap between down and up.
- **In the background:** the window stays behind everything, ignores the real mouse and never takes
  focus. WebKit's occlusion detection is off and the window claims to be key and uncovered.
- **Chats:** `eyes/talk.mjs` writes into a stand-in agent's transcript as the CLI would (words, steps, pictures,
  subagents, background commands) and has the page code to look at a chat (`LOOK`, `scrollTo`, `press`). `t.frames`
  looks at the last moment before each frame is painted, after the page's own observers.
- **UI without a Rust build:** `eyes.mjs ui <dir>` (vite build, seconds), `up --dist <dir>`, then `reload`.
- **Limits:** no OS menus, dialogs, tray, notifications or listening pill; a picture takes some
  tens of ms, so shorter glitches can be missed; frame times depend on the machine's load.

Tests: `node --test scripts/dev/eyes/metrics.test.mjs`, `cargo test -p neuralagent-desktop eyes`.
