# NeuralAgent

Logo: https://github.com/LePro10/neuralmarke (gerueste/agent.json)

**One calm place for all your AI coding agents.** Run Claude Code, Codex, Gemini CLI, OpenCode and
nine more side by side on your own computer, talk to them, and answer their questions from your
phone. Free and open source, for macOS, Windows, Linux and Android.

**[Download](https://agent.neuralhub.dev/download/)** · **[Try the live demo](https://agent.neuralhub.dev/)** ·
[Changelog](https://agent.neuralhub.dev/changelog)

[![The NeuralAgent desktop app: four coding agents working side by side in a grid of terminal panes](apps/web/public/demo/desk-grid-dark.webp)](https://agent.neuralhub.dev/)

## What it does
- **Side by side.** Every agent gets its own persistent terminal pane. Layouts are saved per
  workspace. One background service owns the agents, so they keep working when the app closes or updates.
- **It waits for you.** When an agent needs a decision, its pane says so, and risky steps
  (deleting files, force pushing, publishing) ask Allow or Deny first.
- **Your phone is the remote.** The same app on Android or in the browser reaches your computer
  through an end-to-end encrypted relay. A push says who is waiting.
- **Say "Hey Neural".** An orchestrator starts agents, answers their prompts and reports back.
  Wake word, speech to text and the voice all run on your computer.
- **Works alone, and with NeuralCore.** Everything above needs no account and no server of ours.
  If you run your own [NeuralCore](docs/notes/neuralcore.md), you can connect it and search your
  notes and mail from the command palette. Off and invisible until you set it up.
- **Files, changes, history.** Git status and the diff of what an agent changed, a readable chat
  for Claude Code, searchable past conversations.

The agents are the real CLIs with your own accounts; NeuralAgent never sees your prompts or code.
What the app counts and what it never collects: [`docs/notes/insights.md`](docs/notes/insights.md).

## Take part
Bug or idea: open an [issue](https://github.com/LePro10/NeuralAgent/issues). Code:
[`CONTRIBUTING.md`](CONTRIBUTING.md). Licensed under the [GNU AGPL-3.0](LICENSE), © Leandro Probst.

## Where to start
- [`AGENTS.md`](AGENTS.md): entry point for contributors and agents (repo map, rules, release checklist).
- [`docs/README.md`](docs/README.md): index of all docs (handoff, status, plan, decisions, notes).
- [`docs/CODEMAP.md`](docs/CODEMAP.md): generated map of every code file.
- [`scripts/dev/README.md`](scripts/dev/README.md): test daemon, UI screenshots, web remote and other interactive test tools.
- [`CHANGELOG.md`](CHANGELOG.md): what changed in each release. Also at
  [agent.neuralhub.dev/changelog](https://agent.neuralhub.dev/changelog).
- [`docs/RELEASING.md`](docs/RELEASING.md): how to cut a release.

## Develop
Requirements: Rust (stable), Node 22+, pnpm 12.

```
pnpm install
cargo build
pnpm dev          # desktop app (Tauri)
pnpm dev:web      # web remote at http://localhost:5173/app
cargo test        # Rust tests (also regenerates protocol TS types)
pnpm typecheck && pnpm test && pnpm lint:tokens && pnpm check:docs
pnpm codemap      # regenerate docs/CODEMAP.md after adding or renaming files
```
