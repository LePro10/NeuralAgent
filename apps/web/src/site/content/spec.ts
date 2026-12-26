// Everything the product does, in groups of plain lines (/features/). Facts only. Neural and History are shelved (D98): not
// here. No version badges: the page ships together with the release that has all of it.

export interface SpecGroup { id: string; label: string; items: string[] }

export const SPEC: SpecGroup[] = [
  {
    id: "agents",
    label: "Side by side",
    items: [
      "Panes in a grid, with tabs. The layout of every project comes back as you left it.",
      "One list of all agents: who needs you, who works, who is done.",
      "Agents keep running when you close the window, and when the app updates itself.",
      "The command line tools you have are found. A missing one is installed with one click.",
      "Any other terminal program runs too, as a plain shell.",
      "Give an agent its own git worktree, so two never touch the same files.",
    ],
  },
  {
    id: "claude",
    label: "Claude Code as a chat",
    items: [
      "Steps fold into one line, edits show the real diff.",
      "Permissions, plans and questions are cards you answer with one press.",
      "Every command, with your own skills and plugins, behind /.",
      "Subagents and background tasks, live, each with its own transcript.",
      "What you type while Claude works waits in line, and can still be changed.",
      "Context size, cost and plan limits, always there.",
    ],
  },
  {
    id: "files",
    label: "See what they did",
    items: [
      "Files, git status and diffs of every project, on the computer and on the phone.",
      "A browser pane for the site you are building, next to the agent.",
      "Code, Markdown, pictures, PDF, sound and video open in place.",
      "Edit and save. If an agent changed the file meanwhile, you are told.",
    ],
  },
  {
    id: "phone",
    label: "On your phone",
    items: [
      "The same app, in any browser or as an Android app. On an iPhone it goes to the Home Screen.",
      "A push message when an agent needs you. Allow or deny on the spot.",
      "Start an agent, follow it, stop it.",
      "Files from the phone to a project, and back.",
      "Phones see the projects you approve. If you open your home folder too, .ssh, .aws and .config stay closed.",
      "Sign in with Google or GitHub, or scan a QR code. Access is by invitation for now.",
    ],
  },
  {
    id: "voice",
    label: "Say it",
    items: [
      "Hold a key and talk: dictation into any app.",
      "The speech model runs on your computer. It is downloaded once, when you turn dictation on.",
      "Checked by hand on macOS only.",
    ],
  },
  {
    id: "system",
    label: "At home on your computer",
    items: [
      "Starts at login, lives in the menu bar, can keep the computer awake while agents work.",
      "Tokens and estimated cost, also of conversations started elsewhere.",
      "MCP servers for Claude Code, Codex and OpenCode in one place.",
      "Light, dark, your own accent, and a picture behind the glass if you like.",
      "A Discord status you can design, off until you turn it on.",
    ],
  },
];
