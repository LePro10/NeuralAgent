# NeuralAgent

Logo: https://github.com/LePro10/neuralmarke (gerueste/agent.json)

**Run your coding agents side by side.** Run Claude Code, Codex, Gemini CLI, OpenCode and
nine more on your own computer, talk to them, and answer their questions from your
phone. Free and open source, for macOS, Windows, Linux and Android.

**[Download](https://agent.neuralhub.dev/download/)** · **[Try the live demo](https://agent.neuralhub.dev/demo/)** ·
[Changelog](https://agent.neuralhub.dev/changelog)

[![The NeuralAgent window: three agents work on a website, one of them asks before it runs a test](apps/web/src/site/media/window-start-dark.webp)](https://agent.neuralhub.dev/)

## What it does
- **Side by side.** Every agent gets its own persistent terminal pane. Layouts are saved per
  workspace. One background service owns the agents, so they keep working when the app closes or updates.
- **It waits for you.** When an agent asks for permission or a decision, its pane says so and you
  answer right there. What it asks about is set by the agent's own permission mode.
- **Your phone is the remote.** The same app on Android or in the browser reaches your computer
  through an end-to-end encrypted relay. A push says who is waiting.
- **Say it instead of typing it.** Hold a key and speak, in NeuralAgent or in any other app. The
  speech recognition runs on your computer.
- **Works alone, and with NeuralCore.** Everything on the computer needs no account and no server of
  ours; only the phone needs a sign-in, by invitation for now.
  If you run your own [NeuralCore](docs/notes/neuralcore.md), you can connect it and search your
  notes and mail from the command palette. Off and invisible until you set it up.
- **Files and changes.** Git status and the diff of what an agent changed, and a readable chat for
  Claude Code.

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
pnpm dev:web      # web remote at http://localhost:5180/app/
cargo test        # Rust tests (also regenerates protocol TS types)
pnpm typecheck && pnpm test && pnpm lint:tokens && pnpm check:docs
pnpm codemap      # regenerate docs/CODEMAP.md after adding or renaming files
```
