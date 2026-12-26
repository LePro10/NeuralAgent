# Redesign (D96): NeuralAgent built from Fluid Goo

Started 2026-12-09. Replaces [fluid-design.md](fluid-design.md) (D94, two designs with twins).
The owner's brief: the app felt like a rusty prototype; the NeuralAgent design goes away, and the
screens are not re-skinned but rethought and built from the Fluid Goo library
([fluid-goo](https://github.com/Frech-Dachs/fluid-goo), pinned in `packages/ui/package.json`, 0.22.1 since
2026-12-25; its real glass in the Mac app: D107). The direction since then: D105.

This note is also **the brief for every agent that builds a part of it**. Read it fully, then
your section of the two maps (git-ignored, written for this round):
`research-local/redesign/library-map.md` (what the library ships, exact props, composing rules)
and `research-local/redesign/app-map.md` (every screen of the app, data, navigation).

## Why the old Fluid design felt wrong
It was built as 1:1 twins: every NeuralAgent component kept its props and got a Fluid Goo body
(`X.fluid.tsx`). So the library's whole frames never arrived (window shell, phone shell, pane
stack, settings, the Claude Code kit, the AI light), and much markup was re-drawn by hand with
`fg-*` classes that later versions renamed. Motion that the library tunes came out half-wired.

## Principles (decide by these)
1. **Calm until it is about you.** A person often has many panes open: the one that asks a
   question or failed must stand out. Orange = needs you (the whole pane), red = failed. Working
   is a hair-thin ring at the pane's edge (D113).
2. **Whole frames, not twins.** Compose screens from the library's frames (`FluidApp`,
   `AppShell`, `MobileShell`, `PaneStack`, `NavigationBar`, `TabBar`, `Settings`, `AgentShell`
   parts, the Claude Code kit, `Tour`, `Changelog`) with a thin adapter from our data. Never
   re-draw a library component with `fg-*` classes. Missing or buggy in the library: report it to
   the orchestrator (it is fixed upstream in `~/Documents/fluid-goo`, not worked around here).
3. **Layout may change.** Nothing has to sit where it sat. Ask what the person wants to do on the
   screen and give that the room; drop what nobody needs.
4. **Chat first.** A Claude agent opens as a chat (the Claude Code kit). The terminal is one
   click away, per pane. Other engines open as a terminal.
5. **What is used often is a visible control** (model, mode, context at the composer); the slash
   command is a second way to the same control. One calm line first, detail one tap away.
6. **Say a status once, the same way everywhere.** One status component
   (`components/status/`): symbol + word, the library's vocabulary (Working, Needs you, Done,
   Failed, Ended). No second dot next to a status word. "Done" means finished and not looked at
   yet: a surface that shows an agent to the user (its pane visible in the focused window for a
   moment, its screen open on the phone) sends `session_seen`, and the daemon turns it to idle
   ("Ready") for every device (D97). The status itself is the daemon's job (hooks, checked
   against the CLI's screen); the UI never guesses it.
7. **The phone is a first-class surface.** 360 px wide, touch, real keyboard (the owner judges on
   a Galaxy S25 in Chrome). Every screen is built and checked there too.
8. **Light and dark are equal.** WebKit (the macOS app) and Chromium (Android, Windows) both
   have to look right.

## Target structure
**Root.** `DesignRoot` = `FluidApp` (done). Look per device: accent, glass clarity, tint
(`packages/ui/ui/lib/design.ts`), light/dark/system (`lib/theme.ts`).

**Materials**: paper, glass, one light (D113): `packages/ui/ui/styles/paper.css`.

**Desktop window** (`AppShell`): a paper sidebar with search (opens the palette), the
pages (Neural, Agents with a "needs you" count, Autopilot, History, Usage), the workspaces with
one status mark each, account and update at the foot. The toolbar belongs to the page. macOS
traffic lights and the window drag region keep working.

