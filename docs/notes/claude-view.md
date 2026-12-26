# Claude view

- Daemon: `crates/na-daemon/src/claude_view.rs` (parser, tail, prompt/activity/mode detection from the vt100 screen, commands/skills, `@` files, uploads, transcribe). Wire types: `crates/na-protocol/src/claude.rs`. Client: `packages/protocol/src/{cv.ts,client.ts}`.
- UI: `packages/app/src/components/claude/**`, `KeyBar.tsx`, toggle in `Pane.tsx`; choice stored per device (`useUi.claudeView`).
- Images: paste, drop, picker, clipboard-read button; upload via `Upload` request; terminal pane (`TerminalView.tsx`) uploads and types the path. Tauri: `platform.onFileDrop` (local paths, typed directly).
- Terminal scaling (Goal 3): `refit(force)` re-reports the size on visibilitychange, focus, resize, pageshow, visualViewport, font ready, DPR change, intersection and snapshot reset. The old size cache skipped the resize when another client had changed the shared PTY.
- Android paste: on AVD na36 the WebView paste event (KEYCODE_PASTE into a textarea) delivers the image as a File, so normal paste works. A WebView cannot read the clipboard by itself, so `NativePlugin.readClipboardImage` (ClipboardManager + content URI, 12 MB cap) backs the paste buttons and the empty-paste fallback, and a `ViewCompat` receive-content listener on the Bridge WebView forwards keyboard-inserted images (Gboard) as a `paste` plugin event, which the web side re-emits as `na-paste-image`. The listener and a real Gboard chip were not exercised; signing the app in on the emulator was not done, so the Android path ends at "native read returns the PNG" and "paste event carries a File".
- Desktop: `clipboard_image` Tauri command (arboard + png) is the fallback when the paste event has no file and no text; `onFileDrop` feeds terminal and composer. Not run in a real Tauri window (compiles; JS typechecks).
- Transcript noise: "No response requested." is hidden, interrupted tool calls read "Interrupted by user" in muted style.
- Verified in Chromium: dictation (fake mic wav, Parakeet) fills the composer; image paste uploads and inserts the host path, also through the relay (web remote, phone size). Headless WebKit hangs on the current web build before the host list (the original `web-remote.mjs` does too), so the scaling check used Chromium: resize events and tab back resend the PTY size, only the focused pane reclaims.
- Not verified: real Gboard chip, Tauri window, WebKit remote.

## The chat since 2026-12-25 (D104, D105, D106)
Where the older sections below differ, this wins.
- **Prompt bar** (`Composer.tsx`, `composer.css`, `RunNote.tsx`): a field of paper; the
  conversation fades out above it and under the pane's head (D113). At rest it is ink: context on hover, Send blue with text. A tile at rest shows one line and Stop. Dictation says itself
  in the row; the limit's reset time is the placeholder. There is no run bar.
- **Files** are chips (pictures as thumbnails), never paths in the draft; a paste of 30 lines or 3000
  characters is a chip that unfolds.
- **Asking** (`Gate.tsx`, `asks.ts`, `components/ask/`): the command in full (scrolls when long), one card
  for all questions (answered at once through `answer_question`), a typed reason denies. When a press
  counts: D104.
