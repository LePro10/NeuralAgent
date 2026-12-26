/**
 * Entries → what the library's transcript parts need (pure; tested in `lib/cvKit.test.ts`).
 * `entries.ts` decides what a turn is made of; this file decides how it is laid out: which
 * entries hang under which prompt, which steps fold into one line, what a turn's footer and
 * receipts say. No React and no library code in here.
 */
import type { CvBlock } from "@neuralagent/protocol";
import { last as lastOf } from "../../lib/last.ts";
import type { Entry, Step, Turn } from "./entries.ts";
import { deniedReason, duration, inputOf, isPathTool, metaOf, short, str, toolArg, toolTitle, verbOf, type Res, type Row, type Use } from "./toolText.ts";

type UserEntry = Extract<Entry, { t: "user" }>;

export interface PromptTurn {
  key: string;
  /** The owner's message; null for what came before the first prompt (history that starts mid-turn). */
  user: UserEntry | null;
  body: Exclude<Entry, UserEntry>[];
}

/**
 * Every prompt with what Claude did for it. `was`: the last answer; a turn made of the same entries
 * is the same object again, so an update draws only the turn it touches.
 */
export function promptTurns(entries: Entry[], was: readonly PromptTurn[] = []): PromptTurn[] {
  const out = group(entries);
  if (!was.length) return out;
  const old = new Map(was.map((t) => [t.key, t]));
  return out.map((t) => {
    const o = old.get(t.key);
    return o && o.user === t.user && o.body.length === t.body.length && o.body.every((e, i) => e === t.body[i]) ? o : t;
  });
}

function group(entries: Entry[]): PromptTurn[] {
  const out: PromptTurn[] = [];
  for (const e of entries) {
    if (e.t === "user") out.push({ key: e.key, user: e, body: [] });
    else {
      if (!out.length) out.push({ key: "lead", user: null, body: [] });
      out[out.length - 1]!.body.push(e);
    }
  }
  return out;
}

export type TurnState = "running" | "waiting" | "error" | "interrupted" | "done";

/** The state of a prompt's turn: live only for the newest one, else what its last piece says. */
export function turnState(t: PromptTurn, last: boolean, working: boolean, waiting: boolean): TurnState {
  if (last && waiting) return "waiting";
  if (last && working) return "running";
  const turn = lastOf(t.body, (e): e is Turn => e.t === "turn");
  const end = turn?.pieces[turn.pieces.length - 1];
  if (end?.t === "note" && end.block.k === "error") return "error";
  return "done";
}

/** "Worked for 2m 10s": the turn's own duration lines, added up (they are not rows of their own). */
export function turnFooter(t: PromptTurn): string | null {
  let ms = 0;
  for (const e of t.body) {
    if (e.t === "turn") for (const p of e.pieces) if (p.t === "note" && p.block.k === "duration") ms += p.block.ms;
    if (e.t === "system") for (const b of e.m.blocks) if (b.k === "duration") ms += b.ms;
  }
  return ms >= 1000 ? `Worked for ${duration(ms)}` : null;
}

// ───────────── tool lines ─────────────

/** Reads and searches: a run of them is one line when there is little room. */
const LOOKING = new Set(["Read", "Grep", "Glob", "LS"]);

export type StepLine =
  | { t: "think"; key: string; step: Extract<Step, { t: "think" }> }
  | { t: "tool"; key: string; step: Extract<Step, { t: "tool" }> }
  /** Several finished look-ups folded into one line. */
  | { t: "looked"; key: string; steps: Extract<Step, { t: "tool" }>[] };

/**
 * The lines of a run of steps. Wide: one line per call. `fold`: consecutive finished reads and
 * searches become one line ("Read 3 files, 2 searches"); a running or failed one stays its own.
 */
export function stepLines(steps: Step[], fold: boolean, quiet: (s: Extract<Step, { t: "tool" }>) => boolean): StepLine[] {
  const out: StepLine[] = [];
  for (const s of steps) {
    if (s.t === "think") {
      out.push({ t: "think", key: s.key, step: s });
      continue;
    }
    const prev = out[out.length - 1];
    if (fold && LOOKING.has(s.use.name) && quiet(s)) {
      if (prev?.t === "looked") prev.steps.push(s);
      else if (prev?.t === "tool" && LOOKING.has(prev.step.use.name) && quiet(prev.step)) out[out.length - 1] = { t: "looked", key: prev.key, steps: [prev.step, s] };
      else out.push({ t: "tool", key: s.key, step: s });
    } else out.push({ t: "tool", key: s.key, step: s });
  }
  return out;
}

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Read 2 files, 1 search" / "Searched 3 times". */
export function lookedTitle(names: string[]): string {
  const files = names.filter((n) => n === "Read").length;
  const lists = names.filter((n) => n === "LS").length;
  const searches = names.length - files - lists;
  const parts = [files ? `Read ${counted(files, "file", "files")}` : "", lists ? `${files ? "listed" : "Listed"} ${counted(lists, "folder", "folders")}` : ""].filter(Boolean);
  if (!parts.length) return `Searched ${counted(searches, "time", "times")}`;
  if (searches) parts.push(counted(searches, "search", "searches"));
  return parts.join(", ");
}

