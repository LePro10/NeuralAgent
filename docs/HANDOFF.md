# Handoff

Current state for a fresh session; at most about 40 lines, rewritten (never appended) at session end.
Rules: [../AGENTS.md](../AGENTS.md). Milestones: [STATUS.md](STATUS.md). Why things are as they are:
[DECISIONS.md](DECISIONS.md). Older handoffs: git history of this file.

## Where we are (2026-12-26)
Released and live: **0.7.1**. Everything under "Unreleased" in `CHANGELOG.md` is built, not released. Two lines of
work are joined in it: the redesign (glass and paper, app, chat, phone, website, speed: D104-D120) and the safety round
published before it (terminal input, narrow terminals, "Finish the update", the network guard, Android: D121-D125).
To ship: relay and website first (old apps keep working with it), then the desktop release, then the APK. Old and new
apps, daemons and relays work in any mix.

## Open
- [ ] **fluid-goo 0.23.0 must be published first**: `node_modules` here holds its unpublished build. Then raise the
  version in `packages/app`, `packages/ui`, `apps/web` and the lockfile. Without it nobody else can build this state.
- [ ] The owner decides: which of four start pages goes live (here: "Have the afternoon back"; `round4-opt2` "Press Allow",
  `round4-opt3` one picture, `round4-opt4` before and after), the default of "Allow button" and of the light (D129), and
  "workspace" or "project" as the one word in the UI.
- [ ] Built, not merged: "Interrupted" / "Continue" after a restart and resting agents (`round4-life`), the question before
  Cmd+Q (`round4-desk`, revert 4ce06b0), a longer life for a late push (its daemon test still fails).
- [ ] The relay treats a renewal whose answer got lost as theft and signs the computer out (D126): what to do is the owner's call.
- A waiting question is only quoted for Claude's menus; a pane under 100 px hides its name behind header buttons;
  `docs/brand/build-web-icons.mjs` still builds the old "N".
- zsh with a two-line prompt leaves one stale prompt row when a terminal gets narrower (every terminal does).
- The Core dialog has no phone screen; "Continue with Neural" never ran against a real issuer.
- Without Full Disk Access a fresh Mac install cannot start agents in Documents from the phone until the Mac answered once.
- Unknown website paths answer 200 with the 404 page. Memory plan P4, P5, P7, P8 ([notes/performance.md](notes/performance.md)).
- Library asks (fluid-goo): a prop for the order of the answers; `useGooUnion` forces layout on every render.

## Nobody has checked
- **On devices**: update from 0.7.1 with agents running, then "Finish the update" (agents carry on); a wide terminal
  opened on the phone and back; Android in flight mode, its notifications and Android 8; a real iPhone (keyboard, sound).
- A full day in the installed app; macOS before 26; Windows; Linux; Safari itself (only Playwright's WebKit).
- Real speech and a real IME; "Send now", rewind and stopping a background task against the real Claude CLI; agents
  without hooks with the real Codex or Gemini. Windows S4U autostart, systemd linger, `tccutil`.

## How to run and check
- [../scripts/dev/README.md](../scripts/dev/README.md): test daemon and UI in a browser, `pnpm check:ui`, the real window,
  the phone check, web remote, emulator.
- `cargo test --workspace`; `pnpm typecheck && pnpm test && pnpm lint:tokens && pnpm check:docs`; remote end to
  end: `node --experimental-strip-types scripts/e2e-remote.ts`; a yes and what it answers: `scripts/dev/ask/check.mjs`.
