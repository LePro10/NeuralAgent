/**
 * Which request a card stands for. A daemon with `ask_guard` says so itself (`CvPrompt.id` covers
 * the whole request and which one it is). An older one names only what its screen shows, so
 * everything known about the request is added: two long commands with one ending are two requests.
 * Pure, so it is tested.
 */
import type { CvPrompt } from "@neuralagent/protocol";

/** cyrb53: short, quick, enough to tell the requests of one session apart (it proves nothing). */
export function digest(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export interface AskIdentity {
  /** The request. */
  ask: string;
  /** What the card shows of it now: a question someone walks through in the terminal has several tabs. */
  key: string;
}

export function identityOf(p: CvPrompt, guard: boolean): AskIdentity {
  const q = p.question?.tool_use_id;
  if (q) {
    const ask = `q:${q}`;
    return { ask, key: `${ask}#${p.question!.tab ?? ""}` };
  }
  if (guard && p.id) return { ask: p.id, key: p.id };
  const ask = `${p.id ?? ""}#${digest(JSON.stringify([p.kind, p.title, p.options.map((o) => [o.n, o.label.replace(/^\s*\[[^\]]?\]\s*/, "")]), p.tool, p.plan, p.question]))}`;
  return { ask, key: ask };
}