/** A path that is too long for the line loses its folders from the left: the file name is what you glance at. */
export function shortPath(path: string, room: number): string {
  const parts = path.split("/");
  let cut = false;
  while (parts.length > 1 && parts.join("/").length + (cut ? 2 : 0) > room) {
    parts.shift();
    cut = true;
  }
  return (cut ? "…/" : "") + parts.join("/");
}

export interface ToolLine {
  /** What the tool worked on (set in mono after the register's verb). */
  target: string;
  /** A whole line of our own, for tools the register has no sentence for. */
  title?: string;
  /** MCP: server and tool, shown in place of the register's "Called". */
  mcp?: { server: string; tool: string };
}

/** The words of one tool row. `rel` makes a path relative to the session's folder. */
export function toolLine(use: Use, rel: (p: string) => string, room = 48): ToolLine {
  const input = inputOf(use);
  const raw = toolArg(use.name, input);
  const oneLine = raw.split("\n")[0] ?? "";
  const target = isPathTool(use.name) ? shortPath(rel(raw), room) : short(oneLine, 120);
  const { title, mcp } = toolTitle(use.name);
  if (mcp) return { target, mcp: { server: mcp, tool: title } };
  switch (use.name) {
    case "TodoWrite":
      return { target: "", title: "Updated the tasks" };
    case "TaskCreate":
      return { target: "", title: `Added a task${input.subject || input.content ? `: ${short(str(input.subject ?? input.content), 60)}` : ""}` };
    case "TaskUpdate":
      return { target: "", title: `Updated a task${input.status ? ` · ${str(input.status).replace(/_/g, " ")}` : ""}` };
    case "TaskList":
      return { target: "", title: "Checked the tasks" };
    case "EnterPlanMode":
      return { target: "", title: "Entered plan mode" };
    default:
      return { target };
  }
}

/** The sentence for a tool the register does not know: our verb and the target. */
export const unknownTitle = (use: Use, target: string) => [verbOf(use.name), target].filter(Boolean).join(" ");

const WANTS: [RegExp, string][] = [
  [/^(Bash|SlashCommand)$/, "run"],
  [/^(Edit|MultiEdit|NotebookEdit)$/, "edit"],
  [/^Write$/, "write"],
  [/^Read$/, "read"],
  [/^WebFetch$/, "open"],
  [/^(Grep|Glob|WebSearch)$/, "search for"],
  [/^Skill$/, "use the skill"],
];
/** A call that waits for the owner's yes, before its target: it has not begun, so nothing says "Running". */
export const wantsTo = (name: string) => `Wants to ${WANTS.find(([re]) => re.test(name))?.[1] ?? `use ${toolTitle(name).title}`}`;

/** Trailing detail of a finished row: "4 matches", "exit 1". */
export function toolMeta(use: Use, res?: Res): string | undefined {
  const m = metaOf(res);
  if (!m) return undefined;
  if ((use.name === "Grep" || use.name === "Glob") && typeof m.count === "number") return `${m.count} ${m.count === 1 ? "match" : "matches"}`;
  if (use.name === "Bash" && m.return_code && m.return_code !== "0") return `exit ${m.return_code}`;
  return undefined;
}

// ───────────── the activity line ─────────────

/** "✻ Pondering… (3s · ↓ 1.2k tokens · esc to interrupt)" → the CLI's own word ("Pondering"); "" when it shows none. */
export function activityWord(text?: string | null): string {
  const t = (text ?? "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
  // Claude Code 2.1 while the answer streams: no spinner row, only the footer with its hint
  // ("auto mode on (shift+tab to cycle) · esc to interrupt"). That is no word for the activity.
  if (!t.includes("…") && t.includes("esc to interrupt")) return "";
  const m = /^(.*?)\s*\((.*)\)\s*$/.exec(t);
  return (m ? m[1]! : t).replace(/[….]+$/u, "").trim();
}

// ───────────── notices ─────────────

const ERROR_TITLE: Record<string, string> = {
  rate_limit: "Usage limit reached",
  overloaded: "Claude is overloaded",
  server_error: "Server error",
  invalid_request: "Request was rejected",
  refusal: "Claude declined",
};

export const errorTitle = (code?: string | null) => (code && ERROR_TITLE[code]) || "Something went wrong";

export interface NoticeLine {
  kind: "compacted" | "hook" | "error" | "info";
  tone?: "danger";
  text: string;
  detail?: string;
}

/** A block that is one system line (compaction, hook, error). Null for blocks that are rows or footers. */
export function noticeOf(block: CvBlock): NoticeLine | null {
  switch (block.k) {
    case "error":
      return { kind: "error", tone: "danger", text: errorTitle(block.code), detail: short(block.text.split("\n").find((l) => l.trim()) ?? "", 200) || undefined };
    case "hook":
      return { kind: "hook", tone: block.error ? "danger" : undefined, text: `${block.event} hook${block.error ? " failed" : " ran"}`, detail: short(block.text.trim().split("\n")[0] ?? "", 160) || undefined };
    case "compact":
      return {
        kind: "compacted",
        text: `Conversation compacted${block.trigger === "auto" ? " automatically" : ""}`,
        detail: block.pre_tokens ? `${Math.round(block.pre_tokens / 1000)}k tokens before` : undefined,
      };
    default:
      return null;
  }
}

export type LastError = Extract<CvBlock, { k: "error" }>;

/** The newest error of the conversation's last turn, for the banner over the composer. */
export function lastError(entries: Entry[]): LastError | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]!;
    if (e.t === "user") return null;
    const blocks = e.t === "turn" ? e.pieces.flatMap((p) => (p.t === "note" ? [p.block] : [])) : e.m.blocks;
    const err = [...blocks].reverse().find((b): b is Extract<CvBlock, { k: "error" }> => b.k === "error");
    if (err) return err;
    if (e.t === "turn") return null;
  }
  return null;
}