**Workspace** (the heart): tabs, the pane grid (the tiling tree in `lib/layout.ts` stays), and in
the toolbar a **"needs you" word** that appears only when an agent outside your focus waits,
and jumps to it. A pane is paper: one head at every width (logo, title, on hover or focus
its controls; a Chat | Terminal switch for Claude agents), body, and for chats the composer.
Measured in a wall of 6, 9 and 16 chat panes (2026-12-09, `research-local/redesign/ref/spike-wall-*.png`,
source `spike-pane-wall.tsx.txt`): the library carries it, with two rules. **The pane tile is a
plain surface** (`--fg-surface`, hairline), never `Card variant="material"`: that has a backdrop
filter and the composer's glass would sit inside it. **Every Claude pane keeps its composer**
(changed 2026-12-10, D99: the owner read a pane without one as broken); an unfocused composer
rests without light, blur or the pill row in tiles under 300 px, so a wall of 16 stays as fast
as before, and a click on it focuses the pane and takes the keys.

**Claude chat** (`components/claude/`): one prompt bar of paper over the conversation (words on top;
"+", mode, model, run, context, microphone, Send/Stop in fixed places), questions, permissions and
plans grow out of it (the answer rule: D104). Transcript from the kit's turns and tool steps. Our
data layer stays. No run bar over the chat (D105). Details: [claude-view.md](claude-view.md).

**Phone** (`MobileShell` + `TabBar` + `PaneStack` + `NavigationBar`): tabs Agents, Neural,
Projects, Settings; drill-down by push with swipe back; the agent screen has the composer in the
shell's `dock` and the run status as an island (`RunStatusBar variant="island"`). Hash routes
(`lib/phoneRoute.ts`) stay as the source of truth and feed the stack.

**Settings**: the library's `Settings` (search, groups, rows, pushed panes). Regrouped by what a
person looks for: General (Appearance with the AI light, Notifications, Interface size), Agents
(installed agents, profiles, default view, MCP servers, workspaces), Neural and voice, This
computer (remote access, system, advanced), About (updates, privacy, tour, release notes).
Desktop: a large dialog with a section list (opens over what you were doing, Cmd+,); phone: the
Settings tab with pushed panes.

**First run and updates**: a short `Tour` on first start (workspace, new agent, chat/terminal,
what the orange light means, palette, phone). After an update the app shows "What's new"
(`Changelog`) only when the release has new features, with a tour for the ones that have a place
on screen; a bug-fix release shows nothing. Both can be replayed from Settings → About.
Registry: `lib/tours.ts` (steps by `data-tour` targets, features by version).

**Other pages**: Agents (the library's `SessionList` sections Needs you / Working / Earlier, with
answering in place), Neural (chat thread and composer), Autopilot, History, Usage, MCP, Files,
browser pane, call and voice screens, update dialog. Each is rebuilt from library parts.

## Seams between the parts (already in the code)
- `App.tsx`: what both shells share (alerts, calls, tray, shared sheets). The desktop window is
  `components/desktop/`, the phone is `components/phone/`.
- `lib/nav.tsx`: the pages, once (ids, labels, symbols, where the phone shows them).
- `components/status/AgentStatus.tsx` + `sessionStateOf()` in `lib/status.ts`: the one status mark.
- `Page` (from `@neuralagent/ui`) asks the shell how to frame a page (`PageFrameContext`): a
  shell provides a component taking `PageProps`. Pages keep calling `<Page title actions …>`.
