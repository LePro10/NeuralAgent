/**
 * What Claude does right now ("Pondering", "Reading Composer.tsx", "Needs you · Question"), for a
 * run bar outside the chat: the phone's island in the navigation bar says it as Fluid Goo's
 * remote example does (`step` of its `RunStatusBar`). The chat that shows a session publishes
 * its phrase here; anything else reads it with `useRunStep(sid)` (undefined without a chat).
 */
import { useEffect, useSyncExternalStore } from "react";

const steps = new Map<string, string | undefined>();
const subs = new Map<string, Set<() => void>>();

function subscribe(sid: string, f: () => void) {
  let s = subs.get(sid);
  if (!s) subs.set(sid, (s = new Set()));
  s.add(f);
  return () => {
    s.delete(f);
    if (!s.size) subs.delete(sid);
  };
}

function publish(sid: string, step: string | undefined) {
  if (steps.get(sid) === step) return;
  if (step === undefined) steps.delete(sid);
  else steps.set(sid, step);
  for (const f of subs.get(sid) ?? []) f();
}

/** The chat publishes its phrase while it is mounted. */
export function usePublishRunStep(sid: string, step: string | undefined) {
  useEffect(() => publish(sid, step), [sid, step]);
  useEffect(() => () => publish(sid, undefined), [sid]);
}

/** The phrase the chat of `sid` shows now. */
export function useRunStep(sid: string | null | undefined): string | undefined {
  return useSyncExternalStore(
    (f) => (sid ? subscribe(sid, f) : () => {}),
    () => (sid ? steps.get(sid) : undefined),
  );
}
