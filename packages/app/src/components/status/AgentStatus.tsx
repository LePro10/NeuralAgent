/**
 * An agent's status, said once and the same way everywhere (D96): Fluid Goo's `SessionStatus`
 * (symbol + word; the word shimmers while the agent works). Use this wherever a status is shown;
 * do not draw another dot or pill next to it.
 *
 *  ours                 shown as        Fluid Goo state
 *  starting             Starting        starting
 *  working              Working         working
 *  waiting              Needs you       waiting
 *  done                 Done            ready
 *  idle                 Ready           ready
 *  error                Failed          error
 *  exited / not alive   Ended           ended
 */
import type { AgentStatus as Status } from "@neuralagent/protocol";
import { SessionStatus, type SessionState } from "fluid-goo";
import { STATUS, sessionStateOf } from "../../lib/status";

export interface AgentStatusProps {
  status: Status;
  /** False once the process is gone (a failed agent still shows "Failed"). */
  alive?: boolean;
  /** Replaces the word (e.g. what the agent waits for). */
  label?: string;
  /** Shows a running clock while working (`status_since`, ms). */
  since?: number;
  size?: "sm" | "md";
  /** `dot`: the symbol alone (tabs, crowded rows); the word stays for screen readers. */
  variant?: "pill" | "dot";
  className?: string;
}

export function AgentStatus({ status, alive = true, label, since, size = "sm", variant = "pill", className }: AgentStatusProps) {
  const state: SessionState = sessionStateOf(status, alive);
  const word = label ?? (state === "ended" ? "Ended" : STATUS[status].label);
  return <SessionStatus status={state} size={size} variant={variant} since={state === "working" ? since : undefined} labels={{ [state]: word }} className={className} />;
}