- **The card's row of answers** (`AskExtra.tsx`, `ask.css`): what a yes would also allow stands in the row of the buttons
  (a portal into the kit's row), beside them or above them, never in the part that scrolls. The key's place on the main
  button is kept on every card, so nothing moves when a pane gets the keyboard. A step that is asked about says "Wants
  to run" (`openCalls`), never "Running". The prompt bar's own growth takes the words with it in the same frame
  (`holdPlace.ts`, `bar`); only new output glides.
- **New words** (`claude.css`, `.cc-say--comes`): two sheets slide over the text once, paper that uncovers and a light that
  colours only the ink (`mix-blend-mode`); what covers a part of the chat uses `--cc-ground`.
- **One column**: boxes from edge to edge of the prompt bar, all words 16 px inside (`claude.css`, `.cc-transcript`).
- **Long chats** (`conversationStore.ts`, `bounded.ts`, `renderWindow.ts`, `anchor.ts`): 300 messages in
  memory, trimmed to 180, older ones load on scroll; only rows near the view are drawn; hidden panes
  pause. Check with `scripts/dev/chat-scroll.mjs`.
- **Reading place** (D118): `holdPlace.ts` is the rule (pure, tested), `readingPlace.ts` measures the lines inside
  the content and puts the view there before the frame is painted, `glide.ts` moves them (a composited translate,
  never `scrollTop` over time), `useStickToBottom.ts` wires it. Traps: WebKit lays out in the middle of a commit and
  cuts `scrollTop` off, so it is read while the render is prepared (`noted`); it scrolls whole pixels, so there is
  always one more than needed; a press counts as the reader's until something new comes. The phone shell scrolls
  itself (`ShellScroll`, `anchor.ts`). Tests in the real window: `eyes/checks/{chat,steps,permission,pictures}.mjs`.
  Tab counts as reading: what it reaches above the end unpins the chat, and while the last thing done was Tab, the
  element with the keyboard is the first line held (older steps come in under a message, not above it).
- **Background commands**: while one runs only the CLI's note to Claude names its output file
  (`cv_tasks::background_note`); the row says "in the background" and opens that output.
- **Chat and terminal are two faces of a pane** (`workspace/face.ts`): the chat stays in sight until the terminal has its
  first screen, then lies behind it (`visibility: hidden`, `inert`, `WallShownContext` off, so its conversation is paused like a
  kept wall's). Back again nothing is built: the reading place, open steps and the field are as they were.
- **The keyboard belongs to the field** (`lib/keyboard.ts`, `onlyRead`): what has the focus only because it was clicked (a block of code)
  gives it up; turns are not focusable at all.
- **A card with tabs**: from the first hand on it (`useAskGuard`, `turned`) the sheet keeps its largest height, its head is
  sticky in the gate's host while that grows, and the buttons stand at the end.
- **Layers over a chat** (subagent, terminal, picture) use `lib/cover.ts`: keyboard in, what is under them out of
  reach, keyboard back.
- Attack check for answers: `scripts/dev/ask/check.mjs`.

## Claude-style rebuild (UI)
- Look: since the redesign (D96) the chat is built from Fluid Goo's Claude Code kit (`fluid-goo/claude-code`); its own styles are `packages/app/src/components/claude/claude.css`. The old `--cv-*` tokens and the serif face are gone.
- Files: `ClaudeView.tsx` (layout, 768px column, greeting, activity, dock), `Transcript.tsx` (turns, user bubbles, thinking, copy row / long-press action sheet), `tools.tsx` (tool rows, groups "Read 3 files ›", diffs), `Markdown.tsx` (serif prose, tables, code blocks with copy), `PromptCard.tsx` (permission/question card), `Composer.tsx`, `Picker.tsx` (phone: ui `Sheet` re-dressed by `.cv-sheet`; desktop: a popover above the composer, kept to its width), `Spark.tsx`, `models.ts` (models, 5 efforts, 6 modes in Claude's words).
- Picker is a deliberate exception to "no custom overlays" (D45): Claude's pickers need title + description + check rows and must open upward from the composer on desktop. The "Copied" toast lives in the dock for the same reason.
- Permission card: `asPermission()` maps "Yes" → Allow once, "Yes, and …" → Always allow (or the CLI's own words, e.g. "Switch to auto mode"), "No" → Deny; anything else is a numbered question card. Esc closes, the terminal icon opens the live menu. The pending tool call (newest tool_use without result) gives verb, file and diff; otherwise the daemon's title is parsed (`parseTitle`).
- Mode picker: the CLI only cycles (Shift+Tab), so the composer steps until `meta.mode` matches and says so when a mode is not offered (bypass/don't ask need start flags).
- Daemon: `detect_mode` knows "manual mode on" and "don't ask on"; prompt titles keep the dashed command/diff box between ``` lines; the statusline hook's `effort.level` feeds `meta.effort` (the "◐ medium · /effort" hint is only shown now and then).
- Checked with screenshots (`research-local/polish/cv-shots/`, driver in `/tmp/na-cv-scratch/drv.mjs`) at 390×844, 360×780, 390×450 (keyboard) and 1440×900, light and dark: transcript, permission card (Bash and Edit), model/effort/+/mode pickers, slash list.
- Open: real iOS/Android keyboard (only emulated by viewport height), the tab bar stays under the composer in the 450px case (AppShell), attachment upload has no byte progress (the `upload` request is one shot; tiles show waiting/uploading/error).

## Images in the conversation (D50)
- Daemon: `crates/na-daemon/src/cv_image.rs` (`images_in` numbering, `image_ref`, header `dims`, `serve`/`fit` with downscale). `claude_view.rs` puts `CvImage` refs on `ToolResult.images` and `Image.image`; "[image]" stays only for images without base64 bytes.
- Client: `packages/app/src/lib/cvImages.ts` (cache, sizes, names; tested), `components/claude/Images.tsx` (`Thumb`, `Pictures`, viewer). Tool rows show a large thumbnail under the row (a bare image `Read` has no chevron), a closed "Read 2 files" group shows small thumbnails, user bubbles show tiles.
- Viewer: pinch / wheel / double tap zoom, drag pan, swipe down (touch) or Esc / click beside closes, arrows between pictures, Copy (as PNG), Save (not on Android).
- Check: `scripts/dev/scenes/claude-images.mjs` (fake transcript, needs `CLAUDE_CONFIG_DIR` for daemon and shot). Shots in `research-local/polish/img-shots/`. Not exercised: real pinch/swipe on a device, Save in the Tauri window, the remote 1600 px path end to end (covered by the Rust test).

## Phone overhaul (2026-10-31)
The phone parts of this note are superseded by [`mobile-overhaul.md`](mobile-overhaul.md): the composer, prompt cards, picker "pours", transcript entries/step rows, subagents and tasks, and `cv_action` (D54-D56). Where a line above describes the phone dock, the Sheet-based picker or the keys typed by the client, the new note wins.
