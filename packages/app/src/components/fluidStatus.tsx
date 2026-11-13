/**
 * Agent status in the fluid design (D94): Fluid Goo's `SessionStatus` capsule (tinted, a dot that
 * breathes while the agent works or waits), with our words. Only rendered when `FLUID`.
 *
 *  ours        Fluid Goo
 *  starting →  starting
 *  working  →  working
 *  waiting  →  waiting   ("Needs input")
 *  done     →  ready     ("Done")
 *  error    →  error
 *  idle     →  ready     ("Idle")
 *  exited   →  ended     ("Exited")
 *  not alive → ended     ("Stopped")
 */
import type { AgentStatus } from "@neuralagent/protocol";
import { SessionStatus } from "fluid-goo";
import { STATUS } from "../lib/status";

type GooState = "starting" | "working" | "waiting" | "ready" | "ended" | "error" | "interrupted";

const STATE: Record<AgentStatus, GooState> = {
  starting: "starting",
  working: "working",
  waiting: "waiting",
  done: "ready",
  error: "error",
  idle: "ready",
  exited: "ended",
};

export function FluidAgentStatus({ status, alive = true, label, className }: { status: AgentStatus; alive?: boolean; label?: string; className?: string }) {
  const state = alive ? STATE[status] : "ended";
  const word = label ?? (alive ? STATUS[status].label : "Stopped");
  return <SessionStatus status={state} size="sm" labels={{ [state]: word }} className={className} />;
}
