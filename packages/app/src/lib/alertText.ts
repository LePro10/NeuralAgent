// What a system notification about an agent says (lib/alerts.ts, App.tsx): the agent's name as the
// title, and as the body what it said or wants. "Finished": its last message, markdown stripped,
// about 140 characters. "Needs you": what it asks for, as the daemon worded it from the permission
// hook ("Wants to run: npm test", "Wants to edit src/app.ts"). "Failed": the error. A screen line
// that is only a menu entry or shell plumbing says nothing, so the plain word stands in for it.
import { plainText } from "./agentui.ts";
import { isNoiseLine } from "./agentReason.ts";

export type AlertKind = "done" | "waiting" | "error";

export const ALERT_TEXT: Record<AlertKind, string> = { done: "Finished", waiting: "Needs your input", error: "Stopped with an error" };

/** How long a notification body may get before it is cut at a word. */
export const BODY_MAX = 140;

/** A terminal menu line ("❯ 1. Yes", "› 2. No") says nothing on its own. */
const MENU_LINE = /^\s*[❯›>]?\s*\d+[.)]\s/;

/** `s` cut to `max` characters at a word, with an ellipsis. */
export function clipText(s: string, max = BODY_MAX): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}

/**
 * Plain text worth showing, or "" when it is empty, a menu entry or plumbing. Its lines (a heading,
 * list items) become sentences of one line: "## Done" + "- tests pass" → "Done. Tests pass."
 */
function said(s: string | null | undefined): string {
  if (!s || MENU_LINE.test(s) || isNoiseLine(s)) return "";
  const lines = s
    .replace(/```[\s\S]*?```/g, "\n")
    .split(/\n+/)
    .map((l) => plainText(l))
    .filter(Boolean);
  return lines.length < 2 ? (lines[0] ?? "") : lines.map((l) => (/[.!?:;…,]$/.test(l) ? l : `${l}.`)).join(" ");
}

export interface AlertSession {
  title?: string;
  last_message?: string;
}

/** Title and body of the notification for an `attention` event (`text` is the daemon's line). */
export function alertNotice(kind: AlertKind, session: AlertSession | undefined, text: string): { title: string; body: string } {
  const title = session?.title?.trim() || "Agent";
  // The daemon's "done" line is only the first line of the message; the session has all of it.
  const words = kind === "done" ? said(session?.last_message) || said(text) : said(text);
  return { title, body: words ? clipText(words) : ALERT_TEXT[kind] };
}
