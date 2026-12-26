/**
 * What the CLI's menu on screen means for the Gate (the composer's glass): a permission with
 * its exact input and "always" rows, a plan with the CLI's approve options, a question, or a
 * plain menu. Pure (no React), so it is tested; `Gate.tsx` draws it with the library's asks.
 */
import type { CvPrompt } from "@neuralagent/protocol";
import { promptKind, promptTool, questionsOf, screenOptions, type PendingUse, type ScreenOption } from "./promptState.ts";
import { plainExact } from "../ask/exactText.ts";
import { toolTitle } from "./toolText.ts";

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export interface Permission {
  allow: string;
  deny?: string;
  /** Every other yes, in the CLI's words. */
  rest: AlwaysRow[];
}

/** One "always" row of the Gate: the option's number is its value. */
export interface AlwaysRow {
  value: string;
  label: string;
  /** The receipt's capsule ("always for pnpm commands"). */
  short: string;
}

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** The key the CLI prints behind an option is no part of what the option does. */
const KEY_HINT = /\s*\((?:shift\+tab|esc|ctrl\+\w+)\)\s*$/i;

/** All words of an option: an older daemon hands over the second row of a long one as its description. */
const words = (o: { label: string; description?: string | null }): string => (o.description && !o.label.endsWith(o.description) ? `${o.label}\n${o.description}` : o.label).trim();

/**
 * "Yes, and don't ask again for: rm *" → "Always allow: rm *". Only "Yes, and" and the key hint go:
 * what it allows, for how long and where is said exactly as the CLI says it.
 */
