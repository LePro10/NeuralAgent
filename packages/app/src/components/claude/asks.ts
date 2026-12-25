/**
 * What the CLI's menu on screen means for the Gate (the composer's glass): a permission with
 * its exact input and "always" rows, a plan with the CLI's approve options, a question, or a
 * plain menu. Pure (no React), so it is tested; `Gate.tsx` draws it with the library's asks.
 */
import type { CvPrompt } from "@neuralagent/protocol";
import { planChoices, promptKind, promptTool, questionsOf, screenOptions, type PendingUse, type ScreenOption } from "./promptState.ts";
import { plainExact } from "../ask/exactText.ts";
import { toolTitle } from "./toolText.ts";

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export interface Permission {
  allow: string;
  /** The "Yes, and …" option: a button label and the CLI's explanation. */
  always?: { n: string; label: string; note: string };
  deny?: string;
  rest: { n: string; label: string }[];
}

/** "Yes" / "Yes, and don't ask again for rm" / "No, and tell Claude…" → answers; null for other menus. */
export function asPermission(p: CvPrompt): Permission | null {
  const allow = p.options.find((o) => /^yes\.?$/i.test(o.label.trim()));
  if (!allow) return null;
  const always = p.options.find((o) => /^yes,\s*(and|allow|don)/i.test(o.label));
  const deny = p.options.find((o) => /^no\b/i.test(o.label));
  const rest = p.options.filter((o) => o !== allow && o !== always && o !== deny).map((o) => ({ n: o.n, label: o.label }));
  const note = always
    ? always.label
        .replace(/^yes,\s*(and\s*)?/i, "")
        .replace(/\s*\((?:shift\+tab|esc)\)\s*/gi, " ")
        .replace(/\s*\([^)]*\)/g, "")
        .trim()
    : "";
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  // "don't ask again for …" is Claude's "Always allow"; "switch to auto mode · …" keeps its own words.
  const [first = "", ...more] = note.split(/\s+·\s+/);
  const plain = /don.?t ask again|always/i.test(first);
  const label = plain || !first ? "Always allow" : cap(first.replace(/\s+for this session$/i, ""));
  const hint = plain ? cap(note) : cap(more.join(" · "));
  return { allow: allow.n, always: always && { n: always.n, label, note: hint }, deny: deny?.n, rest };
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

/** One "always" row of the Gate: the option's number is its value. */
export interface AlwaysRow {
  value: string;
  label: string;
  /** The receipt's capsule ("always for pnpm commands"). */
  short: string;
}

