/**
 * Answers the owner gave to a permission in this client, by the tool call they were about. The
 * transcript records no "allowed", so the one-line receipt above a step exists only here and
 * only until the app reloads. (A denial needs no line: the step itself says "Denied", from the
 * click on and not only once the CLI has written it.)
 */
import { useSyncExternalStore } from "react";

export interface PermissionReceipt {
  /** "once", or the scope's words ("always for npm test"); null: denied. */
  scope: string | null;
}

const receipts = new Map<string, PermissionReceipt>();
const subs = new Set<() => void>();

/** `null`: the answer did not land, the call waits again. */
export function rememberReceipt(toolUseId: string, r: PermissionReceipt | null) {
  if (r) receipts.set(toolUseId, r);
  else receipts.delete(toolUseId);
  for (const f of subs) f();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export const useReceipt = (toolUseId: string): PermissionReceipt | undefined => useSyncExternalStore(subscribe, () => receipts.get(toolUseId));
