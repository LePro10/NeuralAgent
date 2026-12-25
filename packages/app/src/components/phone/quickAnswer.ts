// What a waiting agent asks, small enough to answer from a list. A yes/no request becomes
// Allow / Deny only when all of it fits into the row: a yes is for what was seen. Anything longer
// or richer (a change to a file, a question with choices, a plan) is answered on the agent's own
// screen. Pure, tested in lib/phoneAnswer.test.ts.
import type { CvPrompt } from "@neuralagent/protocol";
import { askTitle, asPermission, fitsScreen, permissionView } from "../claude/asks.ts";

export interface QuickAnswer {
  /** The number the CLI takes for "Yes". */
  allow: string;
  /** The number for "No"; some menus have none. */
  deny?: string;
  /** What a yes would do, in the words of the chat's card (a plain dialog has its own words only). */
  title?: string;
  /** Everything it says yes to. */
  what: string;
  /** `what` is a command, a path or an address, not a sentence. */
  code?: boolean;
  /** What else belongs to it: the call's own description, how it runs. */
  note?: string;
}

/** So much is read at a glance, and shown without cutting. */
const LINES = 4;
const CHARS = 240;
const small = (t: string) => t.length <= CHARS && t.split("\n").length <= LINES;

/** Allow / Deny for a request that stands whole in the row; null when it says more, or asks more. */
export function quickAnswer(p: CvPrompt | null | undefined): QuickAnswer | null {
  if (!p || p.cut) return null;
  if (p.kind && p.kind !== "permission" && p.kind !== "confirm") return null;
  // A menu with any other sentence in it is answered where all of them can be read.
  const { allow, deny } = asPermission(p) ?? {};
  if (!allow) return null;
  // The call behind it, and only while the screen says the same: whoever tied them may be wrong.
  if (p.tool) {
    if (!fitsScreen(p, p.tool)) return null;
    const v = permissionView(p, null, (path) => path);
    if (!v || v.edit || !v.input || !small(v.input) || !small(v.reason)) return null;
    return { allow, deny, title: askTitle(v), what: v.input, code: true, ...(v.reason ? { note: v.reason } : {}) };
  }
  // A plain dialog ("Trust this folder?") is its own words. A permission without its call is not.
  if (p.kind !== "confirm" || p.title.includes("```") || !small(p.title.trim()) || !p.title.trim()) return null;
  return { allow, deny, what: p.title.trim() };
}

/**
 * The menu's question in one sentence: its last line that ends with a question mark, else its
 * first line. Boxed text (the command, a diff) and the CLI's tips are left out.
 */
export function promptQuestion(p: CvPrompt | null | undefined): string {
  if (!p) return "";
  const lines: string[] = [];
  let boxed = false;
  for (const raw of p.title.split("\n")) {
    const l = raw.trim();
    if (l === "```") boxed = !boxed;
    else if (!boxed && l && !/^tip:/i.test(l)) lines.push(l);
  }
  return [...lines].reverse().find((l) => l.endsWith("?")) ?? lines[0] ?? "";
}