// ───────────── receipts of answered asks ─────────────

export interface ReceiptData {
  kind: "question" | "plan";
  status: "answered" | "skipped" | "approved" | "kept";
  word: string;
  choices: string[];
  title?: string;
}

/** What the owner answered to an AskUserQuestion, from its result. */
export function questionReceipt(use: Use, res?: Res): ReceiptData | null {
  if (!res) return null;
  const qs = (inputOf(use).questions as { question?: string; header?: string }[] | undefined) ?? [];
  const title = qs.map((q) => q.header || q.question || "").filter(Boolean).join(" · ") || undefined;
  if (res.is_error) return { kind: "question", status: "skipped", word: "Not answered", choices: [], title };
  const given = metaOf(res)?.answers;
  const choices =
    given && Object.keys(given).length
      ? Object.values(given)
      : [res.text.replace(/^User has answered[^:]*:\s*/i, "").replace(/\. You can now continue.*$/s, "").trim()].filter(Boolean);
  return { kind: "question", status: "answered", word: "Answered", choices: choices.map((c) => short(c.split("\n")[0] ?? "", 120)), title };
}

/** How a plan was decided, from the ExitPlanMode result. */
export function planReceipt(use: Use, res?: Res): ReceiptData | null {
  if (!res) return null;
  const title = planTitle(str(inputOf(use).plan));
  const denied = deniedReason(res);
  if (denied !== null) return { kind: "plan", status: "kept", word: "Kept planning", choices: denied ? [`“${short(denied, 120)}”`] : [], title };
  if (res.is_error) return null;
  return { kind: "plan", status: "approved", word: "Plan approved", choices: [], title };
}

/** The plan's first heading or line, as its name. */
export function planTitle(plan: string): string {
  const line = plan.split("\n").find((l) => l.trim()) ?? "";
  return short(line.replace(/^#+\s*/, "").replace(/[*_`]/g, "").trim(), 80) || "Plan";
}

/** The plan under its name: without the first heading when that is the name. */
export function planBody(plan: string): string {
  const m = /^\s*#+[^\n]*(\n|$)/.exec(plan);
  const rest = m ? plan.slice(m[0].length).trimStart() : plan;
  return m && rest && !planTitle(m[0]).endsWith("…") ? rest : plan;
}

// ───────────── diffs ─────────────


/** Rows of one hunk → a unified patch, so the diff shows the CLI's own line numbers. */
export function patchOf(rows: Row[]): string {
  const at = (pred: (r: Row) => boolean) => rows.findIndex((r) => pred(r) && r.n !== undefined);
  const before = (i: number, kinds: string) => rows.slice(0, i).filter((r) => kinds.includes(r.kind)).length;
  const iNew = at((r) => r.kind !== "-");
  const iOld = at((r) => r.kind === "-");
  const newStart = iNew >= 0 ? rows[iNew]!.n! - before(iNew, " +") : 1;
  const oldStart = iOld >= 0 ? rows[iOld]!.n! - before(iOld, " -") : newStart;
  const oldLen = rows.filter((r) => r.kind !== "+").length;
  const newLen = rows.filter((r) => r.kind !== "-").length;
  return [`@@ -${oldStart},${oldLen} +${newStart},${newLen} @@`, ...rows.map((r) => `${r.kind}${r.text}`)].join("\n");
}

/** Hunks with the CLI's line numbers go in as a patch; without numbers as before/after text. */
export function diffInput(hunks: Row[][]): { patch: string } | { before: string; after: string } {
  const all = hunks.flat();
  if (all.some((r) => r.n !== undefined)) return { patch: hunks.filter((h) => h.length).map(patchOf).join("\n") };
  const side = (k: string) => all.filter((r) => r.kind !== k).map((r) => r.text).join("\n");
  return { before: all.some((r) => r.kind !== "+") ? side("+") : "", after: side("-") };
}
