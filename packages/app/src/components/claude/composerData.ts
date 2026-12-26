/**
 * What the Claude Code composer of the library is fed with, mapped from our data: the command
 * list, the permission modes this session has shown, our models and effort levels, the context
 * gauge and its breakdown, the session's usage, the activity tray and the rewind points.
 * Pure (no React, plain data in the library's shapes), so it is tested.
 */
import type { CvMessage, CvMeta, CvTask } from "@neuralagent/protocol";
import { isRewindable, type RewindWhat } from "./actions.ts";
import { editOf, NO_PAST, type Past } from "./bounded.ts";
import { GROUPS, type Command } from "./commands.ts";
import type { Entry } from "./entries.ts";
import { textOf } from "./entries.ts";
import { contextOf, fastOf, type MetaX } from "./metaInfo.ts";
import { DEFAULT_EFFORT, EFFORTS, MODELS, MODES, modelAlias, modelName, type Mode } from "./models.ts";
import { readable } from "./toolText.ts";
import { kindOf, loopLapsed, statusOf, stepOf, titleOf } from "./work.ts";

// ── commands ──

export interface CommandOption {
  name: string;
  description: string;
  argumentHint?: string;
  aliases?: string[];
  group: string;
  source?: string;
}

/** Phones: commands that make no sense there go last, under their own heading. */
export const MORE_GROUP = "More";

/** "[model]" as the CLI writes it; known values without a hint become "[on|off]". */
export function argumentHint(c: Command): string | undefined {
  if (c.args) return c.args;
  return c.values?.length ? `[${c.values.join("|")}]` : undefined;
}

/** Our command list in the library's shape, in the palette's section order. */
export function commandOptions(commands: Command[], phone: boolean): CommandOption[] {
  const order = (g: string) => {
    const i = (GROUPS as readonly string[]).indexOf(g);
    return i < 0 ? GROUPS.length : i;
  };
  const rows = commands.map((c, i) => ({ c, i, group: phone && c.phone === false ? MORE_GROUP : c.group }));
  rows.sort((a, b) => (a.group === MORE_GROUP ? 1 : 0) - (b.group === MORE_GROUP ? 1 : 0) || order(a.group) - order(b.group) || a.i - b.i);
  return rows.map(({ c, group }) => ({
    name: c.name,
    description: c.description,
    argumentHint: argumentHint(c),
    aliases: c.aliases?.length ? c.aliases : undefined,
    group,
    source: c.source === "builtin" ? undefined : c.source,
  }));
}

/** The command a name or alias means. */
export const findCommand = (commands: Command[], name: string): Command | undefined => commands.find((c) => c.name === name) ?? commands.find((c) => c.aliases?.includes(name));

/** Native commands the library's composer has its own control for (when we have the data for it). */
const KIT_CONTROL: Record<string, string> = { model: "model", effort: "effort", fast: "fast", context: "context", usage: "usage", cost: "usage", stats: "usage", tasks: "tasks", bashes: "tasks", rewind: "rewind", checkpoint: "rewind", undo: "rewind" };

/** The library command whose control opens for one of ours; null when the CLI handles it. */
export function kitControl(c: Command): string | null {
  if (c.kind !== "native") return null;
  return KIT_CONTROL[c.native ?? c.name] ?? null;
}

// ── modes, models, effort ──

/** Bypass and don't-ask exist only when Claude was started with them: listed once the session showed them. */
export function shownModes(seen: ReadonlySet<string> | undefined, current: string | null | undefined): Mode[] {
  return MODES.filter((m) => !["bypassPermissions", "dontAsk"].includes(m.id) || !!seen?.has(m.id) || current === m.id);
}

export interface ModelRow {
  value: string;
  label: string;
  description: string;
  supportsFast: boolean;
}

/** The value of the model pill: the alias the CLI's `/model` takes. */
export const modelValue = (model?: string | null): string => modelAlias(model) ?? "default";

/** Our model list; the running one carries its real name ("Opus 5.5"). */
export function modelRows(meta: CvMeta): ModelRow[] {
  const cur = modelValue(meta.model);
  const fast = fastOf(meta) !== null;
  return MODELS.map((m) => ({ value: m.alias, label: m.alias === cur && meta.model && cur !== "default" ? modelName(meta.model) : m.name, description: m.hint, supportsFast: fast }));
}

export const effortRows = () => EFFORTS.map((e) => ({ value: e.level, label: e.name, description: e.level === DEFAULT_EFFORT ? `${e.hint} · Default` : e.hint }));

// ── context and usage ──

export interface ContextData {
  used: number;
  window: number;
  categories: { id: string; label: string; tokens: number; kind?: "used" | "free" }[];
}

/** The gauge and its breakdown: the statusline gives one number, so the bar has one share and the rest. */
export function contextData(meta: CvMeta): ContextData | undefined {
  const c = contextOf(meta);
  if (!c) return undefined;
  const used = Math.min(c.tokens, c.window);
  return {
    used,
    window: c.window,
    categories: [
      { id: "messages", label: "Used", tokens: used },
      { id: "free", label: "Free space", tokens: Math.max(0, c.window - used), kind: "free" },
    ],
  };
}

export interface UsageData {
  session: { cost?: number; apiDuration?: number; wallDuration?: number; linesAdded?: number; linesRemoved?: number };
}

