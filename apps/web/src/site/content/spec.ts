// The spec sheet: everything the product does, grouped. Facts only. Neural, Autopilot and History are shelved (D98): not here.
// One plain line each. No version badges here: the page ships together with the release that has all of it.
import {
  Activity, ArrowDownToLine, AudioLines, Bell, BellRing, Command, Coins, Download, FileCode, FileDiff, FilePen, FolderLock, FolderTree, GitBranch, GitCompare, Globe, Gauge, Image, Inbox, Keyboard, LayoutGrid, ListChecks, ListPlus, LogIn, MessageSquare, MessageSquareMore, Mic, MonitorSmartphone, Navigation, PanelTop, Palette, Plug, Plus, Power, QrCode, Radio, RefreshCw, Scale, Server, Settings2, ShieldCheck, Slash, Smartphone, Terminal, Upload, Users, Volume1, ZoomIn, Monitor, type LucideIcon,
} from "./icons";

export interface SpecItem { icon: LucideIcon; term: string; line: string }
export interface SpecGroup { id: string; label: string; icon: LucideIcon; items: SpecItem[] }

export const SPEC: SpecGroup[] = [
  {
    id: "agents",
    label: "Agents and the grid",
    icon: LayoutGrid,
    items: [
      { icon: LayoutGrid, term: "Split-grid panes", line: "Panes split into a grid, with tabs. The layout is saved per workspace and comes back when you reopen." },
      { icon: FolderTree, term: "Workspaces", line: "In the sidebar. Rename in place, pin, drag to reorder, copy the folder path." },
      { icon: Radio, term: "One look, you know who needs you", line: "A working agent's pane edge wears the AI light, as does its run bar and message field. One that needs you turns orange and breathes, a failed one pulses red, a finished one is still. A capsule in the toolbar jumps to the one that needs you. Settings can reduce the light to alerts only." },
      { icon: Activity, term: "Live status", line: "Working, needs you, done or failed, said the same way everywhere." },
      { icon: Gauge, term: "Exact status for two agents", line: "Claude Code and Codex report exact status per process, without editing your own config. The rest is read from output and prompts." },
      { icon: ListChecks, term: "Agents dashboard", line: "Every agent across all workspaces in one list, with its status. It is the home page." },
      { icon: Server, term: "Background service", line: "One service owns every agent process, so closing or updating the app never stops one." },
      { icon: Terminal, term: "Terminal restore", line: "Reattach to a formatted snapshot with scrollback, then live output." },
      { icon: Command, term: "Command palette", line: "Cmd-K for workspaces, pages and actions. Cmd-1 to 9 switch workspace." },
      { icon: ZoomIn, term: "Interface size", line: "80 to 150 percent, with keys, scroll wheel or pinch." },
      { icon: Download, term: "Detect and install", line: "Finds the CLIs already on your computer. A missing one installs into a pane in one click." },
    ],
  },
  {
    id: "claude",
    label: "Claude Code as a chat",
    icon: MessageSquare,
    items: [
      { icon: MessageSquare, term: "Readable chat", line: "Claude Code as a conversation. Tool steps fold into one line, like Ran 6 commands, read 3 files." },
      { icon: FileDiff, term: "Real diffs", line: "Edits show the actual diff." },
      { icon: ShieldCheck, term: "Claude-style cards", line: "Permission cards, plan approval and multiple-choice questions look like Claude's own." },
      { icon: Image, term: "Pictures", line: "Images Claude reads or screenshots show under the step. Tap for a full-screen viewer with zoom, copy and save." },
      { icon: Slash, term: "Command palette", line: "Every Claude Code command, grouped, plus your own commands, skills and plugins. Search, recents, argument hints." },
      { icon: Terminal, term: "Shell and notes", line: "`!command` runs a shell command. `# note` asks Claude to remember." },
      { icon: Gauge, term: "Context sheet", line: "Real context size and cost, Compact, Start fresh and plan limits." },
      { icon: Users, term: "Subagents", line: "Running subagents, background shells and monitors, live. Each subagent opens its own transcript." },
      { icon: ListPlus, term: "Queued messages", line: "What you type while Claude works waits as a chip you can edit." },
      { icon: ArrowDownToLine, term: "Follows the end", line: "Scroll follows while Claude writes, stops when you scroll up, and shows an N new pill." },
    ],
  },
  {
    id: "files",
    label: "Files, git and browser",
    icon: FolderTree,
    items: [
      { icon: FolderTree, term: "Files", line: "Browse a project: sort, search, hidden files and git changes." },
      { icon: FileCode, term: "Opens what you have", line: "Code with line numbers and colours, Markdown, pictures, PDF, audio and video. Big files open their first part." },
      { icon: FilePen, term: "Edit and save", line: "A conflict check runs if an agent changed the file meanwhile." },
      { icon: Upload, term: "To and from your phone", line: "Add files from your phone, download or share them to it, copy a path or send it to an agent." },
      { icon: GitCompare, term: "Git status and diff", line: "Per project, on the desktop and on the phone's project page." },
      { icon: GitBranch, term: "Worktrees", line: "Give an agent its own checkout from the new-agent sheet." },
      { icon: Globe, term: "Browser pane", line: "Preview a dev server inside the grid. A tunnel option previews it on your phone." },
      { icon: FolderLock, term: "Closed to phones", line: "Projects added from a phone are approved at once. .ssh, .aws, .config, Desktop, Documents, Downloads and Library stay closed to phones." },
    ],
  },
  {
    id: "phone",
    label: "Phone remote",
    icon: Smartphone,
    items: [
      { icon: MonitorSmartphone, term: "One app, three places", line: "The same app runs on the desktop, in a browser at /app and as an Android app." },
      { icon: LogIn, term: "Sign in", line: "With Google or GitHub. Access is approved on request." },
      { icon: QrCode, term: "Pair by QR", line: "The code also pins your computer's key fingerprint." },
      { icon: LayoutGrid, term: "Three tabs", line: "Agents, Projects, Settings. Every screen has its own address, so Back always goes one step." },
      { icon: Navigation, term: "Floating bar", line: "One floating bar on the agent screen. Tap it for project, other agents and actions; swipe it for the next agent." },
      { icon: Plus, term: "New agent sheet", line: "Pick project, agent and first prompt. Optionally give it its own worktree." },
      { icon: Inbox, term: "Inbox", line: "Needs you, Working, Done." },
      { icon: Keyboard, term: "Phone terminals", line: "One compact key row above the keyboard." },
      { icon: ShieldCheck, term: "Allow or Deny", line: "An agent asks, the phone buzzes, you answer from the lock screen or the app." },
      { icon: Bell, term: "Push", line: "Web Push in the browser (on iPhone after Add to Home Screen), FCM on Android. Tap a notification to open that agent." },
      { icon: BellRing, term: "Alerts per device", line: "Sound, banner, both or none. No sound while you look at that agent." },
      { icon: Smartphone, term: "Android extras", line: "Home-screen widget, quick-settings tile and lock-screen calls." },
      { icon: RefreshCw, term: "Restart the service", line: "From the phone, when the computer's service needs a kick." },
    ],
  },
  {
    id: "voice",
    label: "Dictation",
    icon: Mic,
    items: [
      { icon: Mic, term: "Dictation anywhere", line: "Push to talk types into any app. The listening pill follows your voice level." },
      { icon: AudioLines, term: "Local speech to text", line: "The speech model runs on your computer and is downloaded once, when you turn dictation on." },
      { icon: Volume1, term: "Other audio ducks", line: "Music drops to a quiet level while you dictate." },
      { icon: Monitor, term: "Platforms", line: "Verified on macOS only. The local speech model is not yet tested by hand on Windows or Linux." },
    ],
  },
  {
    id: "system",
    label: "System",
    icon: Settings2,
    items: [
      { icon: RefreshCw, term: "Auto-update", line: "Offers the update and shows what is new. Running agents keep going." },
      { icon: Power, term: "Starts with the computer", line: "Start the service at login or at boot. It restarts itself if it stops, and one click sets up all permissions." },
      { icon: PanelTop, term: "Tray and keep awake", line: "Lives in the tray or menu bar, with an option to keep the computer awake." },
      { icon: Plug, term: "MCP servers", line: "Add and edit servers in Settings, per agent." },
      { icon: Coins, term: "Usage and cost", line: "Tokens and estimated cost at API list prices, including conversations started outside NeuralAgent." },
      { icon: MessageSquareMore, term: "Discord presence", line: "Rich Presence with a designable card: presets or your own lines, with a live preview." },
      { icon: Palette, term: "Appearance", line: "System, light or dark, your accent, glass clarity and tint, an optional picture behind the window." },
      { icon: Gauge, term: "Light on memory", line: "Idle memory on a Mac fell from about 1.3 GB to well under 100 MB. The dictation model is freed five minutes after its last use." },
      { icon: Scale, term: "Open source", line: "AGPL-3.0, public on GitHub." },
    ],
  },
];
