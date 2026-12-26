// What Settings search knows: every section (title, group, extra words) and the rows inside them
// a person is likely to look for by name. Pure data and matching, so it can be tested; the
// sections' content lives in the panels, and each row here names the `data-setting` anchor of the
// row it leads to.
import type { Settings } from "@neuralagent/protocol";
import { isArchived } from "../../lib/archive.ts";
import type { SectionId } from "../../lib/settingsRoute.ts";

/** Shelved with Neural: its settings, calls and the wake word are not shown, so nothing finds them. */
const shelved = isArchived("neural");

export type GroupId = "general" | "agents" | "computer" | "about";

export const GROUPS: { id: GroupId; title: string }[] = [
  { id: "general", title: "General" },
  { id: "agents", title: "Agents" },
  { id: "computer", title: "This computer" },
  // The last two need no heading.
  { id: "about", title: "" },
];

export interface SectionMeta {
  id: SectionId;
  group: GroupId;
  title: string;
  /** More words the search finds it by. */
  keywords: string[];
}

export const SECTIONS: SectionMeta[] = [
  { id: "appearance", group: "general", title: "Appearance", keywords: ["theme", "dark", "light", "mode", "colour", "color", "accent", "glass", "tint", "ai light", "glow", "allow", "interface size", "zoom", "look", "design"] },
  { id: "notifications", group: "general", title: "Notifications", keywords: ["alerts", "sound", "push", "chime", "notify"] },
  { id: "agents", group: "agents", title: "Agents", keywords: ["install", "cli", "claude", "codex", "gemini", "opencode", "catalog", "default agent", "chat", "terminal", "view"] },
  { id: "profiles", group: "agents", title: "Profiles", keywords: ["launch", "arguments", "model", "custom", "command"] },
  { id: "mcp", group: "agents", title: "MCP servers", keywords: ["tools", "servers", "mcp", "connectors", "import"] },
  { id: "workspaces", group: "agents", title: "Workspaces", keywords: ["folders", "projects", "approve", "approved", "rename", "remove"] },
  { id: "neural", group: "general", title: "Neural", keywords: ["orchestrator", "model", "llm", "api key", "provider", "anthropic", "openai", "ollama", "neuralhub"] },
  { id: "voice", group: "general", title: "Voice", keywords: ["dictation", "speech", "microphone", "shortcut", "voice models"] },
  { id: "calls", group: "general", title: "Calls", keywords: ["call", "voice", "pace", "speed", "speaker", "earpiece", "audio"] },
  { id: "remote", group: "computer", title: "Remote access", keywords: ["phone", "devices", "pair", "pairing", "account", "sign in", "relay", "remote", "qr", "code"] },
  { id: "system", group: "computer", title: "System", keywords: ["permissions", "full disk access", "accessibility", "microphone", "autostart", "login", "boot", "startup", "service", "restart", "keep awake", "sleep", "resume", "advanced"] },
  { id: "discord", group: "computer", title: "Discord", keywords: ["rich presence", "status", "profile", "game", "tokens", "streak"] },
  { id: "about", group: "about", title: "About and updates", keywords: ["version", "update", "updates", "changelog", "release notes", "what's new", "tour", "website", "terms", "imprint"] },
  { id: "privacy", group: "about", title: "Privacy and support", keywords: ["privacy", "usage statistics", "telemetry", "analytics", "report", "problem", "bug", "support", "help", "diagnostics", "logs", "feedback"] },
];

export interface IndexRow {
  section: SectionId;
  /** The `data-setting` value of the row (or group) in the section. */
  anchor: string;
  label: string;
  keywords?: string[];
  /** Only where a finger is the pointer (ScreenCorners.tsx). */
  touch?: true;
}

