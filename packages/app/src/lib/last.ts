/** `findLastIndex` / `findLast`, which the oldest WebViews we run in do not have. */
export function lastIndex<T>(list: readonly T[], ok: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (ok(list[i]!)) return i;
  return -1;
}
export function last<T, S extends T>(list: readonly T[], ok: (x: T) => x is S): S | undefined {
  return list[lastIndex(list, ok)] as S | undefined;
}