/** What `/usage` can say from the statusline feed; undefined when it gave nothing. */
export function usageData(meta: CvMeta): UsageData | undefined {
  const m = meta as MetaX;
  const session = {
    ...(typeof m.cost_usd === "number" ? { cost: m.cost_usd } : {}),
    ...(typeof m.api_duration_ms === "number" ? { apiDuration: m.api_duration_ms } : {}),
    ...(typeof m.duration_ms === "number" ? { wallDuration: m.duration_ms } : {}),
    ...(typeof m.lines_added === "number" ? { linesAdded: m.lines_added } : {}),
    ...(typeof m.lines_removed === "number" ? { linesRemoved: m.lines_removed } : {}),
  };
  return Object.keys(session).length ? { session } : undefined;
}

// ── the activity tray ──

export interface ActivityRow {
  id: string;
  kind: "shell" | "agent" | "monitor" | "workflow" | "loop";
  title: string;
  status: "running" | "waiting" | "done" | "failed" | "stopped";
  detail?: string;
  model?: string;
  startedAt?: number;
  endedAt?: number;
  tokens?: number;
  nextRunAt?: number;
  lastRunAt?: number;
  schedule?: string;
  runs?: number;
}

/**
 * Subagents, shells, monitors, workflows and loops besides the main turn, in the tray's shape. A
 * loop waits between runs (its ring fills toward the next one) and works while a run is on.
 */
export function activityRows(tasks: CvTask[], endedAt?: (t: CvTask) => number | undefined, now = Date.now()): ActivityRow[] {
  return tasks.map((t) => {
    const s = statusOf(t);
    const kind = kindOf(t);
    if (kind === "loop") {
      const lapsed = loopLapsed(t, now);
      const live = s === "running" || s === "background";
      return {
        id: t.id,
        kind,
        title: titleOf(t),
        status: lapsed !== undefined ? "done" : live ? (t.next_run ? "waiting" : "running") : s,
        detail: t.summary || undefined,
        startedAt: t.started || undefined,
        endedAt: lapsed ?? t.ended ?? endedAt?.(t),
        nextRunAt: live && lapsed === undefined ? t.next_run || undefined : undefined,
        lastRunAt: t.active || undefined,
        schedule: t.schedule || undefined,
        runs: t.runs || undefined,
      };
    }
    return {
      id: t.id,
      kind: kind === "bash" ? "shell" : kind,
      title: titleOf(t),
      status: s === "running" || s === "background" ? "running" : s,
      detail: stepOf(t) || (s === "failed" || s === "done" ? t.summary || undefined : undefined),
      model: t.model || undefined,
      startedAt: t.started || undefined,
      endedAt: t.ended ?? endedAt?.(t),
      tokens: t.tokens || undefined,
    };
  });
}

// ── rewind ──

export interface CheckpointRow {
  id: string;
  prompt: string;
  at: number;
  files?: { path: string; added: number; removed: number }[];
  current?: boolean;
}

/**
 * Every prompt the CLI lists in `/rewind`, oldest first, with the files Claude changed from that
 * prompt on (read off the edits in the transcript). A prompt without a checkpoint has none: the
 * CLI can only go back in the conversation there. `past`: what the client no longer holds.
 */
export function checkpointRows(entries: readonly Entry[], rel: (path: string) => string = (p) => p, past: Past = NO_PAST): CheckpointRow[] {
  const gone = new Set(past.prompts.map((m) => m.id));
  type Edit = { path: string; added: number; removed: number };
  // Prompts and edits in the order they happened: what left memory first.
  const all: (CvMessage | Edit)[] = [...past.prompts, ...past.edits].sort((a, b) => a.i - b.i);
  for (const e of entries) {
    if (e.t === "user" && !gone.has(e.m.id)) all.push(e.m);
    if (e.t !== "turn") continue;
    for (const p of e.pieces) {
      if (p.t !== "edits") continue;
      for (const use of p.uses) {
        const c = editOf(use, e.res.get(use.id));
        if (c) all.push(c);
      }
    }
  }
  // From the newest one back: every prompt has the changes of all that came after it.
  const files = new Map<string, { added: number; removed: number }>();
  const out: CheckpointRow[] = [];
  for (const m of all.reverse()) {
    if ("path" in m) {
      const f = files.get(m.path);
      files.set(m.path, { added: (f?.added ?? 0) + m.added, removed: (f?.removed ?? 0) + m.removed });
      continue;
    }
    if (!isRewindable(m)) continue;
    const none = (m as { checkpoint?: boolean }).checkpoint === false;
    out.push({
      id: m.id,
      prompt: readable(textOf(m), m.blocks.some((b) => b.k === "image")).trim() || "(image)",
      at: m.ts,
      files: none || !files.size ? undefined : [...files].reverse().map(([path, s]) => ({ path: rel(path), ...s })),
      current: !out.length || undefined,
    });
  }
  return out.reverse();
}

/** The library's rewind action → what the CLI's restore menu is asked for. */
export function rewindWhat(action: string): RewindWhat {
  switch (action) {
    case "restore-conversation":
      return "conversation";
    case "restore-code":
      return "code";
    case "summarize-from":
      return "summarize";
    case "summarize-up-to":
      return "summarize-up-to";
    default:
      return "both";
  }
}

// ── the queue ──

/** The last few things the owner said (text + time): queued chips clear once their message arrives. */
export function recentPrompts(entries: Entry[]): { text: string; ts: number }[] {
  const out: { text: string; ts: number }[] = [];
  for (let i = entries.length - 1; i >= 0 && out.length < 6; i--) {
    const e = entries[i]!;
    if (e.t !== "user" || (e.m.kind && e.m.kind !== "prompt")) continue;
    // (A long message is one paste for the CLI.)
    const text = [textOf(e.m), ...e.m.blocks.flatMap((b) => (b.k === "pasted" ? b.text : []))].join("\n\n").trim();
    if (text) out.push({ text, ts: e.m.ts });
  }
  return out;
}
