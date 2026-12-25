/**
 * What the chat's run bar says (pure, tested in `runPhrase.test.ts`). The bar is the library's
 * `RunStatusBar` over the conversation, as in Fluid Goo's Claude Code example: the state once
 * (Working, Needs you, Done, Failed, Stopped), ONE phrase for what Claude does right now
 * ("Pondering", "Reading Composer.tsx", "Running npm test") and one clock.
 */
import type { Use } from "./toolText.ts";
import { inputOf, isEdit, str, toolTitle } from "./toolText.ts";

/** The library's `RunState` (spelled out: no library code in here). */
export type RunBarState = "running" | "paused" | "done" | "error" | "stopped";

export interface RunInput {
  /** Claude works on a turn (or a sent message is on its way). */
  working: boolean;
  /** What Claude asks right now (`CvPrompt.kind`: permission, question, plan, confirm, menu); null when it asks nothing. */
  asking: string | null;
  /** The newest call without a result (running now, or the one a permission is about). */
  pending: Use | null;
  /** The running turn's last piece is text: the answer is being written. */
  writing: boolean;
  /** The CLI's own word for what it does ("Pondering"), "" when it shows none. */
  word: string;
  /** The last turn ended in an API error. */
  failed: boolean;
}

export function runState(i: RunInput): RunBarState {
  if (i.asking) return "paused";
  if (i.working) return "running";
  return i.failed ? "error" : "done";
}

/** The last part of a path ("src/a/Composer.tsx" → "Composer.tsx"). */
const fileOf = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;
/** A command's first two words ("npm test -- search" → "npm test"); a 360 px bar has little room. */
const firstWords = (c: string) => c.trim().split(/\s+/).slice(0, 2).join(" ");

/** What a running call does, as one short phrase. */
export function callPhrase(use: Use): string {
  const input = inputOf(use);
  const mcp = toolTitle(use.name).mcp;
  if (mcp) return `Asking ${mcp}`;
  switch (use.name) {
    case "Read":
      return `Reading ${fileOf(str(input.file_path))}`.trim();
    case "Grep":
    case "Glob":
    case "LS":
      return "Searching";
    case "Bash":
      return `Running ${firstWords(str(input.command))}`.trim();
    case "BashOutput":
    case "Monitor":
      return "Watching a command";
    case "WebFetch":
      return "Reading a web page";
    case "WebSearch":
      return "Searching the web";
    case "Task":
    case "Agent":
      return str(input.description) || "Running an agent";
    case "Skill":
      return "Loading skill";
    case "ToolSearch":
      return "Loading tools";
    case "TodoWrite":
      return "Updating the checklist";
    default:
      if (isEdit(use.name)) return `Editing ${fileOf(str(input.file_path ?? input.notebook_path))}`.trim();
      return "Working";
  }
}

/**
 * The bar's phrase. While Claude asks, the kind of ask ("Needs you · Question"; the Gate under
 * the bar says the rest). Once a run has finished the bar says "Done · 30 s" by itself: no phrase.
 */
export function runStep(i: RunInput): string | undefined {
  if (i.asking) {
    if (i.asking === "question") return "Question";
    if (i.asking === "plan") return "Plan";
    if (i.asking === "permission" && i.pending) return i.pending.name === "Bash" ? "Command" : isEdit(i.pending.name) ? "Edit" : "Permission";
    return undefined;
  }
  if (!i.working) return undefined;
  if (i.pending) return callPhrase(i.pending);
  if (i.writing) return "Writing the answer";
  return i.word || "Thinking";
}

/** A run's clock: "0:42", "12:05", "1:58:20". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
