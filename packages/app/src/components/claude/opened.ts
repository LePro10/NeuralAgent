/**
 * Which steps the reader has open, kept by the transcript and not by the row. A row is built anew
 * when it leaves the window and comes back, when older history gives its turn another beginning, or
 * when a run folds: without this the step the reader is in would shut by itself.
 *
 * A step that stands free and is open stays free: folds take only closed ones (`foldParts`). One
 * opened inside a fold is remembered under a name of its own, so it holds nothing out of its fold.
 */
import { createContext, useCallback, useContext, useState } from "react";

export type Opened = Set<string>;
export const OpenedContext = createContext<Opened>(new Set());
/** Inside a fold ("Ran 6 commands"). */
export const FoldContext = createContext(false);

/** Open or not, for the step (or fold) `id`. */
export function useOpened(id: string): [open: boolean, set: (open: boolean) => void] {
  const all = useContext(OpenedContext);
  const key = useContext(FoldContext) ? `in ${id}` : id;
  const [open, setOpen] = useState(() => all.has(key));
  const set = useCallback(
    (o: boolean) => {
      if (o) all.add(key);
      else all.delete(key);
      setOpen(o);
    },
    [all, key],
  );
  return [open, set];
}

/**
 * A list in parts, in order: runs of at least `min` closed ones that go into one line, and what
 * stands by itself. What is `open` always does.
 *
 * `live`: the list grows before the reader. It is `min` lines high then, however long it gets: the oldest
 * free line goes into the fold when a new one comes at the end, so nothing around the list moves.
 */
export function foldParts<T>(list: readonly T[], open: (x: T) => boolean, min: number, live = false): { fold: boolean; of: T[] }[] {
  if (live) {
    if (list.length <= min) return list.map((x) => ({ fold: false, of: [x] }));
    const free = list.length - (min - 1);
    return [...foldParts(list.slice(0, free), open, 2), ...foldParts(list.slice(free), () => true, 1)];
  }
  const out: { fold: boolean; of: T[] }[] = [];
  let run: T[] = [];
  const close = () => {
    if (run.length) out.push({ fold: run.length >= min, of: run });
    run = [];
  };
  for (const x of list) {
    if (!open(x)) run.push(x);
    else {
      close();
      out.push({ fold: false, of: [x] });
    }
  }
  close();
  return out;
}
