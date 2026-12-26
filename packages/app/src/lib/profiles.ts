import type { CatalogEntry, Profile } from "@neuralagent/protocol";

/** What can start right now: the terminal, custom profiles, and built-in agents whose CLI is installed. */
export function launchable(profiles: Profile[] | undefined, catalog: CatalogEntry[] | undefined): Profile[] {
  const installed = new Set((catalog ?? []).filter((c) => c.installed).map((c) => c.id));
  return (profiles ?? []).filter((p) => !p.builtin || p.engine === "shell" || installed.has(p.engine));
}

/** Splits an argument line like a shell would for simple cases: spaces, and '…' or "…" quotes. */
export function splitArgs(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: string | null = null;
  let has = false;
  for (const ch of line) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      has = true;
    } else if (/\s/.test(ch)) {
      if (has || cur) out.push(cur);
      cur = "";
      has = false;
    } else {
      cur += ch;
    }
  }
  if (has || cur) out.push(cur);
  return out;
}

export function joinArgs(args: string[]): string {
  return args.map((a) => (a === "" || /[\s'"]/.test(a) ? `"${a.replace(/"/g, "'")}"` : a)).join(" ");
}

/** The coding agents NeuralAgent may start on its own (new agent in a project): installed ones, not the plain terminal, the default first. */
export function builderAgents(profiles: Profile[] | undefined, catalog: CatalogEntry[] | undefined, defaultId: string | undefined): Profile[] {
  const list = launchable(profiles, catalog).filter((p) => p.engine !== "shell");
  return [...list.filter((p) => p.id === defaultId), ...list.filter((p) => p.id !== defaultId)];
}

/** Whether a coding agent can be started here (the plain terminal is none). "unknown": the computer has not looked yet. */
export function codingAgents(startable: readonly { engine: string }[], catalog: readonly CatalogEntry[] | undefined): "some" | "none" | "unknown" {
  return startable.some((p) => p.engine !== "shell") ? "some" : catalog?.length ? "none" : "unknown";
}

/** The agent offered for installing where there is none: Claude Code, else the first there is a way for. */
export const installable = (catalog: readonly CatalogEntry[] | undefined): CatalogEntry | undefined => {
  const can = (catalog ?? []).filter((a) => !a.installed && a.install);
  return can.find((a) => a.id === "claude") ?? can[0];
};