/** Rows worth finding by name. Keep labels equal to what the row says on screen. */
export const ROWS: IndexRow[] = [
  { section: "appearance", anchor: "mode", label: "Theme: light or dark", keywords: ["theme", "system", "appearance", "mode"] },
  { section: "appearance", anchor: "accent", label: "Accent colour", keywords: ["color", "blue", "orange", "tint"] },
  { section: "appearance", anchor: "clarity", label: "Glass clarity", keywords: ["translucency", "frosted", "clear", "transparent", "blur"] },
  { section: "appearance", anchor: "tint", label: "Window tint", keywords: ["accent", "colour", "color"] },
  { section: "appearance", anchor: "wallpaper", label: "Background", keywords: ["wallpaper", "picture", "image"] },
  { section: "appearance", anchor: "light", label: "Light around agents", keywords: ["ai light", "glow", "ring", "edge", "border", "orange", "needs you", "alerts", "working", "island"] },
  { section: "appearance", anchor: "light-composer", label: "Light on the message field", keywords: ["ai light", "glow", "composer", "prompt"] },
  { section: "appearance", anchor: "allow-button", label: "Allow button: left or right", keywords: ["deny", "cancel", "ok", "yes", "button order", "side", "dialog", "swap"] },
  { section: "appearance", anchor: "screen-corners", label: "Screen corners", keywords: ["radius", "round", "edge", "border"], touch: true },
  { section: "appearance", anchor: "zoom", label: "Interface size", keywords: ["zoom", "scale", "bigger", "smaller", "text size", "font"] },
  { section: "notifications", anchor: "alerts", label: "When an agent finishes, needs you or fails", keywords: ["sound", "chime", "push", "notification"] },
  { section: "notifications", anchor: "notify-scope", label: "Notify me about", keywords: ["which agents", "only mine", "all agents", "prompted"] },
  { section: "notifications", anchor: "test", label: "Send a test alert", keywords: ["try", "sound", "chime"] },
  { section: "notifications", anchor: "sound", label: "Alert sound", keywords: ["sound", "chime", "tone", "finished", "glass", "drop", "bell"] },
  { section: "agents", anchor: "default-agent", label: "Default agent", keywords: ["new agent"] },
  { section: "agents", anchor: "claude-view", label: "Open Claude agents as", keywords: ["chat", "terminal", "default view"] },
  { section: "agents", anchor: "available", label: "Install an agent", keywords: ["claude code", "codex", "gemini", "opencode", "cli", "available"] },
  { section: "agents", anchor: "refresh", label: "Look for agents again", keywords: ["refresh", "detect", "installed"] },
  { section: "profiles", anchor: "new", label: "New profile", keywords: ["add", "create", "arguments", "model"] },
  { section: "mcp", anchor: "add", label: "Add an MCP server", keywords: ["new", "tool", "github"] },
  { section: "mcp", anchor: "import", label: "Import from Claude Code and Codex", keywords: ["copy", "existing", "servers"] },
  { section: "workspaces", anchor: "list", label: "Approved workspaces", keywords: ["approve", "phones", "without asking"] },
  { section: "workspaces", anchor: "left", label: "Folders no agent uses", keywords: ["worktree", "worktrees", "branch", "left over", "clean up", "merge", "discard", "disk space"] },
  { section: "neural", anchor: "provider", label: "Model provider", keywords: ["neuralhub", "anthropic", "openai", "ollama"] },
  { section: "neural", anchor: "key", label: "API key", keywords: ["secret", "token", "keychain"] },
  { section: "neural", anchor: "models", label: "Chat and call model", keywords: ["model name", "address", "base url"] },
  { section: "neural", anchor: "test", label: "Test the connection", keywords: ["check", "ping"] },
  { section: "voice", anchor: "dictation", label: "Hold to dictate", keywords: ["dictation", "speech to text", "shortcut", "hotkey"] },
  { section: "voice", anchor: "history", label: "Recent dictations", keywords: ["history", "lost text", "copy"] },
  { section: "voice", anchor: "wake", label: "Listen for “Hey Neural”", keywords: ["wake word", "learn my voice"] },
  { section: "voice", anchor: "duck", label: "Lower other audio while I talk", keywords: ["music", "spotify", "volume", "duck"] },
  { section: "voice", anchor: "models", label: "Voice models", keywords: ["download", "parakeet", "sherpa"] },
  { section: "calls", anchor: "voice", label: "Neural’s voice", keywords: ["pitch", "higher", "lower", "hear it"] },
  { section: "calls", anchor: "pace", label: "Speaking pace", keywords: ["speed", "calm", "brisk"] },
  { section: "calls", anchor: "output", label: "Earpiece or speaker", keywords: ["call audio", "headset", "loud"] },
  { section: "remote", anchor: "enable", label: "Remote access on or off", keywords: ["disconnect", "pause", "phones"] },
  { section: "remote", anchor: "pair", label: "Add a phone", keywords: ["qr", "code", "scan", "pair"] },
  { section: "remote", anchor: "devices", label: "Paired devices", keywords: ["remove", "revoke", "phone", "browser"] },
  { section: "remote", anchor: "home", label: "Home folder on phones", keywords: ["files", "browse"] },
  { section: "remote", anchor: "activity", label: "Remote activity", keywords: ["audit", "log", "what phones did"] },
  { section: "remote", anchor: "key", label: "This computer’s key", keywords: ["security", "fingerprint", "code", "compare", "end to end", "encryption"] },
  { section: "remote", anchor: "sign-out", label: "Sign out", keywords: ["account", "log out", "everywhere"] },
  { section: "system", anchor: "permissions", label: "Permissions", keywords: ["full disk access", "accessibility", "microphone", "screen recording", "repair"] },
  { section: "system", anchor: "autostart", label: "Start at login", keywords: ["autostart", "boot", "background service", "startup", "open the window"] },
  { section: "system", anchor: "keep-awake", label: "Keep the computer awake", keywords: ["sleep", "battery", "power", "caffeinate"] },
  { section: "system", anchor: "awake-waiting", label: "Keep awake also while one waits for you", keywords: ["sleep", "battery", "phone"] },
  { section: "system", anchor: "resume", label: "Resume agents after a restart", keywords: ["restart", "crash", "continue"] },
  { section: "system", anchor: "service", label: "Background service", keywords: ["daemon", "restart the service", "running since"] },
  { section: "discord", anchor: "level", label: "Show on my Discord profile", keywords: ["rich presence", "off", "stats", "detailed", "custom", "project names", "party size", "elapsed time"] },
  { section: "about", anchor: "updates", label: "Check for updates", keywords: ["version", "install", "update", "new version"] },
  { section: "about", anchor: "notes", label: "What’s new", keywords: ["release notes", "changelog", "changes"] },
  { section: "about", anchor: "tour", label: "Take the tour again", keywords: ["welcome", "intro", "onboarding", "help"] },
  { section: "privacy", anchor: "stats", label: "Share anonymous usage statistics", keywords: ["telemetry", "analytics", "tracking", "opt out"] },
  { section: "privacy", anchor: "report", label: "Report a problem", keywords: ["bug", "feedback", "support", "log", "diagnostics"] },
  { section: "privacy", anchor: "reports", label: "Your reports", keywords: ["answers", "team", "support"] },
];

