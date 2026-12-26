// The last answer the computer gave to a question, kept for this run: a page that asks it again stands there
// with the last answer at once and takes the new one when it comes, instead of building itself up at every visit.
import type { DaemonClient } from "@neuralagent/protocol";
import { useCallback, useSyncExternalStore } from "react";

type Answers = { values: Map<string, unknown>; heard: Set<() => void> };
const byClient = new WeakMap<object, Answers>();

function answers(client: object): Answers {
  let a = byClient.get(client);
  if (!a) byClient.set(client, (a = { values: new Map(), heard: new Set() }));
  return a;
}

export function recall<T>(client: DaemonClient, key: string): T | null {
  return (answers(client).values.get(key) as T | undefined) ?? null;
}

export function keep(client: DaemonClient, key: string, value: unknown): void {
  const a = answers(client);
  // The same answer again draws nothing again.
  if (JSON.stringify(a.values.get(key)) === JSON.stringify(value)) return;
  a.values.set(key, value);
  a.heard.forEach((f) => f());
}

/** The last answer under `key` (null: none yet) and the way to keep a newer one. */
export function useKept<T>(client: DaemonClient, key: string): [T | null, (value: T | null) => void] {
  const subscribe = useCallback(
    (f: () => void) => {
      const { heard } = answers(client);
      heard.add(f);
      return () => void heard.delete(f);
    },
    [client],
  );
  const value = useSyncExternalStore(subscribe, () => recall<T>(client, key));
  return [value, useCallback((v: T | null) => keep(client, key, v), [client, key])];
}
