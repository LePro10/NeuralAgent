// What an agent's row says under its title (agents/rows.tsx, the phone's agent screen). Pure, so
// it is unit-tested (said.test.ts).
import { isNoiseLine } from "../../lib/agentReason.ts";

/** What the agent said, when that says more than the row already does (not a hook's name, not its own title again). */
export function saidLine(s: { title: string }, said: string): string {
  const q = said.trim();
  // A hook's bare name ("PermissionRequest") is the protocol talking, not the agent.
  // A shell's job line ("[1] 44221") is plumbing.
  if (!q || isNoiseLine(q) || /^\[\d+\]\s+\d+$/.test(q) || /^[A-Z][a-z]+(?:[A-Z][a-z]+)+$/.test(q)) return "";
  // The cut-off tail of a wrapped terminal line ("s)") says nothing.
  if (q.replace(/[^\p{L}\p{N}]/gu, "").length < 2) return "";
  const a = q.toLowerCase();
  const b = s.title.trim().toLowerCase();
  return a.startsWith(b) || b.startsWith(a) ? "" : q;
}

/**
 * A working agent's row says what it does now: the live line of its screen, else what it was asked.
 * Its last message is the answer to an earlier turn, so it is left out.
 */
export function workingLine(s: { title: string; last_line?: string; prompt?: string }): string {
  // A bare "Working" only repeats the heading and the row's symbol: what it was asked says more.
  const words = liveWords(s.last_line ?? "");
  return saidLine(s, /^working\W*$/i.test(words) ? "" : words) || saidLine(s, s.prompt ?? "");
}

/**
 * A CLI's working line without what changes all the time: the spinner glyph, the clock and token
 * counter in brackets, and a second ellipsis. "✻ Pondering… (29s · ↓ 1.2k tokens)" → "Pondering…".
 */
export function liveWords(line: string): string {
  return line
    .trim()
    .replace(/^[✻✽✶✳✢✦·*•◦⏺∙]+\s+/, "")
    // Cut off by the screen's width, the bracket may not close.
    .replace(/\s*\((?=[^)]*(\b\d+\s*[smh]\b|tokens|esc to))[^)]*\)?\s*$/, "")
    .replace(/(…|\.{3}){2,}/g, "…");
}