export interface PermissionView {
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
  always: AlwaysRow[];
  allow: string;
  deny: string | null;
  /** The deny option has its own text field (the reason is typed into the menu). */
  denyFree: boolean;
}

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** "Don't ask again for pnpm commands in /work/app" → "Always allow pnpm commands in /work/app". */
export function alwaysRow(a: { n: string; label: string; note: string }): AlwaysRow {
  if (a.label !== "Always allow") return { value: a.n, label: a.label, short: lower(a.label) };
  const what = a.note.replace(/^don.?t ask again\s*(for\s*)?/i, "").replace(/^always\s*(allow\s*)?/i, "").trim();
  return what ? { value: a.n, label: `Always allow ${what}`, short: `always for ${what}` } : { value: a.n, label: "Always allow", short: "always" };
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

/**
 * Whether a tool call is the one the menu on screen asks about. A daemon with `ask_guard` ties them
 * together itself; an older one names the newest hook, which can belong to another call waiting in
 * line. Then the words on the screen decide: they are what a yes would allow.
 */
export function fitsScreen(p: CvPrompt, tool: PendingUse): boolean {
  const input = (tool.input ?? {}) as Record<string, unknown>;
  const { boxed, lines, header, question } = parseTitle(p.title);
  const screen = squash(p.title);
  const command = str(input.command);
  if (command) {
    const whole = squash(command);
    // A tall command shows only a part: every line on screen has to be in it.
    const seen = boxed ? boxed.split("\n") : lines.filter((l) => l !== header && l !== question && l !== str(input.description));
    const rows = seen.map(squash).filter(Boolean);
    return rows.length > 0 && rows.some((r) => whole.includes(r)) && (!boxed || rows.every((r) => whole.includes(r)));
  }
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
  return Object.entries(input)
    .filter(([k, v]) => !but.includes(k) && v !== undefined && v !== null && v !== "")
    .map(([k, v]) => {
      const t = typeof v === "string" ? v : JSON.stringify(v, null, 2);
      return t.includes("\n") ? `${k}:\n${t}` : `${k}: ${t}`;
    })
    .join("\n");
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

/** The permission on screen, read from the hook's tool call first and the menu text second. */
export function permissionView(p: CvPrompt, pending: PendingUse | null | undefined, rel: (path: string) => string): PermissionView | null {
  const perm = asPermission(p);
  if (!perm) return null;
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
  const denyOpt = perm.deny ? screenOptions(p).find((o) => o.n === perm.deny) : undefined;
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
    always: [...(perm.always ? [alwaysRow(perm.always)] : []), ...perm.rest.map((o) => ({ value: o.n, label: o.label, short: lower(o.label) }))],
    allow: perm.allow,
    deny: perm.deny ?? null,
    denyFree: !!denyOpt?.free,
  };
}

/** The library's plan choices. */
export type PlanChoice = "clear-and-auto" | "auto" | "accept-edits" | "manual" | "keep-planning";

export interface PlanView {
  /** Which of the library's choices the CLI offers, and the option that plays each. */
  options: Partial<Record<PlanChoice, string>>;
  /** The CLI offers auto mode (else the check row says "Auto-accept edits"). */
  auto: boolean;
  /** The CLI offers to clear the context first. */
  clear: boolean;
  /** Options the library has no button for: they stay reachable in the terminal. */
  other: { n: string; label: string }[];
}

/** The CLI's approve options, sorted into the library's choices by their words. */
export function planView(p: CvPrompt): PlanView {
  const options: Partial<Record<PlanChoice, string>> = {};
  const other: { n: string; label: string }[] = [];
  for (const c of planChoices(p)) {
    const l = c.label.toLowerCase();
    const k: PlanChoice | null = c.reject ? "keep-planning" : /clear.*context/.test(l) ? "clear-and-auto" : /auto mode/.test(l) ? "auto" : /auto-accept|accept edits/.test(l) ? "accept-edits" : /manual/.test(l) ? "manual" : null;
    if (k && !options[k]) options[k] = c.n;
    else other.push({ n: c.n, label: c.label });
  }
  return { options, auto: !!options.auto, clear: !!options["clear-and-auto"], other };
}

/** The option that plays a plan choice; the nearest one when the CLI does not offer it as such. */
export function planOption(v: PlanView, choice: PlanChoice): string | null {
  const o = v.options;
  switch (choice) {
    case "keep-planning":
      return o["keep-planning"] ?? null;
    case "clear-and-auto":
      return o["clear-and-auto"] ?? o.auto ?? o["accept-edits"] ?? o.manual ?? null;
    case "auto":
      return o.auto ?? o["accept-edits"] ?? o.manual ?? null;
    case "accept-edits":
      return o["accept-edits"] ?? o.auto ?? o.manual ?? null;
    case "manual":
      return o.manual ?? o["accept-edits"] ?? o.auto ?? null;
  }
}

export interface MenuView {
  title: string;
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
  const { lines, boxed } = parseTitle(p.title);
  return {
    title: lines.filter(Boolean).join("\n") || "Claude Code is asking",
    context: boxed,
    options: all.filter((o) => !o.free),
    free: all.find((o) => o.free) ?? null,
    checks: all.some((o) => o.checked !== undefined),
  };
}

/** What a message sent from the composer does while an ask waits. */
export type SendWhileAsking = "deny" | "feedback" | "answer" | "hold";

export function sendWhileAsking(kind: "permission" | "plan" | "question" | "review" | "confirm" | "menu", p: CvPrompt): SendWhileAsking {
  if (kind === "permission") return asPermission(p)?.deny ? "deny" : "hold";
  if (kind === "plan") return "feedback";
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