const fold = (s: string) => s.toLowerCase().replace(/[’']/g, "'");

/** Every word of `query` appears in one of `parts` (any case). An empty query matches nothing here. */
export function matches(query: string, ...parts: (string | undefined)[]): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  const hay = fold(parts.filter(Boolean).join("  "));
  return words.every((w) => hay.includes(w));
}

const groupTitle = (id: GroupId) => GROUPS.find((g) => g.id === id)?.title ?? "";

export interface SearchResult {
  sections: SectionMeta[];
  rows: IndexRow[];
}

/**
 * What a query finds, among the sections that exist on this device (`available`): sections by
 * title, keywords or group name; rows by label, keywords or their section's title. A row is left
 * out when its label only repeats the section that already matched by title. `without`: rows a
 * section does not draw right now ("voice/wake").
 */
export function searchSettings(query: string, available: readonly SectionId[] = SECTIONS.map((s) => s.id), without: readonly string[] = [], touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches): SearchResult {
  const on = new Set(available.filter((s) => !shelved || (s !== "neural" && s !== "calls")));
  const sections = SECTIONS.filter((s) => on.has(s.id) && matches(query, s.title, s.keywords.join(" "), groupTitle(s.group)));
  const rows = ROWS.filter((r) => on.has(r.section) && (touch || !r.touch) && !(shelved && r.section === "voice" && r.anchor === "wake") && !without.includes(`${r.section}/${r.anchor}`) && matches(query, r.label, (r.keywords ?? []).join(" ")));
  return { sections, rows };
}

/** The rows of System → Long tasks that are not drawn right now (`without`). */
export const powerRowsMissing = (settings: Pick<Settings, "awake_waiting" | "keep_awake"> | undefined): string[] =>
  awakeWaitingShows(settings) ? [] : ["system/awake-waiting"];
/** An older service does not know it, and with "Never" there is nothing to add to. */
export const awakeWaitingShows = (s: Pick<Settings, "awake_waiting" | "keep_awake"> | undefined) => !!s && s.awake_waiting !== undefined && s.keep_awake !== "off";
/** What the row does and when not, as crates/na-daemon/src/awake.rs decides it: no paired phone, no staying awake. */
export const awakeWaitingNote = (mode: Settings["keep_awake"]) =>
  `Needs a paired phone. For up to 2 hours, ${mode === "while_working_on_power" ? "only on power" : "not on a battery below 20%"}`;

export const sectionMeta = (id: string) => SECTIONS.find((s) => s.id === id);
