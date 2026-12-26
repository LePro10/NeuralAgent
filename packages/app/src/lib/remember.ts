// How a page was left (a list unfolded, a filter, details shown), for as long as the app runs: pages are taken
// down when another one is opened, and stand there as they were when one comes back.
import { useCallback, useState } from "react";

const left = new Map<string, unknown>();

export function useRemembered<T>(key: string, first: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => (left.has(key) ? (left.get(key) as T) : first));
  const set = useCallback(
    (v: T) => {
      left.set(key, v);
      setValue(v);
    },
    [key],
  );
  return [value, set];
}