- `lib/shellSlots.tsx`: `<InToolbar>` (the desktop window's toolbar row) and `<Docked>` (the
  phone shell's dock). The shell provides the target elements with `ShellSlotsProvider`.

## Rules for building
- Imports: `fluid-goo` and `fluid-goo/claude-code` only (never deep paths). Icons: the library's
  `*Icon` symbols for chrome; lucide only where a caller's data already carries one.
- Glass (`Glass`, bars, sheets, menus, the composer) only on the floating layer; content sits on
  standard material (`Card`, `SettingsGroup`) or plain with hairlines. Never glass in glass, never
  an ancestor of glass with `opacity < 1`, `filter`, `mask` or `clip-path` (glass goes flat).
- No hand-made motion where the library moves it. Own motion uses the library's springs
  (`springs`, `useSpring`, `--fg-ease-*`), never ad-hoc durations. Nothing loops while idle.
- No violet, no decorative gradients, no glow. Orange only for "needs you"; blue only for the one main action.
- Glass only for what floats for a moment, never on glass, never on paper that stays (D113). In CSS write
  `border-image-source: none`: lightningcss 1.33 turns `border-image: none` into nothing.
- Touch: targets ≥ 44 px, fields ≥ 16 px, a popover becomes a sheet (`AdaptivePopover`), safe
  areas from `--fg-safe-*`. Switch on pointer type, not width, for touch behaviour.
- Layout utilities from Tailwind are fine (flex, grid, gap, size). Colours, radii, type and
  shadows come from tokens; `pnpm lint:tokens` must pass (no raw hex, no arbitrary values in app
  code). Prefer `--fg-*` through the existing Tailwind bridge (`packages/ui/ui/styles/fluid.css`).
- One design, one file per component: the halves of the design before and `byDesign` are deleted, and
  `oneDesign.test.ts` keeps it so.
- Logic stays, markup goes: keep hooks, stores, protocol calls and pure helpers (and their
  tests). Split big files into data hook + view.
- Buttons of a question or a form: never in an order written by hand. Where the yes stands is the person's choice
  (Settings, "Allow button", D-next), which the library follows: `inOrder(yes, out)` for a Dialog's `actions`, `<Answers yes out>`
  for buttons, `AllowDeny` for Allow and Deny. `useInstead` keeps "Show the end" on Allow's side.
- User-facing text: plain, short English. No raw protocol words on screen ("PermissionRequest").
- Shared files (`packages/app/src/App.tsx`, `packages/ui/ui/index.ts`, `package.json`,
  `styles/app.css`, `docs/*`, `CHANGELOG.md`) belong to the orchestrator. Need a change there:
  say so in your report (or make the smallest possible edit if your brief allows it).

## Checking your work
Typecheck and static screenshots cannot see whether something feels right, so:
- Own test environment, always with its own Claude config folder (otherwise scenes write
  fixtures into the owner's real `~/.claude`):
  `CLAUDE_CONFIG_DIR=/tmp/na-rd-<you>-claude node scripts/dev/env.mjs up --home /tmp/na-rd-<you> --port <yours> --seed`
  (never the installed app; stop only what you started). Screenshots, same variable:
  `CLAUDE_CONFIG_DIR=… node scripts/dev/shot.mjs <scene> --home … --port … --devices small,desk --schemes dark,light`.
  `small` is 360×780 touch (Chromium), `desk` is 1440×900 (WebKit, like the macOS app).
- Live Claude chat states (streaming, running step, permission, question, plan, error):
  scene `claude-states` (`scripts/dev/scenes/claude-states.mjs`, header explains it).
- Look at your screenshots (shrink first: `sips -Z 1000 in.png --out /tmp/x.png`). For anything
  that moves, script the interaction with Playwright and take frames during it; check the browser
  console for errors and for Fluid Goo's dev warnings.
- `pnpm typecheck && pnpm test && pnpm lint:tokens` before you report.
- Say in your report what you could not check (real phone, real Claude CLI, the Tauri window).

## Stages
0. Foundation: library 0.19, `FluidApp` root, one design. **Done.**
1. Shells: desktop window and navigation; phone shell and navigation; live test scenes.
2. Workspace and panes; Claude chat on the kit.
3. Settings; tour and "What's new"; Agents and Neural pages.
4. Remaining pages and overlays; call and voice; web remote sign-in and pairing.
5. Delete the neural halves and the twins, shrink `packages/ui` to what the app still needs,
   move `/admin` off the old components, docs, a full pass in the real Tauri window and at 360 px.

Progress and open points live in [../HANDOFF.md](../HANDOFF.md).
