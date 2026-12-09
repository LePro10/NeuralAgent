/**
 * What the CLI's menu on screen means for the Gate (the composer's glass): a permission with
 * its exact input and "always" rows, a plan with the CLI's approve options, a question, or a
 * plain menu. Pure (no React), so it is tested; `Gate.tsx` draws it with the library's asks.
 */
import type { CvPrompt } from "@neuralagent/protocol";
import { planChoices, promptTool, screenOptions, type PendingUse, type ScreenOption } from "./promptState.ts";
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

/** The permission on screen, read from the hook's tool call first and the menu text second. */
export function permissionView(p: CvPrompt, pending: PendingUse | null | undefined, rel: (path: string) => string): PermissionView | null {
  const perm = asPermission(p);
  if (!perm) return null;
  const tool = promptTool(p, pending);
  const { header, boxed, lines, question } = parseTitle(p.title);
  const input = (tool?.input ?? {}) as Record<string, unknown>;
  const file = str(input.file_path ?? input.notebook_path);
  const isCommand = tool ? tool.name === "Bash" : /^bash command/i.test(header);
  const fromHeader = /^(edit|create|write|read)\b.*\bfile/i.exec(header)?.[1]?.toLowerCase();
  const name = tool?.name ?? (isCommand ? "Bash" : fromHeader === "read" ? "Read" : fromHeader === "write" || fromHeader === "create" ? "Write" : fromHeader ? "Edit" : "Tool");
  const command = tool?.name === "Bash" ? str(input.command) : isCommand ? boxed : "";
  const edit = tool && /^(Edit|MultiEdit|Write|NotebookEdit)$/.test(tool.name) ? tool : null;
  let verb = "Use";
  let target = tool ? toolTitle(tool.name).title : question || lines.find(Boolean) || "this action";
  if (isCommand) [verb, target] = ["Run", command.split("\n")[0] ?? ""];
  else if (/^(Edit|MultiEdit|NotebookEdit)$/.test(name)) [verb, target] = ["Edit", file ? rel(file) : "this file"];
  else if (name === "Write") [verb, target] = ["Write", file ? rel(file) : "this file"];
  else if (name === "Read") [verb, target] = ["Read", file ? rel(file) : "this file"];
  else if (name === "WebFetch") [verb, target] = ["Fetch", str(input.url)];
  else if (name === "WebSearch") [verb, target] = ["Search the web for", str(input.query)];
  const exact = command || (file ? rel(file) : "") || str(input.url) || str(input.query) || str(input.pattern);
  // What the CLI says beyond the question, minus the tool header and what the Gate already shows.
  const shown = tool ? JSON.stringify(tool.input ?? {}) : "";
  const extra = lines
    .filter((l) => l && l !== question && l !== header && !(shown && shown.includes(JSON.stringify(l).slice(1, -1))) && !(exact && l === exact))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
  const denyOpt = perm.deny ? screenOptions(p).find((o) => o.n === perm.deny) : undefined;
  return {
    tool: name,
    agent: tool?.agent || null,
    verb,
    target,
    input: exact,
    reason: str(input.description) || extra,
    edit,
    boxed: !command && !edit ? boxed : "",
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