export function alwaysRow(n: string, label: string): AlwaysRow {
  const said = label.replace(/^yes,\s*(and\s+)?/i, "").replace(KEY_HINT, "").trim();
  const scope = /^don['’]t ask again(?=[\s:])/i.exec(said);
  const row = scope ? `Always allow${said.slice(scope[0].length).replace(/^\s+for\b(?=[\s:])/i, "")}` : upper(said);
  return { value: n, label: row, short: (scope ? `always for ${row.slice("Always allow".length).replace(/^[\s:]+/, "")}` : lower(row)).replace(/\s+/g, " ") };
}

/**
 * The options as Allow, Deny and "always" rows. Allow is the option that says "Yes" and nothing
 * else; Deny is one of the two sentences known to do nothing but deny. With any other option in the
 * menu it is null: then all of them are shown in the CLI's own words, and none is behind a button
 * with another name.
 */
export function asPermission(p: CvPrompt): Permission | null {
  let allow: string | undefined;
  let deny: string | undefined;
  const rest: AlwaysRow[] = [];
  for (const o of p.options) {
    const l = words(o);
    if (!allow && /^yes\.?$/i.test(l)) allow = o.n;
    else if (!deny && /^no(\.|,\s+(and\s+)?tell\s+claude\s+what\s+to\s+do\s+differently)?(\s*\(esc\))?$/i.test(l)) deny = o.n;
    else if (/^yes,\s/i.test(l)) rest.push(alwaysRow(o.n, l));
    else return null;
  }
  return allow ? { allow, deny, rest } : null;
}

/** The CLI's menu text: the tool header, the boxed command or diff (between ``` lines), the rest. */
export function parseTitle(title: string): { header: string; boxed: string; lines: string[]; question: string } {
  const boxed: string[] = [];
  const text: string[] = [];
  let inBox = false;
  for (const raw of title.split("\n")) {
    const l = raw.trim();
    if (l === "```") inBox = !inBox;
    else (inBox ? boxed : text).push(inBox ? raw : l);
  }
  const lines = text.filter((l) => !/^tip:/i.test(l));
  const question = [...lines].reverse().find((l) => /\?$/.test(l)) ?? "";
  return { header: lines.find(Boolean) ?? "", boxed: boxed.join("\n").trim(), lines, question };
}

/** What a yes would let run. */
export interface RequestView {
  /** The tool's name for the Gate's header ("Bash" → "Claude wants to run a command"). */
  tool: string;
  /** Who asks, when it is a subagent. */
  agent: string | null;
  /** The sentence for the receipt: a verb and what it acts on. */
  verb: string;
  target: string;
  /** The exact input: the command, the path, the URL. */
  input: string;
  /** The command's own description, or what the CLI says beyond the question. */
  reason: string;
  /** The tool call when the change can be drawn as a diff. */
  edit: PendingUse | null;
  /** The CLI's boxed text when there is neither a command nor a diff. */
  boxed: string;
  /** It runs something (a command, a call to another program): its end counts before a yes. */
  runs: boolean;
}
export interface PermissionView extends RequestView {
  always: AlwaysRow[];
  allow: string;
  deny: string | null;
  /** The deny option has its own text field (the reason is typed into the menu). */
  denyFree: boolean;
}

const squash = (t: string) => t.replace(/[\s\u2500-\u257f\u254c-\u254f…]+/g, "");
/** The plan call behind the dialog, when the lines of a plan that the terminal shows are its own. */
export function fitsPlan(p: CvPrompt, plan: string): boolean {
  const all = squash(plan.replace(/[*_`#>|~-]/g, ""));
  const seen = parseTitle(p.title).lines.concat(parseTitle(p.title).boxed.split("\n")).map((l) => squash(l.replace(/[*_`#>|~-]/g, ""))).filter((l) => l.length > 3);
  return seen.some((l) => all.includes(l));
}

/** Whether the menu on screen can be the one a plan or question call opened: such a call may wait behind another menu. */
function fitsCall(p: CvPrompt, name: string, questions: { question: string; options: { label: string }[] }[]): boolean {
  const labels = p.options.map((o) => o.label.replace(/^\s*\[[^\]]?\]\s*/, "").trim());
  if (name === "ExitPlanMode") return labels.some((l) => /keep planning|auto-accept edits|manually approve edits|claude what to change/i.test(l));
  const screen = squash(p.title);
  if (/review your answers/i.test(p.title) || labels.some((l) => /^submit answers$/i.test(l))) return true;
  return questions.some((q) => (q.question && screen.includes(squash(q.question).slice(0, 40))) || (q.options.length > 0 && q.options.every((o) => labels.some((l) => squash(l).startsWith(squash(o.label))))));
}

/**
 * An older daemon's words about the menu, as far as the menu agrees: it names the newest hook's
 * tool and the newest plan or question call, and each can belong to something that waits in line.
 * What does not fit is left out; the terminal's own words are what a yes would allow.
 */
export function believed<T extends PendingUse>(raw: CvPrompt, newest: T | null): { prompt: CvPrompt; pending: T | null } {
  const { tool, plan, question, kind, ...bare } = raw;
  const isPlan = kind !== "plan" || fitsCall(raw, "ExitPlanMode", []);
  const isQuestion = !question || fitsCall(raw, "AskUserQuestion", question.questions);
  const prompt: CvPrompt = !isPlan || !isQuestion ? { ...bare, ...(tool ? { tool } : {}) } : raw;
  const permission = promptKind(prompt) === "permission";
  const of = newest && (newest.name === "ExitPlanMode" || newest.name === "AskUserQuestion") ? fitsCall(raw, newest.name, questionsOf(newest)) : !permission || (newest !== null && fitsScreen(raw, newest));
  const known = tool && fitsScreen(raw, tool) ? tool : undefined;
  const call = known ?? (of ? newest : null);
  // It sends the first 40,000 characters of a text, and of a call it did not name only the screen.
  const cut = permission && (!call || leaves(call.input).some((t) => /\n… \(\d+ more characters\)$/.test(t)));
  return { prompt: cut || (permission && tool && !known) ? { ...prompt, tool: known, ...(cut ? { cut } : {}) } : prompt, pending: of ? newest : null };
}

const leaves = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(leaves) : v == null ? [] : [String(v)]);

/** Lines the CLI writes under a command in its own words. */
const NOTICE = /^This command requires approval$/i;
/**
 * Every row of the command the dialog shows is in `command`: one row that is not, and the dialog is
 * about something else. Where the CLI draws no box around it, the command is what stands between the
 * header and the question; its description ends it, and what follows after an empty line is the CLI's.
 * (The daemon's `rows_fit` in cv_ask.rs is the same rule.)
 */
function commandShows(p: CvPrompt, command: string, description: string): boolean {
  const [all, said] = [squash(command), squash(description)];
  const { boxed, header, question } = parseTitle(p.title);
  if (boxed) {
    const rows = boxed.split("\n").map(squash).filter(Boolean);
    return rows.length > 0 && rows.every((r) => all.includes(r));
  }
  let [found, described] = [false, false];
  for (const raw of p.title.split("\n")) {
    const [l, row] = [raw.trim(), squash(raw)];
    if (l === question) break;
    if (!row) {
      if (found && described) break;
      continue;
    }
    if (l === header || /^tip:/i.test(l) || NOTICE.test(l)) continue;
    if (all.includes(row)) found = true;
    else if (said.includes(row)) described = true;
    else return false;
  }
  return found;
}

/**
 * Whether a tool call is the one the menu on screen asks about. A daemon with `ask_guard` ties them
 * together itself; an older one names the newest hook, which can belong to another call waiting in
 * line. Then the words on the screen decide: they are what a yes would allow.
 */
export function fitsScreen(p: CvPrompt, tool: PendingUse): boolean {
  const input = (tool.input ?? {}) as Record<string, unknown>;
  const screen = squash(p.title);
  const command = str(input.command);
  if (command) return commandShows(p, command, str(input.description));
  const file = str(input.file_path ?? input.notebook_path);
  if (file) return screen.includes(squash(file.split(/[\\/]/).pop()!));
  // An MCP dialog may name only its tool ("db - execute_sql (MCP)"), not what it gets.
  const [, server, call] = /^mcp__(.+?)__(.+)$/.exec(tool.name) ?? [];
  const plain = (t: string) => squash(t).replace(/_/g, "").toLowerCase();
  if (server && call && plain(p.title).includes(plain(server)) && plain(p.title).includes(plain(call))) return true;
  return leaves(input).some((v) => squash(v).length > 1 && screen.includes(squash(v).slice(0, 40)));
}

/** What a call would run with besides `but`, a line each: what is not shown is not allowed. */
function rest(input: Record<string, unknown>, but: string[]): string {
  const all = Object.entries(input)
    .filter(([k, v]) => !but.includes(k) && v !== undefined && v !== null && v !== "")
    .map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v, null, 2)] as const);
  // What takes several lines comes last and stands in from the edge: no line of it passes for a value of its own.
  const long = (t: string) => /[\n\r]/.test(t);
  return [...all.filter(([, t]) => !long(t)).map(([k, t]) => `${k}: ${t}`), ...all.filter(([, t]) => long(t)).map(([k, t]) => `${k}:\n${t.replace(/^(?=.)/gm, "  ")}`)].join("\n");
}
/** The input of a tool that is neither a command nor a change: its main value first, then the rest. */
function whole(input: Record<string, unknown>): string {
  const main = ["url", "query", "pattern"].find((k) => str(input[k]));
  return [main && str(input[main]), rest(input, ["description", ...(main ? [main] : [])])].filter(Boolean).join("\n");
}
/** What a command runs with besides its text, in words. */
function runsWith(input: Record<string, unknown>): string {
  return [
    input.dangerouslyDisableSandbox === true && "Runs outside the sandbox.",
    input.run_in_background === true && "Goes on in the background.",
    plainExact(rest(input, ["command", "description", "timeout", "dangerouslyDisableSandbox", "run_in_background"]).replace(/\n/g, " ")),
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * What a yes would do, in one line of plain words. The one wording for every place that offers
 * Allow: the card in the chat, the Agents page, Neural's own cards.
 */
export function askTitle(v: Pick<RequestView, "tool" | "agent">): string {
  const mcp = toolTitle(v.tool).mcp;
  const act = mcp
    ? `use ${toolTitle(v.tool).title} from ${mcp}`
    : /^(bash|powershell)$/i.test(v.tool)
      ? "run a command"
      : /^(edit|multiedit|write|notebookedit)$/i.test(v.tool)
        ? "edit a file"
        : /^(read|notebookread)$/i.test(v.tool)
          ? "read a file"
          : /^(grep|glob|ls)$/i.test(v.tool)
            ? "search your files"
            : v.tool === "WebSearch"
              ? "search the web"
              : v.tool === "WebFetch"
                ? "open a web page"
                : v.tool === "Task" || v.tool === "Agent"
                  ? "start an agent"
                  : v.tool === "Tool"
                    ? "use a tool"
                    : `use ${v.tool}`;
  return plainExact(`${v.agent ?? "Claude"} wants to ${act}`);
}

/** The request on screen, read from the hook's tool call first and the menu text second. */
export function requestView(p: CvPrompt, pending: PendingUse | null | undefined, rel: (path: string) => string): RequestView {
  const tool = promptTool(p, pending);
  const { header, boxed, lines, question } = parseTitle(p.title);
  const input = (tool?.input ?? {}) as Record<string, unknown>;
  const file = str(input.file_path ?? input.notebook_path);
  const shell = /^(bash|powershell)\b/i.exec(tool?.name ?? header)?.[1]?.toLowerCase();
  // (Whatever its name, a tool that takes a command runs one.)
  const isCommand = tool ? !!str(input.command) : !!shell && /command/i.test(header);
  const fromHeader = /^(edit|create|write|read)\b.*\bfile/i.exec(header)?.[1]?.toLowerCase();
  const name = tool?.name ?? (isCommand ? (shell === "powershell" ? "PowerShell" : "Bash") : fromHeader === "read" ? "Read" : fromHeader === "write" || fromHeader === "create" ? "Write" : fromHeader ? "Edit" : "Tool");
  const command = tool ? str(input.command) : isCommand ? boxed || lines.filter((l) => l && l !== header && l !== question).join("\n") : "";
  const edit = tool && /^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool.name) ? tool : null;
  let verb = "Use";
  let target = tool ? toolTitle(tool.name).title : lines.find((l) => l && l !== question) || "a tool";
  if (isCommand) [verb, target] = ["Run", command.trim().split("\n")[0] ?? ""];
  else if (/^(Edit|MultiEdit|NotebookEdit)$/.test(name)) [verb, target] = ["Edit", file ? rel(file) : "this file"];
  else if (name === "Write") [verb, target] = ["Write", file ? rel(file) : "this file"];
  else if (name === "Read") [verb, target] = ["Read", file ? rel(file) : "this file"];
  else if (name === "WebFetch") [verb, target] = ["Fetch", str(input.url)];
  else if (name === "WebSearch") [verb, target] = ["Search the web for", str(input.query)];
  const file_ = /^(Edit|MultiEdit|NotebookEdit|Write|Read)$/.test(name) && file;
  const more = !tool || isCommand || edit ? "" : file_ ? rest(input, ["file_path", "notebook_path"]) : whole(input);
  const exact = command || (file_ ? [rel(file), more].filter(Boolean).join("\n") : "") || more;
  // What the CLI says beyond the question, minus the tool header and what the Gate already shows.
  const shown = tool ? JSON.stringify(tool.input ?? {}) : "";
  const mcp = tool ? toolTitle(tool.name).mcp : undefined;
  const extra = lines
    .filter((l) => l && !(mcp && l.startsWith(`${mcp} - `)) && l !== question && l !== header && !(isCommand && !tool && !boxed) && !(shown && shown.includes(JSON.stringify(l).slice(1, -1))) && !(exact && l === exact))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  return {
    tool: name,
    agent: tool?.agent || null,
    verb,
    target: plainExact(target),
    input: exact,
    reason: [plainExact(str(input.description) || extra), isCommand ? runsWith(input) : input.replace_all === true ? "Changes every match in the file." : ""].filter(Boolean).join(" "),
    edit,
    // What the menu itself says about the change, when no call says it better.
    boxed: !exact && !edit ? boxed : !tool && !command ? boxed : "",
    runs: isCommand || !!mcp,
  };
}

/** The request with its answers; null when the menu is not a plain yes or no (`asPermission`). */
export function permissionView(p: CvPrompt, pending: PendingUse | null | undefined, rel: (path: string) => string): PermissionView | null {
  const perm = asPermission(p);
  if (!perm) return null;
  const denyFree = !!perm.deny && !!screenOptions(p).find((o) => o.n === perm.deny)?.free;
  return { ...requestView(p, pending, rel), always: perm.rest, allow: perm.allow, deny: perm.deny ?? null, denyFree };
}

/** The library's plan choices. */
export type PlanChoice = "clear-and-auto" | "auto" | "accept-edits" | "manual" | "keep-planning";

export interface PlanView {
  /** The option that plays each choice. */
  options: Partial<Record<PlanChoice, string>>;
  /** The CLI offers auto mode (else the check row says "Auto-accept edits"). */
  auto: boolean;
  /** The CLI offers to clear the context first. */
  clear: boolean;
}

/** The sentences the library's plan card can say, whole: nothing in between, nothing behind. */
const PLAN: [RegExp, PlanChoice, ("auto" | "accept-edits")?][] = [
  [/^yes,? (and )?manually approve edits$/, "manual"],
  [/^yes,? (and )?auto-accept edits$/, "accept-edits"],
  [/^yes,? (and )?use auto mode$/, "auto"],
  [/^yes,? clear context( \(\d+% used\))? and auto-accept edits$/, "clear-and-auto", "accept-edits"],
  [/^yes,? clear context( \(\d+% used\))? and use auto mode$/, "clear-and-auto", "auto"],
  [/^no,? keep planning$/, "keep-planning"],
];

/**
 * The CLI's approve options as the library's plan card, when that card says every one of them for
 * what it is. Null when one is unknown ("Yes, and bypass permissions"), when two would hide behind
 * one row, or when Approve would not mean "ask me for every edit": then the options are shown in
 * the CLI's own words.
 */
export function planView(p: CvPrompt): PlanView | null {
  const options: PlanView["options"] = {};
  let clears: "auto" | "accept-edits" | undefined;
  for (const o of p.options) {
    if (screenOptions(p).find((x) => x.n === o.n)?.free) continue;
    const l = words(o).replace(KEY_HINT, "").replace(/\s+/g, " ").toLowerCase();
    const known = PLAN.find(([re]) => re.test(l));
    if (!known || options[known[1]]) return null;
    options[known[1]] = o.n;
    clears ??= known[2];
  }
  const auto = !!options.auto;
  const flavour = auto ? "auto" : "accept-edits";
  if (!options.manual || !options[flavour] || (auto && options["accept-edits"]) || (clears && clears !== flavour)) return null;
  return { options, auto, clear: !!options["clear-and-auto"] };
}

export interface MenuView {
  /** The question it asks, else its first line. */
  title: string;
  /** What it says besides, a paragraph a line. */
  notes: string[];
  /** The CLI's boxed text above the options. */
  context: string;
  options: (ScreenOption & { index: number })[];
  /** The option with its own text field. */
  free: (ScreenOption & { index: number }) | null;
  /** Rows carry check marks: ticking toggles on the CLI, nothing is "the answer". */
  checks: boolean;
}

/** Any other menu: its options in the CLI's words. */
export function menuView(p: CvPrompt): MenuView {
  const all = screenOptions(p).map((o, index) => ({ ...o, index }));
  const { lines, boxed, question } = parseTitle(p.title);
  const said = lines.filter(Boolean);
  const title = question || said[0];
  return {
    title: title || "Claude Code is asking",
    notes: said.filter((_, i) => i !== said.indexOf(title!)),
    context: boxed,
    options: all.filter((o) => !o.free),
    free: all.find((o) => o.free) ?? null,
    checks: all.some((o) => o.checked !== undefined),
  };
}

/** The step before the answers go out: what somebody chose, to be sent or not. Null when it is anything else. */
export function reviewView(p: CvPrompt): { answers: { question: string; answer: string }[]; notes: string[]; submit: string } | null {
  const [send, cancel, ...others] = screenOptions(p);
  if (!send || !/^submit answers$/i.test(send.label) || !cancel || !/^cancel$/i.test(cancel.label) || others.length) return null;
  const answers: { question: string; answer: string }[] = [];
  const notes: string[] = [];
  const { lines, boxed } = parseTitle(p.title);
  for (const l of [...lines, ...boxed.split("\n").map((t) => t.trim())]) {
    const last = answers[answers.length - 1];
    // (The strip of tabs, and what the card says itself.)
    if (!l || /^←.*→$/.test(l) || /^(review your answers|ready to submit your answers\?)$/i.test(l)) continue;
    if (/^[●⏺•]\s/.test(l)) answers.push({ question: l.slice(1).trim(), answer: "" });
    else if (last && /^→\s/.test(l)) last.answer = [last.answer, l.slice(1).trim()].filter(Boolean).join("\n");
    // The next row of a long one.
    else if (last?.answer) last.answer += ` ${l}`;
    else if (last) last.question += ` ${l}`;
    else notes.push(l);
  }
  return { answers, notes, submit: send.n };
}

/** What a message sent from the composer does while an ask waits. */
export type SendWhileAsking = "deny" | "feedback" | "answer" | "hold";

/** The plan's "no" that does nothing but go on planning. */
export const KEEP = /^no,? keep planning$/i;

export function sendWhileAsking(kind: "permission" | "plan" | "question" | "review" | "confirm" | "menu", p: CvPrompt): SendWhileAsking {
  if (kind === "permission") return asPermission(p)?.deny ? "deny" : "hold";
  if (kind === "plan") return screenOptions(p).some((o) => o.free || KEEP.test(o.label)) ? "feedback" : "hold";
  if (kind === "question") return screenOptions(p).some((o) => o.free) ? "answer" : "hold";
  return "hold";
}

/** What the field says while a Gate waits that a message can answer. */
export function gatePlaceholder(how: SendWhileAsking): string | undefined {
  if (how === "deny") return "Tell Claude what to do instead";
  if (how === "feedback") return "Tell Claude what to change";
  if (how === "answer") return "Type your own answer";
  return undefined;
}

const BRIEF: Record<string, string> = { "Tell Claude what to do instead": "Say what instead", "Tell Claude what to change": "Say what to change", "Type your own answer": "Own answer", "Or answer in your own words": "Own answer" };
/** The same where a pane leaves the field a few words' width beside the microphone. */
export const inBrief = (placeholder: string): string => BRIEF[placeholder] ?? placeholder;

/** What a message from the field does, as the button beside it says. */
export function gateReply(how: SendWhileAsking): string | undefined {
  return { deny: "Deny with this", feedback: "Send as feedback", answer: "Answer with this", hold: undefined }[how];
}
