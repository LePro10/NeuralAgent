// The mark of the CLI behind an agent profile, for every agent of the catalog, and a terminal symbol for
// a plain shell, a custom command or a CLI we do not know. Inline SVG on a 24-unit grid, crisp from 14 to
// 48 px in light and dark. The shapes, their colours and where they come from: packages/ui/ui/lib/agentMarks.ts
// (the website draws the same ones).
//
//   <AgentLogo profile={profile} size={20} />              brand colours (where one chooses an agent)
//   <AgentLogo engine="claude" size={14} tone="mono" />     one colour, `currentColor` (headers, quiet rows)
import { AGENT_MARKS, agentMarkId, markFill, type AgentMarkId, type MarkShape, type MarkTone } from "@neuralagent/ui/lib/agentMarks.ts";
import { TerminalIcon } from "fluid-goo";
import type { CSSProperties } from "react";

/** Plain programs: they carry the terminal symbol, whatever their `icon` says. */
const PLAIN = ["shell", "custom", "terminal"];

/** Which mark a profile shows: its engine's, else the one its `icon` names; `null`: the terminal symbol. */
function markOf(p: { engine?: string; icon?: string }): AgentMarkId | null {
  if (p.engine && PLAIN.includes(p.engine)) return null;
  return agentMarkId(p.engine) ?? agentMarkId(p.icon);
}

export interface AgentLogoProps {
  /** The profile (its `engine`, else the agent its `icon` names). */
  profile?: { engine?: string; icon?: string };
  /** Or the engine id directly (`claude`, `codex`, `aider`, `shell`, …). */
  engine?: string;
  /** Edge length in px. @default 20 */
  size?: number;
  /** `brand`: the mark's own colours (black marks follow the ink). `mono`: all `currentColor`. @default 'brand' */
  tone?: MarkTone;
  /** Accessible name; without it the mark is decorative (it sits next to the agent's name). */
  title?: string;
  className?: string;
  style?: CSSProperties;
}

/** The mark of an agent's CLI (see the file header). */
export function AgentLogo({ profile, engine, size = 20, tone = "brand", title, className, style }: AgentLogoProps) {
  const id = markOf(profile ?? { engine });
  const a11y = title ? { role: "img" as const, "aria-label": title } : { "aria-hidden": true as const };
  if (!id) {
    return (
      <span className={className} style={{ display: "inline-grid", placeItems: "center", width: size, height: size, flex: "none", ...style }} {...a11y}>
        <TerminalIcon size={size} />
      </span>
    );
  }
  const shapes: readonly MarkShape[] = AGENT_MARKS[id].shapes;
  return (
    <svg className={className} style={{ flex: "none", ...style }} width={size} height={size} viewBox="0 0 24 24" data-logo={id} focusable="false" {...a11y}>
      {title && <title>{title}</title>}
      {shapes.map((s) => (
        <path key={s.d} d={s.d} fill={markFill(s, tone)} fillRule={s.evenodd ? "evenodd" : undefined} opacity={s.opacity} />
      ))}
    </svg>
  );
}
