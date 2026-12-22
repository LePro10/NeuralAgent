# Handoff

Current state for a fresh session; at most about 40 lines, rewritten (never appended) at session end.
Rules: [../AGENTS.md](../AGENTS.md). Milestones: [STATUS.md](STATUS.md). Why things are as they are:
[DECISIONS.md](DECISIONS.md). Older handoffs: git history of this file.

## Where we are (2026-12-22)
- Released and live: **0.7.1**. Everything under "Unreleased" in `CHANGELOG.md` is built and tested, not released:
  terminal input order, history on narrow screens, honest terminal status (D104), "Finish the update" (D105),
  the optional NeuralCore link (D103), texts, Android fixes, CI.
- To ship: relay and website first (old apps keep working with it), then the desktop release, then the APK.
  Old and new apps, daemons and relays work in any mix.

## Look at once on real devices
- Mac: update from 0.7.1 with agents running, then "Finish the update": agents carry on.
- Phone: open a wide terminal, go back to the computer: long lines are whole again.
- Android: start in flight mode ("No connection", Try again); a notification goes after you answered at the
  computer; blocked notifications: Settings → Notifications → Open settings; Android 8 at least.

## Open
- zsh with a two-line prompt leaves one stale prompt row when a terminal gets narrower (every terminal does).
- Real WKWebView: AI light after a resize, overlay scrollbars, frame times with many panes; only looked at in browsers.
- Claude chat never played against a live CLI: rewind, stop of a background task, `/resume` picker.
- `App.tsx` and `DesktopApp.tsx` still subscribe to the whole state.
- The Core dialog has no phone screen; "Continue with Neural" never ran against a real issuer.
- Without Full Disk Access a fresh Mac install cannot start agents in Documents from the phone until the Mac answered once.
- Not run on real systems: Windows S4U autostart, systemd linger, `tccutil`.
- Website: unknown paths answer 200 with the 404 page; not tried on a real iPhone.
- Memory plan P4, P5, P7, P8 ([notes/performance.md](notes/performance.md)).
- Library asks (fluid-goo): `useGooUnion` forces layout on every render; re-measure when `--fg-ai-radius` changes.

## How to run and check
- [../scripts/dev/README.md](../scripts/dev/README.md): test daemon and UI in a browser, `pnpm check:ui`, web remote, emulator.
- `cargo test --workspace`; `pnpm typecheck && pnpm test && pnpm lint:tokens && pnpm check:docs`; remote end to
  end: `node --experimental-strip-types scripts/e2e-remote.ts`.
