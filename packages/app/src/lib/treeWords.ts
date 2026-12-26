// What is said about an agent's own folder (its git worktree): what is in it, and what of it is nowhere else.
import type { AgentStatus, Session, WorktreeLeft, WorktreeLoss, WorktreeWork } from "@neuralagent/protocol";

const n = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? ""));
const some = (names: string[]) => (names.length > 3 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);

export const nothingLost = (l: WorktreeLoss) => !l.commits && !l.files && !l.ignored.length && !l.inside.length;

/** The agent's turn is over: nothing in its folder changes by itself any more. */
export const isFinished = (status: AgentStatus, alive: boolean) => !alive || status === "done" || status === "idle";

/** What still runs in its folder although the turn is over (a dev server it left on): "npm run dev". */
export const stillRuns = (s: Pick<Session, "alive" | "running">) => (s.alive ? list(some(s.running ?? [])) : "");

/** Its folder may change at any moment, so nothing exact can be said about it. */
export const goesOn = (s: Pick<Session, "status" | "alive" | "running">) => !isFinished(s.status, s.alive) || stillRuns(s) !== "";

/** There is work that is not where it belongs yet. */
export const hasWork = (w: WorktreeWork) => w.files > 0 || w.commits > 0;

/** "3 files" */
export const filesWords = (w: WorktreeWork) => (w.files ? n(w.files, "file") : n(w.commits, "commit"));

/** How much of it is committed: "2 commits, 1 file not committed". */
export function stateWords(w: WorktreeWork): string {
  if (!w.commits) return w.uncommitted ? "not committed" : "";
  const commits = w.files ? n(w.commits, "commit") : "";
  return [commits, w.uncommitted && `${n(w.uncommitted, "file")} not committed`].filter(Boolean).join(", ");
}

/** "1 commit, 2 files and .env" */
export const lossWords = (l: WorktreeLoss) => list([...(l.commits ? [n(l.commits, "commit")] : []), ...(l.files ? [n(l.files, "changed file")] : []), ...some([...l.ignored, ...l.inside])]);

/** What a yes to Discard deletes for good. */
export function discardText(l: WorktreeLoss, closes: boolean): string {
  const one = l.commits + l.files + l.ignored.length + l.inside.length === 1;
  return `${lossWords(l)} ${one ? "is" : "are"} nowhere else and cannot be brought back.${closes ? " The agent closes." : ""}`;
}

/** The words of the question before Discard. `w`: null when the service cannot say what is in it (an older one). */
export function discardAsk(s: Pick<Session, "status" | "alive" | "running" | "title" | "worktree">, w: WorktreeWork | null): string {
  if (goesOn(s)) return `${isFinished(s.status, s.alive) ? `Still running: ${stillRuns(s)}.` : "The agent is not finished."} Everything in its folder is deleted, and the agent closes.`;
  if (!w) return `Everything ${s.title} changed on ${s.worktree?.branch ?? "its branch"} is deleted, and the agent closes.`;
  return nothingLost(w.only_here) ? "" : discardText(w.only_here, true);
}

/** The button's words; a long branch name stays out of them. */
export const mergeWords = (w: WorktreeWork) => (w.into && w.into.length <= 18 ? `Merge into ${w.into}` : "Merge");

/** What the agent is asked when its work and the branch changed the same lines. */
export const solveWords = (into: string) => `Please merge ${into} into your branch, solve the conflicts so that both changes keep their purpose, and commit.`;

/** One line about a folder that is left over. */
export function leftWords(t: WorktreeLeft): string {
  const w = t.work;
  if (!w) return "Git cannot read it";
  const what = nothingLost(w.only_here) ? (w.commits ? `${n(w.commits, "commit")}, also on another branch` : "Nothing that is only here") : `Only here: ${lossWords(w.only_here)}`;
  return w.gone ? `${what}. The folder itself is gone` : what;
}

/** Without those that are open as a workspace of their own, or have one inside. */
export const notOpen = (all: WorktreeLeft[], open: string[]) => all.filter((t) => !open.some((p) => p === t.path || p.startsWith(`${t.path}/`) || p.startsWith(`${t.path}\\`)));

/** Those that can go without a question. */
export const empties = (all: WorktreeLeft[]) => all.filter((t) => t.work && nothingLost(t.work.only_here));

/** 1.2 GB, 340 MB, 12 KB, as the Finder counts. */
export function sizeWords(s: { bytes: number; more: boolean }): string {
  const [v, unit] = s.bytes >= 1e9 ? [s.bytes / 1e9, "GB"] : s.bytes >= 1e6 ? [s.bytes / 1e6, "MB"] : [s.bytes / 1e3, "KB"];
  return `${s.more ? "over " : ""}${unit === "GB" && v < 10 ? v.toFixed(1) : Math.max(1, Math.round(v))} ${unit}`;
}
