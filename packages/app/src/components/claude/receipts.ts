/**
 * Answers the owner gave to a permission in this client, by the tool call they were about. The
 * transcript records no "allowed", so the one-line receipt above a step exists only here and
 * only until the app reloads. (A denial needs none: the step itself says "Denied".)
 */
import { useSyncExternalStore } from "react";

export interface PermissionReceipt {
  /** "once", or the scope's words ("always for npm test"). */
  scope: string;
}

const receipts = new Map<string, PermissionReceipt>();
const subs = new Set<() => void>();

export function rememberReceipt(toolUseId: string, r: PermissionReceipt) {
  receipts.set(toolUseId, r);
  for (const f of subs) f();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export const useReceipt = (toolUseId: string): PermissionReceipt | undefined => useSyncExternalStore(subscribe, () => receipts.get(toolUseId));
