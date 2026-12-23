# Status

Milestones and known gaps. What happens next: [HANDOFF.md](HANDOFF.md). The plan behind the
milestones: [PLAN.md](PLAN.md). How M1 to M9 were verified: [archive/STATUS-M1-M9.md](archive/STATUS-M1-M9.md).

| Milestone | State |
|---|---|
| M0 repo, docs, CI, design library, brand | done (2026-10-29) |
| M1 desktop shell, daemon, pane grid | done (2026-10-29) |
| M2 agent CLIs: catalog, install, hooks, dashboard | done |
| M3 voice: local speech to text, push-to-talk | done on macOS; the wake word is shelved with Neural (D98) |
| M4 git, browser, MCP, usage, sessions, tray, keep-awake, Discord | done; the history page is shelved (D98) |
| M5 relay, accounts, pairing, end-to-end encryption | done |
| M6 web remote, phone layout, Android | done (2026-10-30) |
| M7 Neural: chat and calls | done, then shelved with 0.7.0 (D98) |
| M8 swarm | removed (D88) |
| M9 themes, auto-update, release CI, downloads | done (2026-10-30) |
| M10 polish | **current**: 0.7.1 (2026-12-12) is the newest release |

## Known gaps
- iPhone: no simulator here; tested with emulated Safari only.
- Windows and Linux: built and tested by CI, not tried by hand.
- Not signed by Apple or Microsoft: the first start asks for confirmation.
