// Phones: what a waiting agent asks, small enough to answer from the Agents list. A yes/no
// permission menu of the CLI becomes Allow / Deny; anything richer (a question with choices, a
// plan) is answered on the agent's own screen. Pure, tested in lib/phoneAnswer.test.ts.
import type { CvPrompt } from "@neuralagent/protocol";

export interface QuickAnswer {
  /** The key the CLI takes for "Yes". */
  allow: string;
  /** The key for "No"; some menus have none. */
  deny?: string;
}

const clean = (label: string) => label.trim();

/** Allow / Deny for a plain yes/no menu; null when the menu asks more than that. */
export function quickAnswer(p: CvPrompt | null | undefined): QuickAnswer | null {
  if (!p) return null;
  if (p.kind && p.kind !== "permission" && p.kind !== "confirm") return null;
  const allow = p.options.find((o) => /^yes\.?$/i.test(clean(o.label)));
  if (!allow) return null;
  const deny = p.options.find((o) => /^no\b/i.test(clean(o.label)));
  return { allow: allow.n, deny: deny?.n };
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
